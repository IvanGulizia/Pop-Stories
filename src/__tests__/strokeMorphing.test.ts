import { describe, expect, it } from 'vitest';
import { DrawingLayer, StateAdvancedTimeline, VectorPath } from '../types';
import {
  alignTargetPointsForMorph,
  flattenVectorPathPoints,
  interpolateMorphCssColor,
  interpolateMorphPaths,
  resamplePointsByArcLength,
} from '../utils/strokeMorphSolver';
import { pointsToSmoothPath } from '../utils/vectorDrawing';
import {
  clearLayerKeyframeMorphPaths,
  createDefaultAdvancedTimeline,
  evaluateAdvancedTimelineAtTime,
  resolveMorphReferencePaths,
  upsertLayerKeyframe,
} from '../utils/physics/advancedTimelineSolver';

const makeLine = (
  id: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stroke = '#000000',
  strokeWidth = 4,
  layerId = 'layer-1'
): VectorPath => ({
  id,
  type: 'straight',
  d: `M ${x1} ${y1} L ${x2} ${y2}`,
  points: [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
  ],
  stroke,
  strokeWidth,
  fill: 'none',
  layerId,
});

describe('Stroke Morphing (Prosopopus-style vector interpolation)', () => {
  it('flattens SVG paths, rectangles, circles and cubic/quadratic curves into dense points', () => {
    const rectPath: VectorPath = {
      id: 'rect-1',
      type: 'rectangle',
      d: '',
      rect: { x: 20, y: 30, width: 60, height: 40, cornerRadius: 0 },
      stroke: '#111827',
      strokeWidth: 3,
      fill: '#3b82f6',
    };
    const flatRect = flattenVectorPathPoints(rectPath);
    expect(flatRect.isClosed).toBe(true);
    expect(flatRect.points.length).toBeGreaterThanOrEqual(4);

    const circlePath: VectorPath = {
      id: 'circle-1',
      type: 'circle',
      d: '',
      circle: { cx: 100, cy: 100, r: 35 },
      stroke: '#111827',
      strokeWidth: 3,
      fill: 'none',
    };
    const flatCircle = flattenVectorPathPoints(circlePath);
    expect(flatCircle.isClosed).toBe(true);
    expect(flatCircle.points.length).toBeGreaterThan(20);

    const openCurve: VectorPath = {
      id: 'curve-1',
      type: 'freehand',
      d: 'M 10 20 Q 50 80 120 20 C 140 0 160 60 180 30',
      stroke: '#000000',
      strokeWidth: 5,
      fill: 'none',
    };
    const flatOpen = flattenVectorPathPoints(openCurve);
    expect(flatOpen.isClosed).toBe(false);
    expect(flatOpen.points[0]).toEqual({ x: 10, y: 20 });
    expect(flatOpen.points[flatOpen.points.length - 1]).toEqual({ x: 180, y: 30 });
  });

  it('resamples open and closed contours to equidistant arc-length sample counts', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 100, y: 0 },
    ];
    const resampled = resamplePointsByArcLength(pts, 11, false);
    expect(resampled).toHaveLength(11);
    expect(resampled[0].x).toBeCloseTo(0, 1);
    expect(resampled[5].x).toBeCloseTo(50, 1);
    expect(resampled[10].x).toBeCloseTo(100, 1);

    const closedSquare = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    const closedResampled = resamplePointsByArcLength(closedSquare, 40, true);
    expect(closedResampled).toHaveLength(40);
    // Perimeter = 400 -> step ~10 -> index 10 should sit near corner (100, 0)
    expect(closedResampled[10].x).toBeCloseTo(100, 1);
    expect(closedResampled[10].y).toBeCloseTo(0, 1);
  });

  it('aligns opposite open strokes and shifted closed polygons without twisting', () => {
    const srcOpen = [
      { x: 20, y: 40 },
      { x: 100, y: 40 },
      { x: 180, y: 40 },
    ];
    const dstReversed = [
      { x: 180, y: 80 },
      { x: 100, y: 80 },
      { x: 20, y: 80 },
    ];
    const alignedOpen = alignTargetPointsForMorph(srcOpen, dstReversed, false);
    expect(alignedOpen[0].x).toBe(20);
    expect(alignedOpen[2].x).toBe(180);

    const srcClosed = [
      { x: 50, y: 50 },
      { x: 150, y: 50 },
      { x: 150, y: 150 },
      { x: 50, y: 150 },
    ];
    const dstShiftedReversed = [
      { x: 50, y: 150 },
      { x: 150, y: 150 },
      { x: 150, y: 50 },
      { x: 50, y: 50 },
    ];
    const alignedClosed = alignTargetPointsForMorph(srcClosed, dstShiftedReversed, true);
    expect(alignedClosed[0]).toEqual({ x: 50, y: 50 });
    expect(alignedClosed[1]).toEqual({ x: 150, y: 50 });
  });

  it('interpolates 1-to-1 strokes, colors, transparent fill fades, and strokeWidth cleanly', () => {
    const pathA = makeLine('a1', 20, 40, 180, 40, '#ff0000', 2);
    const pathB: VectorPath = {
      ...makeLine('b1', 20, 120, 180, 120, '#0000ff', 10),
      fill: '#00ff00',
    };
    const mid = interpolateMorphPaths([pathA], [pathB], 0.5);
    expect(mid).toHaveLength(1);
    expect(mid[0].strokeWidth).toBeCloseTo(6, 1);
    expect(mid[0].points?.[0].y).toBeCloseTo(80, 1);
    expect(mid[0].stroke).toBe('#800080');
    // 'none' -> '#00ff00' at t=0.5 fades alpha in smoothly
    expect(interpolateMorphCssColor('none', '#00ff00', 0.5)).toBe('#00ff0080');

    // Exact endpoint passthrough
    expect(interpolateMorphPaths([pathA], [pathB], 0)).toBeDefined();
    expect(interpolateMorphPaths([pathA], [pathB], 1)[0].id).toBe('b1');
  });

  it('handles multi-stroke layers with centroid matching and orphan fade-in/fade-out', () => {
    const a1 = makeLine('s1', 20, 30, 80, 30, '#000000', 4);
    const a2 = makeLine('s2', 120, 140, 180, 140, '#000000', 4);
    const b1 = makeLine('t1', 20, 50, 80, 50, '#000000', 4);

    const mid = interpolateMorphPaths([a1, a2], [b1], 0.5);
    // 1 paired stroke + 1 shrinking/fading orphan stroke
    expect(mid).toHaveLength(2);
    const orphan = mid[1];
    expect(orphan.stroke.length).toBe(9); // #rrggbbaa faded
  });

  it('auto-seeds base morphPaths at t=0 when redrawing a morph keyframe at t>0 and integrates with Advanced Timeline playback', () => {
    const layers: DrawingLayer[] = [
      { id: 'layer-1', name: 'Bouche', visible: true, locked: false, opacity: 1 },
    ];
    const baseLine = makeLine('mouth-base', 60, 120, 140, 120, '#111827', 4, 'layer-1');
    const smileArc: VectorPath = {
      id: 'mouth-smile',
      type: 'freehand',
      d: 'M 60 110 Q 100 155 140 110',
      points: [
        { x: 60, y: 110 },
        { x: 100, y: 135 },
        { x: 140, y: 110 },
      ],
      stroke: '#dc2626',
      strokeWidth: 8,
      fill: 'none',
      layerId: 'layer-1',
    };

    const tl0: StateAdvancedTimeline = {
      ...createDefaultAdvancedTimeline(layers),
      durationSec: 2,
    };

    const { nextTimeline: tlWithMorph } = upsertLayerKeyframe({
      timeline: tl0,
      layerId: 'layer-1',
      timeSec: 1,
      patch: { morphPaths: [smileArc], rotation: 10 },
      baseLayerPaths: [baseLine],
    });

    const track = tlWithMorph.tracks.find((t) => t.layerId === 'layer-1')!;
    expect(track.keyframes).toHaveLength(2);
    expect(track.keyframes[0].timeSec).toBe(0);
    expect(track.keyframes[0].morphPaths?.[0].id).toBe('mouth-base');
    expect(track.keyframes[1].timeSec).toBe(1);
    expect(track.keyframes[1].morphPaths?.[0].id).toBe('mouth-smile');

    const evalMid = evaluateAdvancedTimelineAtTime({
      timeline: tlWithMorph,
      layers,
      paths: [baseLine],
      timeSec: 0.5,
    });
    const poseMid = evalMid['layer-1'];
    expect(poseMid.rotation).toBeCloseTo(5, 1);
    expect(poseMid.morphedPaths).toHaveLength(1);
    expect(poseMid.morphedPaths![0].strokeWidth).toBeCloseTo(6, 1);

    const refAtOne = resolveMorphReferencePaths({
      timeline: tlWithMorph,
      layerId: 'layer-1',
      basePaths: [baseLine],
      layers,
      timeSec: 1,
    });
    expect(refAtOne[0].id).toBe('mouth-base');

    const cleared = clearLayerKeyframeMorphPaths({
      timeline: tlWithMorph,
      layerId: 'layer-1',
      timeSec: 1,
    });
    const trackAfterClear = cleared.tracks.find((t) => t.layerId === 'layer-1')!;
    expect(trackAfterClear.keyframes[1].morphPaths).toBeUndefined();
    expect(trackAfterClear.keyframes[1].rotation).toBe(10);
  });

  it('builds C1 periodic closed splines without seam kinks and keeps fill_bucket paired with fills', () => {
    const square = [
      { x: 40, y: 40 },
      { x: 140, y: 40 },
      { x: 140, y: 140 },
      { x: 40, y: 140 },
      { x: 40, y: 40 },
    ];
    const smoothClosed = pointsToSmoothPath(square, true);
    expect(smoothClosed.startsWith('M ')).toBe(true);
    expect(smoothClosed.endsWith('Z')).toBe(true);
    expect(smoothClosed).not.toContain('L ');

    const outlineA: VectorPath = {
      id: 'outline-a',
      type: 'circle',
      d: '',
      circle: { cx: 100, cy: 100, r: 40 },
      stroke: '#111827',
      strokeWidth: 4,
      fill: 'none',
    };
    const bucketA: VectorPath = {
      id: 'bucket-a',
      type: 'fill_bucket',
      d: 'M 70 70 L 130 70 L 130 130 L 70 130 Z',
      stroke: 'none',
      strokeWidth: 0,
      fill: '#ef4444',
    };
    const outlineB: VectorPath = {
      id: 'outline-b',
      type: 'circle',
      d: '',
      circle: { cx: 100, cy: 100, r: 50 },
      stroke: '#111827',
      strokeWidth: 4,
      fill: 'none',
    };
    const bucketB: VectorPath = {
      id: 'bucket-b',
      type: 'fill_bucket',
      d: 'M 60 60 L 140 60 L 140 140 L 60 140 Z',
      stroke: 'none',
      strokeWidth: 0,
      fill: '#3b82f6',
    };

    // Pass reversed array in target to ensure role penalty pairs outline<->outline and bucket<->bucket
    const morphed = interpolateMorphPaths([outlineA, bucketA], [bucketB, outlineB], 0.5);
    expect(morphed).toHaveLength(2);
    const bucketMid = morphed.find((m) => m.type === 'fill_bucket');
    expect(bucketMid).toBeDefined();
    expect(bucketMid?.stroke).toBe('none');
    expect(bucketMid?.strokeWidth).toBe(0);
  });

  it('preserves arc length and natural bending with curve_length morphInterpolationMode', () => {
    const wormFlat: VectorPath = {
      id: 'worm-0',
      type: 'freehand',
      d: 'M 20 150 L 70 150 L 120 150 L 170 150',
      points: [
        { x: 20, y: 150 },
        { x: 70, y: 150 },
        { x: 120, y: 150 },
        { x: 170, y: 150 },
      ],
      stroke: '#16a34a',
      strokeWidth: 6,
      fill: 'none',
      layerId: 'layer-worm',
    };
    // Total length = 150px; upright 90-deg bent worm of identical 150px length
    const wormArch: VectorPath = {
      id: 'worm-1',
      type: 'freehand',
      d: 'M 20 150 L 20 75 L 95 75',
      points: [
        { x: 20, y: 150 },
        { x: 20, y: 75 },
        { x: 95, y: 75 },
      ],
      stroke: '#16a34a',
      strokeWidth: 6,
      fill: 'none',
      layerId: 'layer-worm',
    };

    const polyLen = (pts: { x: number; y: number }[]) => {
      let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      }
      return acc;
    };

    const linearMid = interpolateMorphPaths([wormFlat], [wormArch], 0.5, 'linear');
    const curveMid = interpolateMorphPaths([wormFlat], [wormArch], 0.5, 'curve_length');
    const lenLinear = polyLen(linearMid[0].points || []);
    const lenCurve = polyLen(curveMid[0].points || []);
    // Linear chord shrinks significantly compared to 150px, while curve_length preserves arc length
    expect(lenLinear).toBeLessThan(135);
    expect(lenCurve).toBeCloseTo(150, 0);

    // Also verify integration with Advanced Timeline
    const layers: DrawingLayer[] = [
      { id: 'layer-worm', name: 'Ver', visible: true, locked: false, opacity: 1 },
    ];
    const tl0: StateAdvancedTimeline = { ...createDefaultAdvancedTimeline(layers), durationSec: 2 };
    const { nextTimeline } = upsertLayerKeyframe({
      timeline: tl0,
      layerId: 'layer-worm',
      timeSec: 1,
      patch: { morphPaths: [wormArch], morphInterpolationMode: 'curve_length' },
      baseLayerPaths: [wormFlat],
    });
    const evalMid = evaluateAdvancedTimelineAtTime({
      timeline: nextTimeline,
      layers,
      paths: [wormFlat],
      timeSec: 0.5,
    });
    expect(evalMid['layer-worm'].morphInterpolationMode).toBe('curve_length');
    expect(polyLen(evalMid['layer-worm'].morphedPaths?.[0].points || [])).toBeCloseTo(150, 0);
  });

  it('preserves sharp corners cleanly across keyframes (t=0.02, 0.5, 0.98) for rectangles, polygons, and angular freehand strokes without rounding pops', () => {
    // 1. Rectangle (cornerRadius 0) -> deformed trapezoid (mix freehand/rect/fill_bucket)
    const rectA: VectorPath = {
      id: 'rect-a',
      type: 'rectangle',
      d: 'M 20 20 h 80 v 60 h -80 Z',
      rect: { x: 20, y: 20, width: 80, height: 60, cornerRadius: 0 },
      stroke: '#111827',
      strokeWidth: 4,
      fill: 'none',
    };
    const polyB: VectorPath = {
      id: 'poly-b',
      type: 'freehand',
      d: 'M 20 20 L 140 20 L 120 120 L 40 120 Z',
      points: [
        { x: 20, y: 20 },
        { x: 140, y: 20 },
        { x: 120, y: 120 },
        { x: 40, y: 120 },
      ],
      stroke: '#111827',
      strokeWidth: 4,
      fill: 'none',
    };

    for (const t of [0.02, 0.5, 0.98]) {
      const mid = interpolateMorphPaths([rectA], [polyB], t);
      expect(mid).toHaveLength(1);
      // Should emit sharp L commands rather than smoothing every vertex into Q curves
      expect(mid[0].d).not.toContain('Q ');
      expect(mid[0].d).toContain('L ');
      expect(mid[0].d.endsWith('Z')).toBe(true);
    }

    // 2. Open zigzag freehand (L-junctions) -> open zigzag freehand at different angle
    const zigA: VectorPath = {
      id: 'zig-a',
      type: 'freehand',
      d: 'M 20 100 L 80 40 L 140 100',
      points: [
        { x: 20, y: 100 },
        { x: 80, y: 40 },
        { x: 140, y: 100 },
      ],
      stroke: '#000000',
      strokeWidth: 4,
      fill: 'none',
    };
    const zigB: VectorPath = {
      id: 'zig-b',
      type: 'freehand',
      d: 'M 20 100 L 100 20 L 160 120',
      points: [
        { x: 20, y: 100 },
        { x: 100, y: 20 },
        { x: 160, y: 120 },
      ],
      stroke: '#000000',
      strokeWidth: 4,
      fill: 'none',
    };

    const zigMid = interpolateMorphPaths([zigA], [zigB], 0.5);
    expect(zigMid[0].d).not.toContain('Q ');
    // Exact interpolated apex (90, 30) must be hit in points without chamfering
    const hasExactApex = (zigMid[0].points || []).some(
      (pt) => Math.abs(pt.x - 90) < 0.2 && Math.abs(pt.y - 30) < 0.2
    );
    expect(hasExactApex).toBe(true);

    // 3. Circles must remain smooth (no false-positive sharp corners)
    const circA: VectorPath = {
      id: 'circ-a',
      type: 'circle',
      d: '',
      circle: { cx: 80, cy: 80, r: 25 },
      stroke: '#000000',
      strokeWidth: 4,
      fill: 'none',
    };
    const circB: VectorPath = {
      id: 'circ-b',
      type: 'circle',
      d: '',
      circle: { cx: 120, cy: 100, r: 40 },
      stroke: '#000000',
      strokeWidth: 4,
      fill: 'none',
    };
    const circMid = interpolateMorphPaths([circA], [circB], 0.5);
    const qMatches = circMid[0].d.match(/Q /g) || [];
    expect(qMatches.length).toBeGreaterThanOrEqual(20);
  });

  it('resolves auto-morph drawing context intuitively across t=0, t>0, and autoKey states', async () => {
    const { resolveDrawingMorphContext } = await import('../utils/physics/advancedTimelineSolver');

    const poseNoMorph = {
      x: 0,
      y: 0,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      pivot: { x: 0.5, y: 0.5 },
      opacity: 1,
      overrideStrokeColor: false,
      overrideFillColor: false,
      strokeWidthScale: 1,
      hasKeyframes: false,
    };

    // At t=0 with no morph keyframes yet -> edits base layer directly
    expect(
      resolveDrawingMorphContext({
        isAdvancedTimelineMode: true,
        isMorphRedrawMode: false,
        autoKeyEnabled: true,
        playheadTimeSec: 0,
        hasCommitHandler: true,
        activePose: poseNoMorph,
      })
    ).toEqual({
      isAutoMorphDrawMode: false,
      isMorphPathEditingMode: false,
      activeLayerHasAnyMorph: false,
      hasExactMorphKey: false,
    });

    // At t > 0 with autoKey ON -> drawing tools automatically target morph keyframe
    expect(
      resolveDrawingMorphContext({
        isAdvancedTimelineMode: true,
        isMorphRedrawMode: false,
        autoKeyEnabled: true,
        playheadTimeSec: 0.75,
        hasCommitHandler: true,
        activePose: poseNoMorph,
      })
    ).toEqual({
      isAutoMorphDrawMode: true,
      isMorphPathEditingMode: false,
      activeLayerHasAnyMorph: false,
      hasExactMorphKey: false,
    });

    // At t=0 once track already has morph keyframes -> edits t=0 morph key seamlessly
    const poseWithMorph = {
      ...poseNoMorph,
      hasKeyframes: true,
      hasMorphKeyframe: true,
      morphedPaths: [makeLine('m0', 10, 10, 50, 50)],
    };
    expect(
      resolveDrawingMorphContext({
        isAdvancedTimelineMode: true,
        isMorphRedrawMode: false,
        autoKeyEnabled: true,
        playheadTimeSec: 0,
        hasCommitHandler: true,
        activePose: poseWithMorph,
      })
    ).toEqual({
      isAutoMorphDrawMode: true,
      isMorphPathEditingMode: true,
      activeLayerHasAnyMorph: true,
      hasExactMorphKey: true,
    });

    // At t > 0 with autoKey OFF and no exact morph key -> stays off unless manual redraw mode
    expect(
      resolveDrawingMorphContext({
        isAdvancedTimelineMode: true,
        isMorphRedrawMode: false,
        autoKeyEnabled: false,
        playheadTimeSec: 0.5,
        hasCommitHandler: true,
        activePose: { ...poseWithMorph, hasMorphKeyframe: false },
      }).isAutoMorphDrawMode
    ).toBe(false);
  });

  it('detects all corners on dense smoothed freehand/lasso contours, handles asymmetric corner counts elastically, and maintains sub-pixel continuity near t=0/t=1', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { flattenVectorPathWithCorners } = await import('../utils/strokeMorphSolver');
    const { distToSegment } = await import('../utils/vectorDrawing');

    // 1. Véritable projet utilisateur (Lasso Plein ~510 pts, 5 sommets nets 45°-134°)
    const rawJson = fs.readFileSync(
      path.resolve(process.cwd(), 'public/assets/aistudio/test-morph_283b553a.json'),
      'utf8'
    );
    const project = JSON.parse(rawJson);
    const kfs = project.entities['custom-mx7i5no8'].states.state_1.advancedTimeline.tracks[0].keyframes;
    const flat0 = flattenVectorPathWithCorners(kfs[0].morphPaths[0]);
    const flat1 = flattenVectorPathWithCorners(kfs[1].morphPaths[0]);
    expect(flat0.cornerIndices).toHaveLength(5);
    expect(flat1.cornerIndices).toHaveLength(5);

    const morphNearEnd = interpolateMorphPaths(kfs[0].morphPaths, kfs[1].morphPaths, 0.9995, 'linear')[0];
    expect((morphNearEnd.points || []).length).toBeGreaterThanOrEqual(160);

    // Chaque sommet net de KF1 doit rester un sommet L exact dans morphNearEnd.d
    for (const ci of flat1.cornerIndices) {
      const targetPt = flat1.points[ci];
      const closest = (morphNearEnd.points || []).reduce((best, pt) =>
        Math.hypot(pt.x - targetPt.x, pt.y - targetPt.y) < Math.hypot(best.x - targetPt.x, best.y - targetPt.y)
          ? pt
          : best
      );
      expect(Math.hypot(closest.x - targetPt.x, closest.y - targetPt.y)).toBeLessThan(0.15);
      const isSharpVertex =
        morphNearEnd.d.includes(`L ${closest.x} ${closest.y}`) ||
        morphNearEnd.d.startsWith(`M ${closest.x} ${closest.y}`);
      expect(isSharpVertex).toBe(true);
    }

    // Distance perpendiculaire maximale au contour réel de KF1 < 0.2px (aucun claquement sur la dernière frame)
    const maxSegDist = Math.max(
      ...(morphNearEnd.points || []).map((pt) => {
        let best = Infinity;
        for (let i = 0; i < flat1.points.length; i++) {
          const a = flat1.points[i];
          const b = flat1.points[(i + 1) % flat1.points.length];
          best = Math.min(best, distToSegment(pt, a, b));
        }
        return best;
      })
    );
    expect(maxSegDist).toBeLessThan(0.2);

    // 2. Appariement élastique : 4 coins d'un côté -> 3 coins de l'autre (un coin adouci en courbe)
    const densifySegment = (pts: { x: number; y: number }[], perEdge = 16) => {
      const out: { x: number; y: number }[] = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        for (let s = 0; s < perEdge; s++) {
          const frac = s / perEdge;
          out.push({ x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac });
        }
      }
      return out;
    };
    const fourCornerFreehandPts = densifySegment([
      { x: 40, y: 40 },
      { x: 160, y: 40 },
      { x: 160, y: 160 },
      { x: 40, y: 160 },
    ]);
    // Remplacer le coin bas-droit (160,160) par un congé r=60 tangent-continu tout en gardant les 3 autres coins nets
    const threeCornerPts: { x: number; y: number }[] = [];
    for (let i = 0; i < 16; i++) threeCornerPts.push({ x: 40 + (120 * i) / 16, y: 40 });
    for (let i = 0; i < 8; i++) threeCornerPts.push({ x: 160, y: 40 + (60 * i) / 8 });
    for (let i = 0; i <= 16; i++) {
      const a = (Math.PI / 2) * (i / 16);
      threeCornerPts.push({ x: 100 + 60 * Math.cos(a), y: 100 + 60 * Math.sin(a) });
    }
    for (let i = 1; i < 8; i++) threeCornerPts.push({ x: 100 - (60 * i) / 8, y: 160 });
    for (let i = 0; i < 16; i++) threeCornerPts.push({ x: 40, y: 160 - (120 * i) / 16 });

    const quadSmoothA: VectorPath = {
      id: 'quad-free-a',
      type: 'freehand',
      d: pointsToSmoothPath(fourCornerFreehandPts, true),
      points: fourCornerFreehandPts,
      stroke: '#000000',
      strokeWidth: 4,
      fill: '#fde68a',
    };
    const roundCornerB: VectorPath = {
      id: 'quad-free-b',
      type: 'freehand',
      d: pointsToSmoothPath(threeCornerPts, true),
      points: threeCornerPts,
      stroke: '#000000',
      strokeWidth: 4,
      fill: '#fde68a',
    };
    const flatQuadA = flattenVectorPathWithCorners(quadSmoothA);
    const flatRoundB = flattenVectorPathWithCorners(roundCornerB);
    expect(flatQuadA.cornerIndices.length).toBe(4);
    expect(flatRoundB.cornerIndices.length).toBe(3);

    const asymMid = interpolateMorphPaths([quadSmoothA], [roundCornerB], 0.5)[0];
    // Les 3 coins communs (sommets exacts des tracés lissés ~40.94 / 159.06) restent des sommets M/L nets
    expect(asymMid.d).toContain('40.94 40.94');
    expect(asymMid.d).toContain('159.06 40.94');
    expect(asymMid.d).toContain('40.94 159.06');
    // Doit contenir à la fois L (coins préservés) et Q (congé arrondi)
    expect(asymMid.d).toContain('L ');
    expect(asymMid.d).toContain('Q ');

    // 3. Cercle (0 coin) -> Carré (4 coins) : lisse près de 0, net près de 1 sans perte du coin d'origine
    const circleA: VectorPath = {
      id: 'c-zero',
      type: 'circle',
      d: '',
      circle: { cx: 100, cy: 100, r: 45 },
      stroke: '#000000',
      strokeWidth: 4,
      fill: 'none',
    };
    const squareB: VectorPath = {
      id: 'sq-four',
      type: 'rectangle',
      d: '',
      rect: { x: 55, y: 55, width: 90, height: 90, cornerRadius: 0 },
      stroke: '#000000',
      strokeWidth: 4,
      fill: 'none',
    };
    const nearSquare = interpolateMorphPaths([circleA], [squareB], 0.99)[0];
    for (const target of [
      { x: 55, y: 55 },
      { x: 145, y: 55 },
      { x: 145, y: 145 },
      { x: 55, y: 145 },
    ]) {
      const closest = (nearSquare.points || []).reduce((best, pt) =>
        Math.hypot(pt.x - target.x, pt.y - target.y) < Math.hypot(best.x - target.x, best.y - target.y)
          ? pt
          : best
      );
      expect(Math.hypot(closest.x - target.x, closest.y - target.y)).toBeLessThan(0.25);
      expect(
        nearSquare.d.includes(`L ${closest.x} ${closest.y}`) ||
          nearSquare.d.startsWith(`M ${closest.x} ${closest.y}`)
      ).toBe(true);
    }
  });
});


