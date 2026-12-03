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
export type MorphInterpolationMode = 'linear' | 'curve_length';

interface NormalizedSubpath {
  points: VectorPoint[];
  cornerWeights: number[];
  rawPoints: VectorPoint[];
  rawCorners: number[];
  isClosed: boolean;
  isFillOnly: boolean;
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

function detectLocalizedFreehandCorners(
  pts: VectorPoint[],
  existingCorners: boolean[],
  isClosed: boolean
): void {
  const n = pts.length;
  if (n < 5) return;

  const turnAngles = new Array<number>(n).fill(0);
  const findNeighbor = (startIdx: number, dir: -1 | 1): VectorPoint | null => {
    let dist = 0;
    let prev = pts[startIdx];
    const maxSteps = Math.min(n - 1, 10);
    for (let step = 1; step <= maxSteps; step++) {
      let idx = startIdx + dir * step;
      if (isClosed) {
        idx = ((idx % n) + n) % n;
      } else if (idx < 0 || idx >= n) {
        return null;
      }
      const cur = pts[idx];
      dist += Math.hypot(cur.x - prev.x, cur.y - prev.y);
      prev = cur;
      if (dist >= 3.2) return cur;
    }
    return null;
  };

  for (let i = isClosed ? 0 : 1; i < (isClosed ? n : n - 1); i++) {
    const pBack = findNeighbor(i, -1);
    const pFwd = findNeighbor(i, 1);
    if (!pBack || !pFwd) continue;
    const v1 = { x: pts[i].x - pBack.x, y: pts[i].y - pBack.y };
    const v2 = { x: pFwd.x - pts[i].x, y: pFwd.y - pts[i].y };
    const l1 = Math.hypot(v1.x, v1.y);
    const l2 = Math.hypot(v2.x, v2.y);
    if (l1 <= 1e-4 || l2 <= 1e-4 || l1 + l2 > 28) continue;
    const cos = Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / (l1 * l2)));
    turnAngles[i] = Math.acos(cos);
  }

  // Isoler uniquement les pics locaux bien plus marqués que les voisins (jamais les cercles uniformes)
  const minPeakRad = (48 * Math.PI) / 180;
  for (let i = isClosed ? 0 : 1; i < (isClosed ? n : n - 1); i++) {
    const a = turnAngles[i];
    if (a < minPeakRad) continue;
    const prevIdx = isClosed ? (i - 3 + n) % n : Math.max(0, i - 3);
    const nextIdx = isClosed ? (i + 3) % n : Math.min(n - 1, i + 3);
    const baseline = (turnAngles[prevIdx] + turnAngles[nextIdx]) * 0.5;
    if (a < baseline * 2.1 && baseline > 0.32) continue;

    let isLocalMax = true;
    for (let off = -2; off <= 2; off++) {
      if (off === 0) continue;
      const nb = isClosed ? (i + off + n) % n : i + off;
      if (nb >= 0 && nb < n && turnAngles[nb] > a + 1e-4) {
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
          const steps = 6;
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
          const steps = 8;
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
        } else if (!path.circle && !path.rect && path.type === 'freehand') {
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
      return Math.hypot(cp.x - pt.x, cp.y - pt.y) < 1.2;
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

  // Longueurs d'arc cumulées sur les points bruts pour épingler chaque coin au sommet échantillonné le plus proche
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

function computeSubpathMeta(path: VectorPath, sampleCount: number): NormalizedSubpath {
  const flat = flattenVectorPathWithCorners(path);
  const { points: resampled, cornerWeights, dedupCorners } = resamplePointsPreservingCorners(
    flat.points,
    flat.cornerIndices,
    sampleCount,
    flat.isClosed
  );
  let sx = 0;
  let sy = 0;
  let len = 0;
  for (let i = 0; i < resampled.length; i++) {
    sx += resampled[i].x;
    sy += resampled[i].y;
    if (i > 0) {
      len += Math.hypot(resampled[i].x - resampled[i - 1].x, resampled[i].y - resampled[i - 1].y);
    }
  }
  const hasNoStroke =
    !path.stroke || path.stroke === 'none' || path.stroke === 'transparent' || (path.strokeWidth ?? 0) <= 0;
  const hasFill = Boolean(path.fill && path.fill !== 'none' && path.fill !== 'transparent');
  const isFillOnly = path.type === 'fill_bucket' || (hasNoStroke && hasFill);
  return {
    points: resampled,
    cornerWeights,
    rawPoints: flat.points,
    rawCorners: dedupCorners,
    isClosed: flat.isClosed,
    isFillOnly,
    centroid: {
      x: sx / resampled.length,
      y: sy / resampled.length,
    },
    length: len,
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

function measurePolylineLength(pts: VectorPoint[]): number {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return acc;
}

function distributeSegmentCounts(
  segsA: VectorPoint[][],
  segsB: VectorPoint[][],
  totalSamples: number,
  isClosed: boolean
): number[] {
  const k = segsA.length;
  const totalLenA = Math.max(1e-4, segsA.reduce((s, seg) => s + measurePolylineLength(seg), 0));
  const totalLenB = Math.max(1e-4, segsB.reduce((s, seg) => s + measurePolylineLength(seg), 0));
  const weights = segsA.map((seg, i) => {
    const fA = measurePolylineLength(seg) / totalLenA;
    const fB = measurePolylineLength(segsB[i]) / totalLenB;
    return Math.max(0.02, (fA + fB) * 0.5);
  });
  const weightSum = weights.reduce((a, b) => a + b, 0);

  // Chaque segment j contribue `stepCount[j]` intervalles (point de fin partagé avec le suivant)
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

function tryBuildCornerMatchedResampling(
  metaA: NormalizedSubpath,
  metaB: NormalizedSubpath,
  bestReversed: boolean,
  sampleCount: number
): {
  srcPts: VectorPoint[];
  dstPts: VectorPoint[];
  srcWeights: number[];
  dstWeights: number[];
} | null {
  if (metaA.isClosed !== metaB.isClosed) return null;
  const cornersA = metaA.rawCorners;
  if (cornersA.length === 0 || cornersA.length !== metaB.rawCorners.length) return null;

  const isClosed = metaA.isClosed;

  if (!isClosed) {
    const rawPtsB = bestReversed ? [...metaB.rawPoints].reverse() : metaB.rawPoints;
    const rawCornersB = bestReversed
      ? metaB.rawCorners.map((idx) => metaB.rawPoints.length - 1 - idx).reverse()
      : metaB.rawCorners;

    const boundsA = [0, ...cornersA, metaA.rawPoints.length - 1];
    const boundsB = [0, ...rawCornersB, rawPtsB.length - 1];
    const segsA: VectorPoint[][] = [];
    const segsB: VectorPoint[][] = [];
    for (let i = 0; i < boundsA.length - 1; i++) {
      const aSeg = metaA.rawPoints.slice(boundsA[i], boundsA[i + 1] + 1);
      const bSeg = rawPtsB.slice(boundsB[i], boundsB[i + 1] + 1);
      if (aSeg.length < 2 || bSeg.length < 2) return null;
      segsA.push(aSeg);
      segsB.push(bSeg);
    }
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
        const isInteriorCorner = i > 0 && j === 0;
        srcWeights.push(isInteriorCorner ? 1 : 0);
        dstWeights.push(isInteriorCorner ? 1 : 0);
      }
    }
    return srcPts.length === sampleCount ? { srcPts, dstPts, srcWeights, dstWeights } : null;
  }

  // Contour fermé avec au moins 2 coins correspondants (carrés, rectangles, polygones...)
  if (cornersA.length < 2) return null;
  const trimA =
    metaA.rawPoints.length > 3 &&
    Math.hypot(
      metaA.rawPoints[metaA.rawPoints.length - 1].x - metaA.rawPoints[0].x,
      metaA.rawPoints[metaA.rawPoints.length - 1].y - metaA.rawPoints[0].y
    ) <= 0.5
      ? metaA.rawPoints.slice(0, -1)
      : metaA.rawPoints;

  let trimB =
    metaB.rawPoints.length > 3 &&
    Math.hypot(
      metaB.rawPoints[metaB.rawPoints.length - 1].x - metaB.rawPoints[0].x,
      metaB.rawPoints[metaB.rawPoints.length - 1].y - metaB.rawPoints[0].y
    ) <= 0.5
      ? metaB.rawPoints.slice(0, -1)
      : metaB.rawPoints;

  let cornersB = metaB.rawCorners.filter((c) => c < trimB.length);
  if (bestReversed) {
    trimB = [...trimB].reverse();
    cornersB = cornersB.map((idx) => trimB.length - 1 - idx).sort((a, b) => a - b);
  }
  if (cornersB.length !== cornersA.length) return null;

  const k = cornersA.length;
  let bestCornerShift = 0;
  let bestCornerCost = Infinity;
  for (let shift = 0; shift < k; shift++) {
    let cost = 0;
    for (let i = 0; i < k; i++) {
      const pA = trimA[cornersA[i]];
      const pB = trimB[cornersB[(i + shift) % k]];
      cost += (pA.x - pB.x) * (pA.x - pB.x) + (pA.y - pB.y) * (pA.y - pB.y);
    }
    if (cost < bestCornerCost) {
      bestCornerCost = cost;
      bestCornerShift = shift;
    }
  }
  const alignedCornersB = [...cornersB.slice(bestCornerShift), ...cornersB.slice(0, bestCornerShift)];

  const extractCyclicSegment = (pts: VectorPoint[], startIdx: number, endIdx: number): VectorPoint[] => {
    const out: VectorPoint[] = [pts[startIdx]];
    let idx = startIdx;
    let guard = 0;
    while (idx !== endIdx && guard <= pts.length) {
      idx = (idx + 1) % pts.length;
      out.push(pts[idx]);
      guard++;
    }
    return out;
  };

  const segsA: VectorPoint[][] = [];
  const segsB: VectorPoint[][] = [];
  for (let i = 0; i < k; i++) {
    const aSeg = extractCyclicSegment(trimA, cornersA[i], cornersA[(i + 1) % k]);
    const bSeg = extractCyclicSegment(trimB, alignedCornersB[i], alignedCornersB[(i + 1) % k]);
    if (aSeg.length < 2 || bSeg.length < 2) return null;
    segsA.push(aSeg);
    segsB.push(bSeg);
  }

  const steps = distributeSegmentCounts(segsA, segsB, sampleCount, true);
  if (steps.length !== k) return null;

  const srcPts: VectorPoint[] = [];
  const dstPts: VectorPoint[] = [];
  const srcWeights: number[] = [];
  const dstWeights: number[] = [];

  for (let i = 0; i < k; i++) {
    const subA = resamplePointsByArcLength(segsA[i], steps[i] + 1, false);
    const subB = resamplePointsByArcLength(segsB[i], steps[i] + 1, false);
    for (let j = 0; j < subA.length - 1; j++) {
      srcPts.push(subA[j]);
      dstPts.push(subB[j]);
      srcWeights.push(j === 0 ? 1 : 0);
      dstWeights.push(j === 0 ? 1 : 0);
    }
  }

  return srcPts.length === sampleCount ? { srcPts, dstPts, srcWeights, dstWeights } : null;
}

function buildPreparedMorphPairs(
  pathsA: VectorPath[],
  pathsB: VectorPath[],
  sampleCount = DEFAULT_MORPH_SAMPLE_COUNT
): PreparedMorphPair[] {
  const metaA = pathsA.map((p) => ({ path: p, meta: computeSubpathMeta(p, sampleCount) }));
  const metaB = pathsB.map((p) => ({ path: p, meta: computeSubpathMeta(p, sampleCount) }));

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
    const { bestShift, bestReversed } = findBestAlignmentTransform(
      itemA.meta.points,
      itemB.meta.points,
      alignAnyClosed
    );

    const cornerMatched = tryBuildCornerMatchedResampling(
      itemA.meta,
      itemB.meta,
      bestReversed,
      sampleCount
    );

    const srcPts = cornerMatched ? cornerMatched.srcPts : itemA.meta.points;
    const dstPts = cornerMatched
      ? cornerMatched.dstPts
      : applyAlignmentToArray(itemB.meta.points, bestShift, bestReversed);
    const srcCornerWeights = cornerMatched ? cornerMatched.srcWeights : itemA.meta.cornerWeights;
    const dstCornerWeights = cornerMatched
      ? cornerMatched.dstWeights
      : applyAlignmentToArray(itemB.meta.cornerWeights, bestShift, bestReversed);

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
  const built = buildPreparedMorphPairs(pathsA, pathsB, DEFAULT_MORPH_SAMPLE_COUNT);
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
