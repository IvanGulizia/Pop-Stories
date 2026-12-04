import { VectorPath, VectorPoint } from '../types';
import {
  generateEllipseCubicPath,
  generateLinePath,
  generateRoundedRectQuadraticPath,
  pointsToHybridMorphPath,
  pointsToPolylinePath,
  transformSvgPathD,
} from './vectorDrawing';

export const DEFAULT_MORPH_SAMPLE_COUNT = 64;
export const ALIGNMENT_SIGNATURE_COUNT = 48;
export const MAX_ADAPTIVE_MORPH_SAMPLE_COUNT = 192;
export type MorphInterpolationMode = 'linear' | 'curve_length';

interface NormalizedSubpath {
  points: VectorPoint[];
  sigPoints: VectorPoint[];
  cornerWeights: number[];
  rawPoints: VectorPoint[];
  rawCorners: number[];
  isClosed: boolean;
  isFillOnly: boolean;
  isPureHardPolygon: boolean;
  centroid: VectorPoint;
  length: number;
}

interface PreparedMorphPair {
  kind: 'pair' | 'fade_out' | 'fade_in';
  srcPath?: VectorPath;
  dstPath?: VectorPath;
  srcPts: VectorPoint[];
  dstPts: VectorPoint[];
  srcCornerWeights: number[];
  dstCornerWeights: number[];
  isClosed: boolean;
  preferPolyline: boolean;
  preserveFillType: boolean;
  centroid: VectorPoint;
}

// Cache LRU borné par paires de listes (A, B) pour maintenir 60 FPS en lecture
const morphPairCache = new WeakMap<
  VectorPath[],
  WeakMap<VectorPath[], PreparedMorphPair[]>
>();

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseColorRgba(color?: string): Rgba | null {
  if (!color || color === 'none' || color === 'transparent') return null;
  const trimmed = color.trim();
  if (trimmed.startsWith('#')) {
    let hex = trimmed.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .split('')
        .map((c) => c + c)
        .join('');
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if ([r, g, b, a].some((v) => Number.isNaN(v))) return null;
      return { r, g, b, a };
    }
  }
  const m = trimmed.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/
  );
  if (m) {
    return {
      r: Math.max(0, Math.min(255, Number(m[1]))),
      g: Math.max(0, Math.min(255, Number(m[2]))),
      b: Math.max(0, Math.min(255, Number(m[3]))),
      a: m[4] !== undefined ? Math.max(0, Math.min(1, Number(m[4]))) : 1,
    };
  }
  return null;
}

function rgbaToCss(c: Rgba): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  const base = `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`;
  if (c.a < 0.996) {
    return `${base}${toHex(c.a * 255)}`;
  }
  return base;
}

export function interpolateMorphCssColor(
  colorA: string | undefined,
  colorB: string | undefined,
  t: number
): string {
  const safeT = Math.max(0, Math.min(1, t));
  const a = parseColorRgba(colorA);
  const b = parseColorRgba(colorB);
  if (!a && !b) return colorB || colorA || 'none';
  if (!a && b) {
    return rgbaToCss({ ...b, a: b.a * safeT });
  }
  if (a && !b) {
    return rgbaToCss({ ...a, a: a.a * (1 - safeT) });
  }
  return rgbaToCss({
    r: a!.r + (b!.r - a!.r) * safeT,
    g: a!.g + (b!.g - a!.g) * safeT,
    b: a!.b + (b!.b - a!.b) * safeT,
    a: a!.a + (b!.a - a!.a) * safeT,
  });
}

function evalQuad(p0: VectorPoint, p1: VectorPoint, p2: VectorPoint, t: number): VectorPoint {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

function evalCubic(
  p0: VectorPoint,
  p1: VectorPoint,
  p2: VectorPoint,
  p3: VectorPoint,
  t: number
): VectorPoint {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

const STRUCTURAL_CORNER_COS_THRESHOLD = 0.927; // ~22 deg

function isSharpTurnVec(v1: VectorPoint, v2: VectorPoint, cosThreshold = STRUCTURAL_CORNER_COS_THRESHOLD): boolean {
  const len1 = Math.hypot(v1.x, v1.y);
  const len2 = Math.hypot(v2.x, v2.y);
  if (len1 <= 1e-4 || len2 <= 1e-4) return false;
  const cos = (v1.x * v2.x + v1.y * v2.y) / (len1 * len2);
  return cos < cosThreshold;
}

function pickNonZeroVec(...candidates: VectorPoint[]): VectorPoint {
  for (const v of candidates) {
    if (Math.hypot(v.x, v.y) > 1e-4) return v;
  }
  return { x: 0, y: 0 };
}

function buildArcLengthTable(pts: VectorPoint[], isClosed: boolean): {
  uniqueCount: number;
  cum: number[];
  totalLen: number;
  segCount: number;
} {
  const n = pts.length;
  const hasDupEnd =
    isClosed && n > 3 && Math.hypot(pts[n - 1].x - pts[0].x, pts[n - 1].y - pts[0].y) <= 0.5;
  const uniqueCount = hasDupEnd ? n - 1 : n;
  const segCount = isClosed ? uniqueCount : Math.max(0, uniqueCount - 1);
  const cum = new Array<number>(segCount + 1);
  cum[0] = 0;
  for (let i = 0; i < segCount; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % uniqueCount];
    cum[i + 1] = cum[i] + Math.hypot(b.x - a.x, b.y - a.y);
  }
  return {
    uniqueCount,
    cum,
    totalLen: cum[segCount] ?? 0,
    segCount,
  };
}

function samplePointAtArcDistance(
  pts: VectorPoint[],
  table: { uniqueCount: number; cum: number[]; totalLen: number; segCount: number },
  targetArc: number,
  isClosed: boolean
): VectorPoint | null {
  const { uniqueCount, cum, totalLen, segCount } = table;
  if (uniqueCount === 0 || segCount <= 0 || totalLen <= 1e-6) return null;

  let arc = targetArc;
  if (isClosed) {
    arc = ((arc % totalLen) + totalLen) % totalLen;
  } else {
    if (arc < 0 || arc > totalLen) return null;
  }

  let lo = 0;
  let hi = segCount - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid + 1] < arc) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const s0 = cum[lo];
  const s1 = cum[lo + 1];
  const span = Math.max(1e-6, s1 - s0);
  const alpha = Math.max(0, Math.min(1, (arc - s0) / span));
  const p0 = pts[lo];
  const p1 = pts[(lo + 1) % uniqueCount];
  return {
    x: p0.x + (p1.x - p0.x) * alpha,
    y: p0.y + (p1.y - p0.y) * alpha,
  };
}

function measureTurnAngleAtArc(
  pts: VectorPoint[],
  table: { uniqueCount: number; cum: number[]; totalLen: number; segCount: number },
  centerArc: number,
  chordR: number,
  isClosed: boolean
): number {
  const { totalLen } = table;
  if (!isClosed && (centerArc < chordR * 0.85 || totalLen - centerArc < chordR * 0.85)) {
    return 0;
  }
  const pCenter = samplePointAtArcDistance(pts, table, centerArc, isClosed);
  const pBack = samplePointAtArcDistance(pts, table, centerArc - chordR, isClosed);
  const pFwd = samplePointAtArcDistance(pts, table, centerArc + chordR, isClosed);
  if (!pCenter || !pBack || !pFwd) return 0;

  const v1 = { x: pCenter.x - pBack.x, y: pCenter.y - pBack.y };
  const v2 = { x: pFwd.x - pCenter.x, y: pFwd.y - pCenter.y };
  const l1 = Math.hypot(v1.x, v1.y);
  const l2 = Math.hypot(v2.x, v2.y);
  if (l1 <= 1e-4 || l2 <= 1e-4) return 0;
  const cos = Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / (l1 * l2)));
  return Math.acos(cos);
}

/**
 * Détection de coins saillants strictement invariante à la densité des points (arc-length pur) :
 * - Indépendante du pas d'échantillonnage du stylet ou de la subdivision des courbes Q/C.
 * - Mesure la ligne de base directement sur la géométrie à ±2.15R le long de l'arc
 *   (jamais faussée par un grand segment L adjacent).
 */
function detectLocalizedFreehandCorners(
  pts: VectorPoint[],
  existingCorners: boolean[],
  isClosed: boolean
): void {
  const n = pts.length;
  if (n < 5) return;

  const table = buildArcLengthTable(pts, isClosed);
  const { uniqueCount, cum, totalLen } = table;
  if (uniqueCount < 5 || totalLen < 8) return;

  const chordR = Math.min(6.5, Math.max(2.6, totalLen * 0.02));
  const turnAngles = new Array<number>(uniqueCount).fill(0);

  for (let i = 0; i < uniqueCount; i++) {
    turnAngles[i] = measureTurnAngleAtArc(pts, table, cum[i], chordR, isClosed);
  }

  const minPeakRad = (38 * Math.PI) / 180;
  const hardAngleRad = (72 * Math.PI) / 180;
  const baseOffsetArc = Math.min(totalLen * 0.14, Math.max(9.5, chordR * 2.15));
  const localMaxWinArc = Math.min(totalLen * 0.22, Math.max(7.5, chordR * 1.55));

  for (let i = 0; i < uniqueCount; i++) {
    const a = turnAngles[i];
    if (a < minPeakRad) continue;
    const arcI = cum[i];
    if (!isClosed && (arcI < chordR * 0.85 || totalLen - arcI < chordR * 0.85)) {
      continue;
    }

    const baseBack = measureTurnAngleAtArc(pts, table, arcI - baseOffsetArc, chordR, isClosed);
    const baseFwd = measureTurnAngleAtArc(pts, table, arcI + baseOffsetArc, chordR, isClosed);
    const baseline = (baseBack + baseFwd) * 0.5;
    if (a < hardAngleRad && baseline > 0.22 && a < baseline * 1.75) continue;

    // Vérifier que c'est le maximum local dans la fenêtre curviligne ±localMaxWinArc
    let isLocalMax = true;
    for (let j = 0; j < uniqueCount; j++) {
      if (j === i) continue;
      let dArc = Math.abs(cum[j] - arcI);
      if (isClosed) {
        dArc = Math.min(dArc, totalLen - dArc);
      }
      if (dArc > localMaxWinArc) continue;
      if (turnAngles[j] > a + 1e-4 || (Math.abs(turnAngles[j] - a) <= 1e-4 && j < i)) {
        isLocalMax = false;
        break;
      }
    }

    if (isLocalMax) {
      existingCorners[i] = true;
    }
  }
}

export function flattenVectorPathWithCorners(path: VectorPath): {
  points: VectorPoint[];
  cornerIndices: number[];
  isClosed: boolean;
} {
  let rawD = path.d || '';
  if (path.rect) {
    rawD = generateRoundedRectQuadraticPath(path.rect);
  } else if (path.circle) {
    rawD = generateEllipseCubicPath(path.circle.cx, path.circle.cy, path.circle.r, path.circle.r);
  }

  const normalizedD = rawD ? transformSvgPathD(rawD, (pt) => pt) : '';
  if (normalizedD) {
    const tokens = normalizedD.match(/[MLQCZ]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g);
    if (tokens && tokens.length > 0) {
      const pts: VectorPoint[] = [];
      const cornerMask: boolean[] = [];
      let idx = 0;
      let cur: VectorPoint = { x: 0, y: 0 };
      let start: VectorPoint = { x: 0, y: 0 };
      let isClosed = false;
      let firstOutTan: VectorPoint | null = null;
      let lastInTan: VectorPoint | null = null;
      let lastJoinIdx = -1;
      const nextNum = () => parseFloat(tokens[idx++]);

      const recordSegment = (
        segPts: VectorPoint[],
        inTan: VectorPoint,
        outTan: VectorPoint
      ) => {
        if (lastJoinIdx >= 0 && lastInTan && isSharpTurnVec(lastInTan, inTan)) {
          cornerMask[lastJoinIdx] = true;
        }
        if (!firstOutTan && Math.hypot(inTan.x, inTan.y) > 1e-4) {
          firstOutTan = inTan;
        }
        for (const sp of segPts) {
          pts.push(sp);
          cornerMask.push(false);
        }
        if (Math.hypot(outTan.x, outTan.y) > 1e-4) {
          lastInTan = outTan;
        }
        lastJoinIdx = pts.length - 1;
      };

      while (idx < tokens.length) {
        const cmd = tokens[idx++];
        if (cmd === 'M') {
          cur = { x: nextNum(), y: nextNum() };
          start = cur;
          pts.push(cur);
          cornerMask.push(false);
          lastJoinIdx = pts.length - 1;
          firstOutTan = null;
          lastInTan = null;
        } else if (cmd === 'L') {
          const next = { x: nextNum(), y: nextNum() };
          const tan = { x: next.x - cur.x, y: next.y - cur.y };
          recordSegment([next], tan, tan);
          cur = next;
        } else if (cmd === 'Q') {
          const c = { x: nextNum(), y: nextNum() };
          const end = { x: nextNum(), y: nextNum() };
          const chordLen = Math.hypot(end.x - cur.x, end.y - cur.y);
          const cageLen =
            Math.hypot(c.x - cur.x, c.y - cur.y) + Math.hypot(end.x - c.x, end.y - c.y);
          const perp =
            chordLen > 1e-4
              ? Math.abs((c.x - cur.x) * (end.y - cur.y) - (c.y - cur.y) * (end.x - cur.x)) / chordLen
              : cageLen;
          // Nombres pairs (2/4/6/8) pour garantir l'échantillonnage du sommet exact à t=0.5
          const steps =
            cageLen <= 2.2 ? (perp <= 0.05 ? 1 : 2) : cageLen <= 9 ? 4 : cageLen <= 28 ? 6 : 8;
          const segPts: VectorPoint[] = [];
          for (let s = 1; s <= steps; s++) {
            segPts.push(evalQuad(cur, c, end, s / steps));
          }
          const inTan = pickNonZeroVec(
            { x: c.x - cur.x, y: c.y - cur.y },
            { x: end.x - cur.x, y: end.y - cur.y }
          );
          const outTan = pickNonZeroVec(
            { x: end.x - c.x, y: end.y - c.y },
            { x: end.x - cur.x, y: end.y - cur.y }
          );
          recordSegment(segPts, inTan, outTan);
          cur = end;
        } else if (cmd === 'C') {
          const c1 = { x: nextNum(), y: nextNum() };
          const c2 = { x: nextNum(), y: nextNum() };
          const end = { x: nextNum(), y: nextNum() };
          const cageLen =
            Math.hypot(c1.x - cur.x, c1.y - cur.y) +
            Math.hypot(c2.x - c1.x, c2.y - c1.y) +
            Math.hypot(end.x - c2.x, end.y - c2.y);
          const steps = cageLen <= 3 ? 2 : cageLen <= 12 ? 4 : cageLen <= 32 ? 6 : 8;
          const segPts: VectorPoint[] = [];
          for (let s = 1; s <= steps; s++) {
            segPts.push(evalCubic(cur, c1, c2, end, s / steps));
          }
          const inTan = pickNonZeroVec(
            { x: c1.x - cur.x, y: c1.y - cur.y },
            { x: c2.x - cur.x, y: c2.y - cur.y },
            { x: end.x - cur.x, y: end.y - cur.y }
          );
          const outTan = pickNonZeroVec(
            { x: end.x - c2.x, y: end.y - c2.y },
            { x: end.x - c1.x, y: end.y - c1.y },
            { x: end.x - cur.x, y: end.y - cur.y }
          );
          recordSegment(segPts, inTan, outTan);
          cur = end;
        } else if (cmd === 'Z') {
          isClosed = true;
          const closeVec = { x: start.x - cur.x, y: start.y - cur.y };
          if (pts.length > 0 && Math.hypot(closeVec.x, closeVec.y) > 0.25) {
            recordSegment([{ ...start }], closeVec, closeVec);
          }
          if (pts.length >= 3 && lastInTan && firstOutTan && isSharpTurnVec(lastInTan, firstOutTan)) {
            cornerMask[0] = true;
            if (Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].y - pts[0].y) <= 0.5) {
              cornerMask[pts.length - 1] = true;
            }
          }
          cur = start;
        }
      }

      if (pts.length > 0) {
        const closedFlag = isClosed || Boolean(path.rect || path.circle || path.type === 'fill_bucket');
        if (path.rect && (path.rect.cornerRadius || 0) <= 0.25) {
          for (let i = 0; i < pts.length; i++) cornerMask[i] = true;
        } else if (!path.circle && !path.rect && (path.type === 'freehand' || path.type === 'fill_bucket')) {
          detectLocalizedFreehandCorners(pts, cornerMask, closedFlag);
        }
        const cornerIndices: number[] = [];
        for (let i = 0; i < cornerMask.length; i++) {
          if (cornerMask[i]) cornerIndices.push(i);
        }
        return {
          points: pts,
          cornerIndices,
          isClosed: closedFlag,
        };
      }
    }
  }

  const fallbackPts = path.points ? path.points.map((pt) => ({ ...pt })) : [{ x: 100, y: 100 }];
  const closedFlag = Boolean(
    path.rect || path.circle || path.type === 'fill_bucket' || path.d.trim().endsWith('Z')
  );
  const cornerMask = new Array<boolean>(fallbackPts.length).fill(false);
  if (fallbackPts.length >= 3) {
    for (let i = 1; i < fallbackPts.length - 1; i++) {
      const v1 = { x: fallbackPts[i].x - fallbackPts[i - 1].x, y: fallbackPts[i].y - fallbackPts[i - 1].y };
      const v2 = { x: fallbackPts[i + 1].x - fallbackPts[i].x, y: fallbackPts[i + 1].y - fallbackPts[i].y };
      if (isSharpTurnVec(v1, v2)) cornerMask[i] = true;
    }
  }
  const cornerIndices: number[] = [];
  for (let i = 0; i < cornerMask.length; i++) {
    if (cornerMask[i]) cornerIndices.push(i);
  }
  return {
    points: fallbackPts,
    cornerIndices,
    isClosed: closedFlag,
  };
}

/**
 * Convertit n'importe quel VectorPath (d SVG absolu/relatif, rect, circle, polyline, freehand)
 * en une liste dense de points 2D dans l'ordre du tracé.
 */
export function flattenVectorPathPoints(path: VectorPath): {
  points: VectorPoint[];
  isClosed: boolean;
} {
  const res = flattenVectorPathWithCorners(path);
  return { points: res.points, isClosed: res.isClosed };
}

/**
 * Ré-échantillonne une polyligne en `targetCount` sommets équidistants selon la longueur d'arc curviligne.
 */
export function resamplePointsByArcLength(
  points: VectorPoint[],
  targetCount = DEFAULT_MORPH_SAMPLE_COUNT,
  isClosed = false
): VectorPoint[] {
  const safeCount = Math.max(2, Math.round(targetCount));
  if (!points || points.length === 0) {
    return Array.from({ length: safeCount }, () => ({ x: 100, y: 100 }));
  }
  if (points.length === 1) {
    return Array.from({ length: safeCount }, () => ({ ...points[0] }));
  }

  const work = [...points];
  if (isClosed) {
    const first = work[0];
    const last = work[work.length - 1];
    if (Math.hypot(last.x - first.x, last.y - first.y) > 0.25) {
      work.push({ ...first });
    }
  }

  const cumLengths: number[] = [0];
  let totalLength = 0;
  for (let i = 1; i < work.length; i++) {
    const segLen = Math.hypot(work[i].x - work[i - 1].x, work[i].y - work[i - 1].y);
    totalLength += segLen;
    cumLengths.push(totalLength);
  }

  if (totalLength < 1e-4) {
    return Array.from({ length: safeCount }, () => ({ ...work[0] }));
  }

  const resampled: VectorPoint[] = [];
  const denom = isClosed ? safeCount : safeCount - 1;
  let segIdx = 0;

  for (let i = 0; i < safeCount; i++) {
    const targetDist = (i / denom) * totalLength;
    while (segIdx < cumLengths.length - 2 && cumLengths[segIdx + 1] < targetDist) {
      segIdx++;
    }
    const segStartDist = cumLengths[segIdx];
    const segEndDist = cumLengths[segIdx + 1];
    const segSpan = Math.max(1e-6, segEndDist - segStartDist);
    const alpha = Math.max(0, Math.min(1, (targetDist - segStartDist) / segSpan));
    const pA = work[segIdx];
    const pB = work[Math.min(work.length - 1, segIdx + 1)];
    resampled.push({
      x: Math.round((pA.x + (pB.x - pA.x) * alpha) * 100) / 100,
      y: Math.round((pA.y + (pB.y - pA.y) * alpha) * 100) / 100,
    });
  }

  return resampled;
}

function deduplicateCornerIndices(
  points: VectorPoint[],
  cornerIndices: number[],
  isClosed: boolean
): number[] {
  if (cornerIndices.length === 0 || points.length === 0) return [];
  const n = points.length;
  const lastRawIdx = n - 1;
  const skipDuplicateEnd =
    isClosed && n > 3 && Math.hypot(points[lastRawIdx].x - points[0].x, points[lastRawIdx].y - points[0].y) <= 0.5;
  const cleaned: number[] = [];
  for (const idx of cornerIndices) {
    if (idx < 0 || idx >= n) continue;
    const mappedIdx = skipDuplicateEnd && idx === lastRawIdx ? 0 : idx;
    if (!isClosed && (mappedIdx === 0 || mappedIdx === n - 1)) continue;
    const pt = points[mappedIdx];
    const tooClose = cleaned.some((cIdx) => {
      const cp = points[cIdx];
      return Math.hypot(cp.x - pt.x, cp.y - pt.y) < 1.5;
    });
    if (!tooClose) {
      cleaned.push(mappedIdx);
    }
  }
  return cleaned.sort((a, b) => a - b);
}

function resamplePointsPreservingCorners(
  points: VectorPoint[],
  cornerIndices: number[],
  targetCount = DEFAULT_MORPH_SAMPLE_COUNT,
  isClosed = false
): { points: VectorPoint[]; cornerWeights: number[]; dedupCorners: number[] } {
  const resampled = resamplePointsByArcLength(points, targetCount, isClosed);
  const cornerWeights = new Array<number>(resampled.length).fill(0);
  const dedupCorners = deduplicateCornerIndices(points, cornerIndices, isClosed);
  if (dedupCorners.length === 0 || points.length < 2) {
    return { points: resampled, cornerWeights, dedupCorners };
  }

  const work = [...points];
  if (isClosed) {
    const first = work[0];
    const last = work[work.length - 1];
    if (Math.hypot(last.x - first.x, last.y - first.y) > 0.25) {
      work.push({ ...first });
    }
  }
  const cumLengths: number[] = [0];
  let totalLength = 0;
  for (let i = 1; i < work.length; i++) {
    totalLength += Math.hypot(work[i].x - work[i - 1].x, work[i].y - work[i - 1].y);
    cumLengths.push(totalLength);
  }
  if (totalLength < 1e-4) {
    return { points: resampled, cornerWeights, dedupCorners };
  }

  const denom = isClosed ? resampled.length : Math.max(1, resampled.length - 1);
  const pinnedIndices = new Set<number>();

  for (const cIdx of dedupCorners) {
    const arcFrac = cumLengths[Math.min(cIdx, cumLengths.length - 1)] / totalLength;
    let idealIdx = Math.round(arcFrac * denom);
    if (isClosed) {
      idealIdx = ((idealIdx % resampled.length) + resampled.length) % resampled.length;
    } else {
      idealIdx = Math.max(1, Math.min(resampled.length - 2, idealIdx));
    }
    if (pinnedIndices.has(idealIdx)) {
      const candidates = [idealIdx + 1, idealIdx - 1, idealIdx + 2, idealIdx - 2];
      const free = candidates.find((cand) => {
        if (isClosed) {
          const wc = ((cand % resampled.length) + resampled.length) % resampled.length;
          return !pinnedIndices.has(wc);
        }
        return cand >= 1 && cand <= resampled.length - 2 && !pinnedIndices.has(cand);
      });
      if (free === undefined) continue;
      idealIdx = isClosed ? ((free % resampled.length) + resampled.length) % resampled.length : free;
    }
    pinnedIndices.add(idealIdx);
    const cp = points[cIdx];
    resampled[idealIdx] = {
      x: Math.round(cp.x * 100) / 100,
      y: Math.round(cp.y * 100) / 100,
    };
    cornerWeights[idealIdx] = 1;
  }

  return { points: resampled, cornerWeights, dedupCorners };
}

function measurePolylineLength(pts: VectorPoint[]): number {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return acc;
}

function computeSubpathMeta(path: VectorPath, sampleCount = DEFAULT_MORPH_SAMPLE_COUNT): NormalizedSubpath {
  const flat = flattenVectorPathWithCorners(path);
  const { points: resampled, cornerWeights, dedupCorners } = resamplePointsPreservingCorners(
    flat.points,
    flat.cornerIndices,
    sampleCount,
    flat.isClosed
  );
  const sigPoints = resamplePointsByArcLength(flat.points, ALIGNMENT_SIGNATURE_COUNT, flat.isClosed);
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < resampled.length; i++) {
    sx += resampled[i].x;
    sy += resampled[i].y;
  }
  const table = buildArcLengthTable(flat.points, flat.isClosed);
  const hasNoStroke =
    !path.stroke || path.stroke === 'none' || path.stroke === 'transparent' || (path.strokeWidth ?? 0) <= 0;
  const hasFill = Boolean(path.fill && path.fill !== 'none' && path.fill !== 'transparent');
  const isFillOnly = path.type === 'fill_bucket' || (hasNoStroke && hasFill);
  const isPureHardPolygon =
    dedupCorners.length > 0 &&
    flat.points.length <= 24 &&
    dedupCorners.length >= Math.max(2, table.uniqueCount - (flat.isClosed ? 0 : 2));

  return {
    points: resampled,
    sigPoints,
    cornerWeights,
    rawPoints: flat.points,
    rawCorners: dedupCorners,
    isClosed: flat.isClosed,
    isFillOnly,
    isPureHardPolygon,
    centroid: {
      x: sx / resampled.length,
      y: sy / resampled.length,
    },
    length: table.totalLen,
  };
}

function findBestAlignmentTransform(
  srcPts: VectorPoint[],
  dstPts: VectorPoint[],
  isClosed: boolean
): { bestShift: number; bestReversed: boolean } {
  const n = srcPts.length;
  if (n === 0 || dstPts.length !== n) return { bestShift: 0, bestReversed: false };

  if (!isClosed) {
    let costDirect = 0;
    let costRev = 0;
    for (let i = 0; i < n; i++) {
      const s = srcPts[i];
      const df = dstPts[i];
      const dr = dstPts[n - 1 - i];
      costDirect += (s.x - df.x) * (s.x - df.x) + (s.y - df.y) * (s.y - df.y);
      costRev += (s.x - dr.x) * (s.x - dr.x) + (s.y - dr.y) * (s.y - dr.y);
    }
    return { bestShift: 0, bestReversed: costRev < costDirect };
  }

  let bestCost = Infinity;
  let bestShift = 0;
  let bestReversed = false;
  const reversedDst = [...dstPts].reverse();

  for (const reversed of [false, true]) {
    const candidate = reversed ? reversedDst : dstPts;
    for (let shift = 0; shift < n; shift++) {
      let cost = 0;
      for (let i = 0; i < n; i++) {
        const s = srcPts[i];
        const d = candidate[(i + shift) % n];
        cost += (s.x - d.x) * (s.x - d.x) + (s.y - d.y) * (s.y - d.y);
        if (cost >= bestCost) break;
      }
      if (cost < bestCost) {
        bestCost = cost;
        bestShift = shift;
        bestReversed = reversed;
      }
    }
  }

  return { bestShift, bestReversed };
}

function applyAlignmentToArray<T>(arr: T[], bestShift: number, bestReversed: boolean): T[] {
  const base = bestReversed ? [...arr].reverse() : arr;
  if (bestShift === 0) return base;
  return [...base.slice(bestShift), ...base.slice(0, bestShift)];
}

/**
 * Aligne l'ordre (et le point de départ pour les formes fermées) de `dstPts` sur `srcPts`
 * pour éliminer toute torsion / effet nœud papillon pendant le morphing.
 */
export function alignTargetPointsForMorph(
  srcPts: VectorPoint[],
  dstPts: VectorPoint[],
  isClosed: boolean
): VectorPoint[] {
  const n = srcPts.length;
  if (n === 0 || dstPts.length !== n) return dstPts;
  const { bestShift, bestReversed } = findBestAlignmentTransform(srcPts, dstPts, isClosed);
  return applyAlignmentToArray(dstPts, bestShift, bestReversed);
}

function computeAdaptiveMorphSampleCount(metaA: NormalizedSubpath, metaB: NormalizedSubpath): number {
  if (metaA.isPureHardPolygon && metaB.isPureHardPolygon) {
    return DEFAULT_MORPH_SAMPLE_COUNT;
  }
  const maxRaw = Math.max(metaA.rawPoints.length, metaB.rawPoints.length);
  const maxLen = Math.max(metaA.length, metaB.length);
  if (maxRaw <= 24 && metaA.rawCorners.length === 0 && metaB.rawCorners.length === 0) {
    return Math.max(DEFAULT_MORPH_SAMPLE_COUNT, 96);
  }
  return Math.max(DEFAULT_MORPH_SAMPLE_COUNT, Math.min(MAX_ADAPTIVE_MORPH_SAMPLE_COUNT, Math.ceil(maxLen / 2.4)));
}

function distributeSegmentCounts(
  segsA: VectorPoint[][],
  segsB: VectorPoint[][],
  totalSamples: number,
  isClosed: boolean
): number[] {
  const k = segsA.length;
  if (k === 0) return [];
  const totalLenA = Math.max(1e-4, segsA.reduce((s, seg) => s + measurePolylineLength(seg), 0));
  const totalLenB = Math.max(1e-4, segsB.reduce((s, seg) => s + measurePolylineLength(seg), 0));
  const weights = segsA.map((seg, i) => {
    const fA = measurePolylineLength(seg) / totalLenA;
    const fB = measurePolylineLength(segsB[i]) / totalLenB;
    return Math.max(0.015, (fA + fB) * 0.5);
  });
  const weightSum = weights.reduce((a, b) => a + b, 0);

  const targetSteps = isClosed ? totalSamples : totalSamples - 1;
  if (targetSteps < k) return [];

  const steps = weights.map((w) => Math.max(1, Math.floor((w / weightSum) * targetSteps)));
  let assigned = steps.reduce((a, b) => a + b, 0);
  while (assigned < targetSteps) {
    let bestIdx = 0;
    let bestErr = -Infinity;
    for (let i = 0; i < k; i++) {
      const ideal = (weights[i] / weightSum) * targetSteps;
      const err = ideal - steps[i];
      if (err > bestErr) {
        bestErr = err;
        bestIdx = i;
      }
    }
    steps[bestIdx]++;
    assigned++;
  }
  while (assigned > targetSteps) {
    let bestIdx = -1;
    let worstExcess = -Infinity;
    for (let i = 0; i < k; i++) {
      if (steps[i] <= 1) continue;
      const ideal = (weights[i] / weightSum) * targetSteps;
      const excess = steps[i] - ideal;
      if (excess > worstExcess) {
        worstExcess = excess;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    steps[bestIdx]--;
    assigned--;
  }
  return steps;
}

interface CornerCandidateNode {
  rawIdx: number;
  arcFrac: number;
  pt: VectorPoint;
}

function buildCornerNodes(
  pts: VectorPoint[],
  cornerIndices: number[],
  isClosed: boolean
): {
  uniquePts: VectorPoint[];
  table: { uniqueCount: number; cum: number[]; totalLen: number; segCount: number };
  nodes: CornerCandidateNode[];
} {
  const table = buildArcLengthTable(pts, isClosed);
  const uniquePts = pts.slice(0, table.uniqueCount);
  const nodes: CornerCandidateNode[] = [];
  if (table.totalLen <= 1e-4) {
    return { uniquePts, table, nodes };
  }
  for (const idx of cornerIndices) {
    if (idx < 0 || idx >= table.uniqueCount) continue;
    nodes.push({
      rawIdx: idx,
      arcFrac: (table.cum[idx] ?? 0) / table.totalLen,
      pt: uniquePts[idx],
    });
  }
  nodes.sort((a, b) => a.arcFrac - b.arcFrac);
  return { uniquePts, table, nodes };
}

function computeBoundingDiagonal(pts: VectorPoint[]): number {
  if (pts.length === 0) return 100;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return Math.max(20, Math.hypot(maxX - minX, maxY - minY));
}

function slicePolylineByArcSpan(
  pts: VectorPoint[],
  table: { uniqueCount: number; cum: number[]; totalLen: number; segCount: number },
  startArc: number,
  endArc: number,
  isClosed: boolean
): VectorPoint[] {
  const { uniqueCount, cum, totalLen } = table;
  if (uniqueCount < 2 || totalLen <= 1e-6) {
    return pts.length > 0 ? [{ ...pts[0] }, { ...pts[0] }] : [{ x: 100, y: 100 }, { x: 100, y: 100 }];
  }

  const pStart = samplePointAtArcDistance(pts, table, startArc, isClosed) || pts[0];
  const pEnd = samplePointAtArcDistance(pts, table, endArc, isClosed) || pts[uniqueCount - 1];
  const out: VectorPoint[] = [pStart];

  if (!isClosed) {
    for (let i = 0; i < uniqueCount; i++) {
      const s = cum[i];
      if (s > startArc + 1e-3 && s < endArc - 1e-3) {
        out.push(pts[i]);
      }
    }
    out.push(pEnd);
    return out;
  }

  const s0 = ((startArc % totalLen) + totalLen) % totalLen;
  const span = Math.max(0, endArc - startArc);
  const candidates: { rel: number; pt: VectorPoint }[] = [];
  for (let i = 0; i < uniqueCount; i++) {
    let rel = cum[i] - s0;
    if (rel < 0) rel += totalLen;
    if (rel > 1e-3 && rel < span - 1e-3) {
      candidates.push({ rel, pt: pts[i] });
    }
  }
  candidates.sort((a, b) => a.rel - b.rel);
  for (const c of candidates) {
    out.push(c.pt);
  }
  out.push(pEnd);
  return out;
}

/**
 * Aligne et apparie les coins de A et B de façon élastique (programmation dynamique sur l'ordre du tracé).
 * Contrairement à l'ancien appariement tout-ou-rien, préserve tous les coins correspondants même lorsque
 * le nombre de coins varie entre deux clés, et gère les boucles fermées à 1 ou N coins.
 */
function buildCornerAlignedMorphPair(
  metaA: NormalizedSubpath,
  metaB: NormalizedSubpath,
  bestShiftFrac: number,
  bestReversed: boolean,
  sampleCount: number
): {
  srcPts: VectorPoint[];
  dstPts: VectorPoint[];
  srcWeights: number[];
  dstWeights: number[];
} | null {
  if (metaA.isClosed !== metaB.isClosed) return null;
  if (metaA.rawCorners.length === 0 && metaB.rawCorners.length === 0) return null;

  const isClosed = metaA.isClosed;
  const { uniquePts: rawPtsA, table: tableA, nodes: nodesA } = buildCornerNodes(
    metaA.rawPoints,
    metaA.rawCorners,
    isClosed
  );

  const tableBRaw = buildArcLengthTable(metaB.rawPoints, isClosed);
  const trimB = metaB.rawPoints.slice(0, tableBRaw.uniqueCount);
  let orderedB = trimB;
  let rawCornersB = metaB.rawCorners.filter((c) => c < trimB.length);
  if (bestReversed) {
    orderedB = [...trimB].reverse();
    rawCornersB = rawCornersB.map((idx) => orderedB.length - 1 - idx).sort((a, b) => a - b);
  }
  const { uniquePts: rawPtsB, table: tableB, nodes: rawNodesB } = buildCornerNodes(
    orderedB,
    rawCornersB,
    isClosed
  );

  if (tableA.totalLen <= 1e-4 || tableB.totalLen <= 1e-4) return null;

  const diag = Math.max(computeBoundingDiagonal(rawPtsA), computeBoundingDiagonal(rawPtsB));
  const matchBudget = 0.42;
  const maxArcGap = 0.28;

  // Ordonner nodesB selon l'arc recalé par bestShiftFrac (modulo 1 si fermé)
  const shiftedNodesB = rawNodesB
    .map((nb) => ({
      ...nb,
      shiftedFrac: isClosed ? (((nb.arcFrac - bestShiftFrac) % 1) + 1) % 1 : nb.arcFrac,
    }))
    .sort((a, b) => a.shiftedFrac - b.shiftedFrac);

  const K = nodesA.length;
  const M = shiftedNodesB.length;

  let bestPairs: { idxA: number; idxB: number }[] = [];
  if (K > 0 && M > 0) {
    const rotations = isClosed && K * M <= 400 ? M : 1;
    let bestScore = -1;

    for (let rot = 0; rot < rotations; rot++) {
      const rotatedB =
        rot === 0
          ? shiftedNodesB
          : [...shiftedNodesB.slice(rot), ...shiftedNodesB.slice(0, rot)];

      const dp: number[][] = Array.from({ length: K + 1 }, () => new Array(M + 1).fill(0));
      const choice: number[][] = Array.from({ length: K + 1 }, () => new Array(M + 1).fill(0));

      for (let i = 1; i <= K; i++) {
        for (let j = 1; j <= M; j++) {
          let bestVal = dp[i - 1][j];
          let act = 1; // skip A
          if (dp[i][j - 1] > bestVal) {
            bestVal = dp[i][j - 1];
            act = 2; // skip B
          }
          const cA = nodesA[i - 1];
          const cB = rotatedB[j - 1];
          let dArc = Math.abs(cA.arcFrac - cB.shiftedFrac);
          if (isClosed) dArc = Math.min(dArc, 1 - dArc);
          const dPos = Math.hypot(cA.pt.x - cB.pt.x, cA.pt.y - cB.pt.y) / diag;
          const cost = dArc * 1.35 + dPos * 0.65;
          if (dArc <= maxArcGap && cost < matchBudget) {
            const cand = dp[i - 1][j - 1] + (matchBudget - cost) + 0.05;
            if (cand > bestVal) {
              bestVal = cand;
              act = 3; // match
            }
          }
          dp[i][j] = bestVal;
          choice[i][j] = act;
        }
      }

      if (dp[K][M] > bestScore) {
        bestScore = dp[K][M];
        const recovered: { idxA: number; idxB: number }[] = [];
        let i = K;
        let j = M;
        while (i > 0 && j > 0) {
          const act = choice[i][j];
          if (act === 3) {
            recovered.push({ idxA: i - 1, idxB: (j - 1 + rot) % M });
            i--;
            j--;
          } else if (act === 1) {
            i--;
          } else {
            j--;
          }
        }
        bestPairs = recovered.reverse();
      }
    }
  }

  const matchedASet = new Set(bestPairs.map((p) => p.idxA));
  const matchedBSet = new Set(bestPairs.map((p) => p.idxB));

  interface StopEvent {
    arcA: number;
    arcB: number;
    wA: number;
    wB: number;
  }

  const segsA: VectorPoint[][] = [];
  const segsB: VectorPoint[][] = [];
  const nodeWeightsA: number[] = [];
  const nodeWeightsB: number[] = [];

  if (!isClosed) {
    // Croiser les points d'ancrage appariés + coins non appariés projetés dans chaque intervalle
    const anchors: StopEvent[] = [{ arcA: 0, arcB: 0, wA: 0, wB: 0 }];
    for (const mp of bestPairs) {
      anchors.push({
        arcA: nodesA[mp.idxA].arcFrac * tableA.totalLen,
        arcB: shiftedNodesB[mp.idxB].arcFrac * tableB.totalLen,
        wA: 1,
        wB: 1,
      });
    }
    anchors.push({ arcA: tableA.totalLen, arcB: tableB.totalLen, wA: 0, wB: 0 });

    const allStops: StopEvent[] = [anchors[0]];
    for (let k = 0; k < anchors.length - 1; k++) {
      const st = anchors[k];
      const en = anchors[k + 1];
      const spanA = Math.max(1e-4, en.arcA - st.arcA);
      const spanB = Math.max(1e-4, en.arcB - st.arcB);
      const inner: { frac: number; arcA: number; arcB: number; wA: number; wB: number }[] = [];

      nodesA.forEach((nA, idxA) => {
        if (matchedASet.has(idxA)) return;
        const arc = nA.arcFrac * tableA.totalLen;
        if (arc > st.arcA + 1e-3 && arc < en.arcA - 1e-3) {
          const frac = (arc - st.arcA) / spanA;
          inner.push({ frac, arcA: arc, arcB: st.arcB + frac * spanB, wA: 1, wB: 0 });
        }
      });
      shiftedNodesB.forEach((nB, idxB) => {
        if (matchedBSet.has(idxB)) return;
        const arc = nB.arcFrac * tableB.totalLen;
        if (arc > st.arcB + 1e-3 && arc < en.arcB - 1e-3) {
          const frac = (arc - st.arcB) / spanB;
          inner.push({ frac, arcA: st.arcA + frac * spanA, arcB: arc, wA: 0, wB: 1 });
        }
      });

      inner.sort((a, b) => a.frac - b.frac);
      for (const it of inner) {
        const lastStop = allStops[allStops.length - 1];
        if (it.arcA - lastStop.arcA > 0.2 && it.arcB - lastStop.arcB > 0.2) {
          allStops.push({ arcA: it.arcA, arcB: it.arcB, wA: it.wA, wB: it.wB });
        } else {
          lastStop.wA = Math.max(lastStop.wA, it.wA);
          lastStop.wB = Math.max(lastStop.wB, it.wB);
        }
      }
      const prevBeforeEnd = allStops[allStops.length - 1];
      if (en.arcA - prevBeforeEnd.arcA > 0.2 && en.arcB - prevBeforeEnd.arcB > 0.2) {
        allStops.push(en);
      } else {
        allStops[allStops.length - 1] = {
          arcA: en.arcA,
          arcB: en.arcB,
          wA: Math.max(prevBeforeEnd.wA, en.wA),
          wB: Math.max(prevBeforeEnd.wB, en.wB),
        };
      }
    }

    if (allStops.length < 2) return null;
    for (let i = 0; i < allStops.length - 1; i++) {
      segsA.push(slicePolylineByArcSpan(rawPtsA, tableA, allStops[i].arcA, allStops[i + 1].arcA, false));
      segsB.push(slicePolylineByArcSpan(rawPtsB, tableB, allStops[i].arcB, allStops[i + 1].arcB, false));
      nodeWeightsA.push(allStops[i].wA);
      nodeWeightsB.push(allStops[i].wB);
    }
    nodeWeightsA.push(allStops[allStops.length - 1].wA);
    nodeWeightsB.push(allStops[allStops.length - 1].wB);

    const steps = distributeSegmentCounts(segsA, segsB, sampleCount, false);
    if (steps.length !== segsA.length) return null;

    const srcPts: VectorPoint[] = [];
    const dstPts: VectorPoint[] = [];
    const srcWeights: number[] = [];
    const dstWeights: number[] = [];
    for (let i = 0; i < segsA.length; i++) {
      const subA = resamplePointsByArcLength(segsA[i], steps[i] + 1, false);
      const subB = resamplePointsByArcLength(segsB[i], steps[i] + 1, false);
      const limit = i === segsA.length - 1 ? subA.length : subA.length - 1;
      for (let j = 0; j < limit; j++) {
        srcPts.push(subA[j]);
        dstPts.push(subB[j]);
        if (j === 0) {
          srcWeights.push(nodeWeightsA[i]);
          dstWeights.push(nodeWeightsB[i]);
        } else if (i === segsA.length - 1 && j === subA.length - 1) {
          srcWeights.push(nodeWeightsA[i + 1]);
          dstWeights.push(nodeWeightsB[i + 1]);
        } else {
          srcWeights.push(0);
          dstWeights.push(0);
        }
      }
    }
    return srcPts.length === sampleCount ? { srcPts, dstPts, srcWeights, dstWeights } : null;
  }

  // Contour fermé : construire un cycle ordonné d'ancrages [0 .. p-1]
  // S'il n'y a aucun couple apparié (ex: cercle -> carré), ancrer directement sur le 1er coin existant
  const cycleAnchors: { fracA: number; fracB: number; wA: number; wB: number }[] = [];
  if (bestPairs.length > 0) {
    for (const mp of bestPairs) {
      cycleAnchors.push({
        fracA: nodesA[mp.idxA].arcFrac,
        fracB: shiftedNodesB[mp.idxB].arcFrac,
        wA: 1,
        wB: 1,
      });
    }
  } else if (nodesA.length > 0) {
    cycleAnchors.push({
      fracA: nodesA[0].arcFrac,
      fracB: (((nodesA[0].arcFrac + bestShiftFrac) % 1) + 1) % 1,
      wA: 1,
      wB: 0,
    });
  } else {
    cycleAnchors.push({
      fracA: shiftedNodesB[0].shiftedFrac,
      fracB: shiftedNodesB[0].arcFrac,
      wA: 0,
      wB: 1,
    });
  }

  const unwrapCycleSpan = (fromFrac: number, toFrac: number, forceFullOnSingle: boolean) => {
    let diff = toFrac - fromFrac;
    while (diff < 0) diff += 1;
    if (forceFullOnSingle && diff <= 1e-5) diff = 1;
    return diff;
  };

  const pCount = cycleAnchors.length;
  const fullCycleStops: StopEvent[] = [];

  for (let c = 0; c < pCount; c++) {
    const cur = cycleAnchors[c];
    const nxt = cycleAnchors[(c + 1) % pCount];
    const spanFracA = unwrapCycleSpan(cur.fracA, nxt.fracA, pCount === 1);
    const spanFracB = unwrapCycleSpan(cur.fracB, nxt.fracB, pCount === 1);

    const stArcA = cur.fracA * tableA.totalLen;
    const stArcB = cur.fracB * tableB.totalLen;
    fullCycleStops.push({ arcA: stArcA, arcB: stArcB, wA: cur.wA, wB: cur.wB });

    const inner: { t: number; arcA: number; arcB: number; wA: number; wB: number }[] = [];
    nodesA.forEach((nA, idxA) => {
      if (matchedASet.has(idxA)) return;
      const rel = unwrapCycleSpan(cur.fracA, nA.arcFrac, false);
      if (rel > 1e-4 && rel < spanFracA - 1e-4) {
        const t = rel / spanFracA;
        inner.push({
          t,
          arcA: stArcA + rel * tableA.totalLen,
          arcB: stArcB + t * spanFracB * tableB.totalLen,
          wA: 1,
          wB: 0,
        });
      }
    });
    shiftedNodesB.forEach((nB, idxB) => {
      if (matchedBSet.has(idxB)) return;
      const rel = unwrapCycleSpan(cur.fracB, nB.arcFrac, false);
      if (rel > 1e-4 && rel < spanFracB - 1e-4) {
        const t = rel / spanFracB;
        inner.push({
          t,
          arcA: stArcA + t * spanFracA * tableA.totalLen,
          arcB: stArcB + rel * tableB.totalLen,
          wA: 0,
          wB: 1,
        });
      }
    });
    inner.sort((a, b) => a.t - b.t);
    for (const it of inner) {
      const prevStop = fullCycleStops[fullCycleStops.length - 1];
      if (it.arcA - prevStop.arcA > 0.2 && it.arcB - prevStop.arcB > 0.2) {
        fullCycleStops.push({ arcA: it.arcA, arcB: it.arcB, wA: it.wA, wB: it.wB });
      } else {
        prevStop.wA = Math.max(prevStop.wA, it.wA);
        prevStop.wB = Math.max(prevStop.wB, it.wB);
      }
    }
  }

  const totalStops = fullCycleStops.length;
  if (totalStops === 0) return null;

  for (let i = 0; i < totalStops; i++) {
    const a0 = fullCycleStops[i];
    const a1 = fullCycleStops[(i + 1) % totalStops];
    let endArcA = a1.arcA;
    while (endArcA <= a0.arcA + 1e-4) endArcA += tableA.totalLen;
    let endArcB = a1.arcB;
    while (endArcB <= a0.arcB + 1e-4) endArcB += tableB.totalLen;
    segsA.push(slicePolylineByArcSpan(rawPtsA, tableA, a0.arcA, endArcA, true));
    segsB.push(slicePolylineByArcSpan(rawPtsB, tableB, a0.arcB, endArcB, true));
    nodeWeightsA.push(a0.wA);
    nodeWeightsB.push(a0.wB);
  }

  const steps = distributeSegmentCounts(segsA, segsB, sampleCount, true);
  if (steps.length !== segsA.length) return null;

  const srcPts: VectorPoint[] = [];
  const dstPts: VectorPoint[] = [];
  const srcWeights: number[] = [];
  const dstWeights: number[] = [];
  for (let i = 0; i < segsA.length; i++) {
    const subA = resamplePointsByArcLength(segsA[i], steps[i] + 1, false);
    const subB = resamplePointsByArcLength(segsB[i], steps[i] + 1, false);
    for (let j = 0; j < subA.length - 1; j++) {
      srcPts.push(subA[j]);
      dstPts.push(subB[j]);
      srcWeights.push(j === 0 ? nodeWeightsA[i] : 0);
      dstWeights.push(j === 0 ? nodeWeightsB[i] : 0);
    }
  }

  return srcPts.length === sampleCount ? { srcPts, dstPts, srcWeights, dstWeights } : null;
}

function buildPreparedMorphPairs(
  pathsA: VectorPath[],
  pathsB: VectorPath[]
): PreparedMorphPair[] {
  const metaA = pathsA.map((p) => ({ path: p, meta: computeSubpathMeta(p) }));
  const metaB = pathsB.map((p) => ({ path: p, meta: computeSubpathMeta(p) }));

  const usedB = new Set<number>();
  const matchedPairs: { idxA: number; idxB: number }[] = [];
  const unmatchedA: number[] = [];

  // 1. Correspondance exacte par ID conservé (si duplication/retouche)
  metaA.forEach((a, idxA) => {
    const exactB = metaB.findIndex((b, idxB) => !usedB.has(idxB) && b.path.id === a.path.id);
    if (exactB >= 0) {
      usedB.add(exactB);
      matchedPairs.push({ idxA, idxB: exactB });
    } else {
      unmatchedA.push(idxA);
    }
  });

  // 2. Appariement glouton optimal (distance des centroïdes + compatibilité fermé/ouvert)
  const remainingB = metaB
    .map((_, idxB) => idxB)
    .filter((idxB) => !usedB.has(idxB));

  if (unmatchedA.length === 1 && remainingB.length === 1) {
    matchedPairs.push({ idxA: unmatchedA[0], idxB: remainingB[0] });
    usedB.add(remainingB[0]);
  } else if (unmatchedA.length > 0 && remainingB.length > 0) {
    const candidates: { idxA: number; idxB: number; cost: number }[] = [];
    for (const idxA of unmatchedA) {
      const mA = metaA[idxA].meta;
      for (const idxB of remainingB) {
        const mB = metaB[idxB].meta;
        const distSq =
          (mA.centroid.x - mB.centroid.x) ** 2 + (mA.centroid.y - mB.centroid.y) ** 2;
        const closedPenalty = mA.isClosed !== mB.isClosed ? 2500 : 0;
        const rolePenalty = mA.isFillOnly !== mB.isFillOnly ? 10000 : 0;
        const orderPenalty = Math.abs(idxA - idxB) * 25;
        candidates.push({ idxA, idxB, cost: distSq + closedPenalty + rolePenalty + orderPenalty });
      }
    }
    candidates.sort((c1, c2) => c1.cost - c2.cost);
    const assignedA = new Set<number>();
    for (const cand of candidates) {
      if (assignedA.has(cand.idxA) || usedB.has(cand.idxB)) continue;
      assignedA.add(cand.idxA);
      usedB.add(cand.idxB);
      matchedPairs.push({ idxA: cand.idxA, idxB: cand.idxB });
    }
  }

  matchedPairs.sort((p1, p2) => p1.idxA - p2.idxA);
  const result: PreparedMorphPair[] = [];

  const matchedASet = new Set(matchedPairs.map((p) => p.idxA));

  for (const { idxA, idxB } of matchedPairs) {
    const itemA = metaA[idxA];
    const itemB = metaB[idxB];
    const isClosed = itemA.meta.isClosed && itemB.meta.isClosed;
    const alignAnyClosed = itemA.meta.isClosed || itemB.meta.isClosed;

    // Signature rapide 48 pts pour orienter sans coût O(N²)
    const { bestShift: sigShift, bestReversed } = findBestAlignmentTransform(
      itemA.meta.sigPoints,
      itemB.meta.sigPoints,
      alignAnyClosed
    );
    const bestShiftFrac = sigShift / ALIGNMENT_SIGNATURE_COUNT;
    const sampleCount = computeAdaptiveMorphSampleCount(itemA.meta, itemB.meta);

    const cornerAligned = buildCornerAlignedMorphPair(
      itemA.meta,
      itemB.meta,
      bestShiftFrac,
      bestReversed,
      sampleCount
    );

    let srcPts: VectorPoint[];
    let dstPts: VectorPoint[];
    let srcCornerWeights: number[];
    let dstCornerWeights: number[];

    if (cornerAligned) {
      srcPts = cornerAligned.srcPts;
      dstPts = cornerAligned.dstPts;
      srcCornerWeights = cornerAligned.srcWeights;
      dstCornerWeights = cornerAligned.dstWeights;
    } else {
      const highResA =
        sampleCount === DEFAULT_MORPH_SAMPLE_COUNT
          ? itemA.meta.points
          : resamplePointsByArcLength(itemA.meta.rawPoints, sampleCount, itemA.meta.isClosed);
      const highResB =
        sampleCount === DEFAULT_MORPH_SAMPLE_COUNT
          ? itemB.meta.points
          : resamplePointsByArcLength(itemB.meta.rawPoints, sampleCount, itemB.meta.isClosed);
      const exactShift = alignAnyClosed
        ? Math.round(bestShiftFrac * sampleCount) % sampleCount
        : 0;
      srcPts = highResA;
      dstPts = applyAlignmentToArray(highResB, exactShift, bestReversed);
      srcCornerWeights = new Array<number>(sampleCount).fill(0);
      dstCornerWeights = new Array<number>(sampleCount).fill(0);
    }

    const preferPolyline =
      (itemA.path.type === 'polyline' || itemA.path.type === 'straight') &&
      (itemB.path.type === 'polyline' || itemB.path.type === 'straight');
    const preserveFillType =
      itemA.path.type === 'fill_bucket' && itemB.path.type === 'fill_bucket';

    result.push({
      kind: 'pair',
      srcPath: itemA.path,
      dstPath: itemB.path,
      srcPts,
      dstPts,
      srcCornerWeights,
      dstCornerWeights,
      isClosed,
      preferPolyline,
      preserveFillType,
      centroid: itemA.meta.centroid,
    });
  }

  // 3. Traits orphelins (présents uniquement sur A -> rétraction + fondu ; uniquement sur B -> croissance + fondu)
  metaA.forEach((itemA, idxA) => {
    if (matchedASet.has(idxA)) return;
    result.push({
      kind: 'fade_out',
      srcPath: itemA.path,
      srcPts: itemA.meta.points,
      dstPts: itemA.meta.points.map(() => ({ ...itemA.meta.centroid })),
      srcCornerWeights: itemA.meta.cornerWeights,
      dstCornerWeights: itemA.meta.cornerWeights,
      isClosed: itemA.meta.isClosed,
      preferPolyline: itemA.path.type === 'polyline' || itemA.path.type === 'straight',
      preserveFillType: itemA.path.type === 'fill_bucket',
      centroid: itemA.meta.centroid,
    });
  });

  metaB.forEach((itemB, idxB) => {
    if (usedB.has(idxB)) return;
    result.push({
      kind: 'fade_in',
      dstPath: itemB.path,
      srcPts: itemB.meta.points.map(() => ({ ...itemB.meta.centroid })),
      dstPts: itemB.meta.points,
      srcCornerWeights: itemB.meta.cornerWeights,
      dstCornerWeights: itemB.meta.cornerWeights,
      isClosed: itemB.meta.isClosed,
      preferPolyline: itemB.path.type === 'polyline' || itemB.path.type === 'straight',
      preserveFillType: itemB.path.type === 'fill_bucket',
      centroid: itemB.meta.centroid,
    });
  });

  return result;
}

function getCachedMorphPairs(pathsA: VectorPath[], pathsB: VectorPath[]): PreparedMorphPair[] {
  let inner = morphPairCache.get(pathsA);
  if (inner) {
    const cached = inner.get(pathsB);
    if (cached) return cached;
  } else {
    inner = new WeakMap();
    morphPairCache.set(pathsA, inner);
  }
  const built = buildPreparedMorphPairs(pathsA, pathsB);
  inner.set(pathsB, built);
  return built;
}

function computeCurveAnglesAndLengths(
  pts: VectorPoint[],
  isClosed: boolean
): { angles: number[]; segLens: number[]; totalLen: number; centroid: VectorPoint } {
  const n = pts.length;
  const segCount = isClosed ? n : Math.max(0, n - 1);
  const angles: number[] = new Array(segCount);
  const segLens: number[] = new Array(segCount);
  let totalLen = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += pts[i].x;
    sy += pts[i].y;
  }
  const centroid = {
    x: n > 0 ? sx / n : 100,
    y: n > 0 ? sy / n : 100,
  };

  let prevAngle = 0;
  for (let i = 0; i < segCount; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % n];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy);
    segLens[i] = len;
    totalLen += len;
    let rawAngle = len > 1e-5 ? Math.atan2(dy, dx) : prevAngle;
    if (i > 0) {
      while (rawAngle - prevAngle > Math.PI) rawAngle -= Math.PI * 2;
      while (rawAngle - prevAngle < -Math.PI) rawAngle += Math.PI * 2;
    }
    angles[i] = rawAngle;
    prevAngle = rawAngle;
  }
  return { angles, segLens, totalLen, centroid };
}

function interpolateCurveLengthPoints(
  srcPts: VectorPoint[],
  dstPts: VectorPoint[],
  t: number,
  isClosed: boolean
): VectorPoint[] {
  const n = srcPts.length;
  if (n < 2 || dstPts.length !== n) {
    return srcPts.map((a, i) => {
      const b = dstPts[i] || a;
      return {
        x: Math.round((a.x + (b.x - a.x) * t) * 100) / 100,
        y: Math.round((a.y + (b.y - a.y) * t) * 100) / 100,
      };
    });
  }

  const metaA = computeCurveAnglesAndLengths(srcPts, isClosed);
  const metaB = computeCurveAnglesAndLengths(dstPts, isClosed);

  if (metaA.totalLen < 0.5 || metaB.totalLen < 0.5) {
    return srcPts.map((a, i) => {
      const b = dstPts[i] || a;
      return {
        x: Math.round((a.x + (b.x - a.x) * t) * 100) / 100,
        y: Math.round((a.y + (b.y - a.y) * t) * 100) / 100,
      };
    });
  }

  // Aligner globalement les branches angulaires moyennes à 2π près
  const segCount = metaA.angles.length;
  let sumDiff = 0;
  for (let i = 0; i < segCount; i++) {
    sumDiff += metaB.angles[i] - metaA.angles[i];
  }
  const meanDiff = segCount > 0 ? sumDiff / segCount : 0;
  const branchShift = Math.round(meanDiff / (Math.PI * 2)) * Math.PI * 2;

  const reconstructed: VectorPoint[] = [{ x: 0, y: 0 }];
  let curX = 0;
  let curY = 0;

  for (let i = 0; i < segCount; i++) {
    const aA = metaA.angles[i];
    const aB = metaB.angles[i] - branchShift;
    const angleT = aA + (aB - aA) * t;
    const lenT = metaA.segLens[i] + (metaB.segLens[i] - metaA.segLens[i]) * t;
    curX += Math.cos(angleT) * lenT;
    curY += Math.sin(angleT) * lenT;
    reconstructed.push({ x: curX, y: curY });
  }

  if (isClosed) {
    const endPt = reconstructed[reconstructed.length - 1];
    const errX = endPt.x - reconstructed[0].x;
    const errY = endPt.y - reconstructed[0].y;
    const closedPts: VectorPoint[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const frac = i / segCount;
      closedPts[i] = {
        x: reconstructed[i].x - errX * frac,
        y: reconstructed[i].y - errY * frac,
      };
    }
    let rx = 0;
    let ry = 0;
    for (let i = 0; i < n; i++) {
      rx += closedPts[i].x;
      ry += closedPts[i].y;
    }
    const reconCentroidX = rx / n;
    const reconCentroidY = ry / n;
    const targetCx = metaA.centroid.x + (metaB.centroid.x - metaA.centroid.x) * t;
    const targetCy = metaA.centroid.y + (metaB.centroid.y - metaA.centroid.y) * t;
    const dx = targetCx - reconCentroidX;
    const dy = targetCy - reconCentroidY;
    return closedPts.map((pt) => ({
      x: Math.round((pt.x + dx) * 100) / 100,
      y: Math.round((pt.y + dy) * 100) / 100,
    }));
  }

  // Open stroke: choisir un ancrage naturel (bout fixe si un bout reste quasiment immobile, sinon centroïde)
  let rx = 0;
  let ry = 0;
  for (let i = 0; i < n; i++) {
    rx += reconstructed[i].x;
    ry += reconstructed[i].y;
  }
  const reconCx = rx / n;
  const reconCy = ry / n;
  const targetCx = metaA.centroid.x + (metaB.centroid.x - metaA.centroid.x) * t;
  const targetCy = metaA.centroid.y + (metaB.centroid.y - metaA.centroid.y) * t;

  const dStart = Math.hypot(dstPts[0].x - srcPts[0].x, dstPts[0].y - srcPts[0].y);
  const dEnd = Math.hypot(dstPts[n - 1].x - srcPts[n - 1].x, dstPts[n - 1].y - srcPts[n - 1].y);

  let anchorShiftX = targetCx - reconCx;
  let anchorShiftY = targetCy - reconCy;

  if (dStart < 4 && dEnd > 10) {
    const pinX = srcPts[0].x + (dstPts[0].x - srcPts[0].x) * t;
    const pinY = srcPts[0].y + (dstPts[0].y - srcPts[0].y) * t;
    anchorShiftX = pinX - reconstructed[0].x;
    anchorShiftY = pinY - reconstructed[0].y;
  } else if (dEnd < 4 && dStart > 10) {
    const pinX = srcPts[n - 1].x + (dstPts[n - 1].x - srcPts[n - 1].x) * t;
    const pinY = srcPts[n - 1].y + (dstPts[n - 1].y - srcPts[n - 1].y) * t;
    anchorShiftX = pinX - reconstructed[n - 1].x;
    anchorShiftY = pinY - reconstructed[n - 1].y;
  }

  return reconstructed.slice(0, n).map((pt) => ({
    x: Math.round((pt.x + anchorShiftX) * 100) / 100,
    y: Math.round((pt.y + anchorShiftY) * 100) / 100,
  }));
}

/**
 * Interpole en douceur une liste de tracés `pathsA` vers `pathsB` à `t ∈ [0, 1]`.
 * Utilise le cache de rééchantillonnage curviligne et garantit l'alignement anti-torsion.
 */
export function interpolateMorphPaths(
  pathsA: VectorPath[],
  pathsB: VectorPath[],
  t: number,
  mode: MorphInterpolationMode = 'linear'
): VectorPath[] {
  const safeT = Math.max(0, Math.min(1, t));
  if (safeT <= 1e-4) return pathsA;
  if (safeT >= 1 - 1e-4) return pathsB;

  const prepared = getCachedMorphPairs(pathsA, pathsB);
  const out: VectorPath[] = [];

  for (let pIdx = 0; pIdx < prepared.length; pIdx++) {
    const item = prepared[pIdx];
    if (item.kind === 'fade_out' && safeT >= 0.99) continue;
    if (item.kind === 'fade_in' && safeT <= 0.01) continue;

    let pts: VectorPoint[];
    if (mode === 'curve_length' && item.kind === 'pair') {
      pts = interpolateCurveLengthPoints(item.srcPts, item.dstPts, safeT, item.isClosed);
    } else {
      pts = new Array(item.srcPts.length);
      for (let i = 0; i < item.srcPts.length; i++) {
        const a = item.srcPts[i];
        const b = item.dstPts[i];
        pts[i] = {
          x: Math.round((a.x + (b.x - a.x) * safeT) * 100) / 100,
          y: Math.round((a.y + (b.y - a.y) * safeT) * 100) / 100,
        };
      }
    }

    const baseSrc = item.srcPath;
    const baseDst = item.dstPath;
    const bothNoStroke =
      (!baseSrc?.stroke || baseSrc.stroke === 'none' || (baseSrc.strokeWidth ?? 0) <= 0) &&
      (!baseDst?.stroke || baseDst.stroke === 'none' || (baseDst.strokeWidth ?? 0) <= 0);
    const stroke = bothNoStroke
      ? 'none'
      : item.kind === 'fade_out'
      ? interpolateMorphCssColor(baseSrc?.stroke, 'transparent', safeT)
      : item.kind === 'fade_in'
      ? interpolateMorphCssColor('transparent', baseDst?.stroke, safeT)
      : interpolateMorphCssColor(baseSrc?.stroke, baseDst?.stroke, safeT);

    const fill =
      item.kind === 'fade_out'
        ? interpolateMorphCssColor(baseSrc?.fill, 'none', safeT)
        : item.kind === 'fade_in'
        ? interpolateMorphCssColor('none', baseDst?.fill, safeT)
        : interpolateMorphCssColor(baseSrc?.fill, baseDst?.fill, safeT);

    const wA = baseSrc?.strokeWidth ?? 0;
    const wB = baseDst?.strokeWidth ?? 0;
    const strokeWidth = bothNoStroke ? 0 : Math.max(0, Math.round((wA + (wB - wA) * safeT) * 100) / 100);

    const cornerWeights = new Array<number>(pts.length);
    for (let i = 0; i < pts.length; i++) {
      const wa = item.srcCornerWeights[i] ?? 0;
      const wb = item.dstCornerWeights[i] ?? 0;
      cornerWeights[i] = wa + (wb - wa) * safeT;
    }

    const d =
      item.preferPolyline && pts.length === 2
        ? generateLinePath(pts[0], pts[1])
        : item.preferPolyline
        ? pointsToPolylinePath(pts, item.isClosed)
        : pointsToHybridMorphPath(pts, cornerWeights, item.isClosed);

    const refPath = baseSrc || baseDst!;
    out.push({
      id: `${refPath.id}-morph-${pIdx}`,
      d,
      points: pts,
      type: item.preserveFillType ? 'fill_bucket' : item.preferPolyline ? 'polyline' : 'freehand',
      stroke,
      strokeWidth,
      fill,
      layerId: refPath.layerId,
    });
  }

  return out;
}
