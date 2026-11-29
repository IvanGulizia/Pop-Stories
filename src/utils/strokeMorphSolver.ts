import { VectorPath, VectorPoint } from '../types';
import {
  generateEllipseCubicPath,
  generateLinePath,
  generateRoundedRectQuadraticPath,
  pointsToPolylinePath,
  pointsToSmoothPath,
  transformSvgPathD,
} from './vectorDrawing';

export const DEFAULT_MORPH_SAMPLE_COUNT = 48;

interface NormalizedSubpath {
  points: VectorPoint[];
  isClosed: boolean;
  centroid: VectorPoint;
  length: number;
}

interface PreparedMorphPair {
  kind: 'pair' | 'fade_out' | 'fade_in';
  srcPath?: VectorPath;
  dstPath?: VectorPath;
  srcPts: VectorPoint[];
  dstPts: VectorPoint[];
  isClosed: boolean;
  preferPolyline: boolean;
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

/**
 * Convertit n'importe quel VectorPath (d SVG absolu/relatif, rect, circle, polyline, freehand)
 * en une liste dense de points 2D dans l'ordre du tracé.
 */
export function flattenVectorPathPoints(path: VectorPath): {
  points: VectorPoint[];
  isClosed: boolean;
} {
  let rawD = path.d || '';
  if (path.rect) {
    rawD = generateRoundedRectQuadraticPath(path.rect);
  } else if (path.circle) {
    rawD = generateEllipseCubicPath(path.circle.cx, path.circle.cy, path.circle.r, path.circle.r);
  }

  // Normaliser en commandes absolues M, L, Q, C, Z
  const normalizedD = rawD ? transformSvgPathD(rawD, (pt) => pt) : '';
  if (normalizedD) {
    const tokens = normalizedD.match(/[MLQCZ]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g);
    if (tokens && tokens.length > 0) {
      const pts: VectorPoint[] = [];
      let idx = 0;
      let cur: VectorPoint = { x: 0, y: 0 };
      let start: VectorPoint = { x: 0, y: 0 };
      let isClosed = false;
      const nextNum = () => parseFloat(tokens[idx++]);

      while (idx < tokens.length) {
        const cmd = tokens[idx++];
        if (cmd === 'M') {
          cur = { x: nextNum(), y: nextNum() };
          start = cur;
          pts.push(cur);
        } else if (cmd === 'L') {
          const next = { x: nextNum(), y: nextNum() };
          pts.push(next);
          cur = next;
        } else if (cmd === 'Q') {
          const c = { x: nextNum(), y: nextNum() };
          const end = { x: nextNum(), y: nextNum() };
          const steps = 6;
          for (let s = 1; s <= steps; s++) {
            pts.push(evalQuad(cur, c, end, s / steps));
          }
          cur = end;
        } else if (cmd === 'C') {
          const c1 = { x: nextNum(), y: nextNum() };
          const c2 = { x: nextNum(), y: nextNum() };
          const end = { x: nextNum(), y: nextNum() };
          const steps = 8;
          for (let s = 1; s <= steps; s++) {
            pts.push(evalCubic(cur, c1, c2, end, s / steps));
          }
          cur = end;
        } else if (cmd === 'Z') {
          isClosed = true;
          if (pts.length > 0 && Math.hypot(cur.x - start.x, cur.y - start.y) > 0.25) {
            pts.push({ ...start });
          }
          cur = start;
        }
      }

      if (pts.length > 0) {
        return {
          points: pts,
          isClosed: isClosed || Boolean(path.rect || path.circle || path.type === 'fill_bucket'),
        };
      }
    }
  }

  const fallbackPts = path.points ? path.points.map((pt) => ({ ...pt })) : [{ x: 100, y: 100 }];
  return {
    points: fallbackPts,
    isClosed: Boolean(path.rect || path.circle || path.type === 'fill_bucket' || path.d.trim().endsWith('Z')),
  };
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

function computeSubpathMeta(path: VectorPath, sampleCount: number): NormalizedSubpath {
  const flat = flattenVectorPathPoints(path);
  const resampled = resamplePointsByArcLength(flat.points, sampleCount, flat.isClosed);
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
  return {
    points: resampled,
    isClosed: flat.isClosed,
    centroid: {
      x: sx / resampled.length,
      y: sy / resampled.length,
    },
    length: len,
  };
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
    return costRev < costDirect ? [...dstPts].reverse() : dstPts;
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

  const base = bestReversed ? reversedDst : dstPts;
  if (bestShift === 0) return base;
  return [...base.slice(bestShift), ...base.slice(0, bestShift)];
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
        const orderPenalty = Math.abs(idxA - idxB) * 25;
        candidates.push({ idxA, idxB, cost: distSq + closedPenalty + orderPenalty });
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
    const alignedDst = alignTargetPointsForMorph(
      itemA.meta.points,
      itemB.meta.points,
      itemA.meta.isClosed || itemB.meta.isClosed
    );
    const preferPolyline =
      (itemA.path.type === 'polyline' || itemA.path.type === 'straight') &&
      (itemB.path.type === 'polyline' || itemB.path.type === 'straight');

    result.push({
      kind: 'pair',
      srcPath: itemA.path,
      dstPath: itemB.path,
      srcPts: itemA.meta.points,
      dstPts: alignedDst,
      isClosed,
      preferPolyline,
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
      isClosed: itemA.meta.isClosed,
      preferPolyline: itemA.path.type === 'polyline' || itemA.path.type === 'straight',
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
      isClosed: itemB.meta.isClosed,
      preferPolyline: itemB.path.type === 'polyline' || itemB.path.type === 'straight',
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

/**
 * Interpole en douceur une liste de tracés `pathsA` vers `pathsB` à `t ∈ [0, 1]`.
 * Utilise le cache de rééchantillonnage curviligne et garantit l'alignement anti-torsion.
 */
export function interpolateMorphPaths(
  pathsA: VectorPath[],
  pathsB: VectorPath[],
  t: number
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

    const pts: VectorPoint[] = new Array(item.srcPts.length);
    for (let i = 0; i < item.srcPts.length; i++) {
      const a = item.srcPts[i];
      const b = item.dstPts[i];
      pts[i] = {
        x: Math.round((a.x + (b.x - a.x) * safeT) * 100) / 100,
        y: Math.round((a.y + (b.y - a.y) * safeT) * 100) / 100,
      };
    }

    const baseSrc = item.srcPath;
    const baseDst = item.dstPath;
    const stroke =
      item.kind === 'fade_out'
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
    const strokeWidth = Math.max(0, Math.round((wA + (wB - wA) * safeT) * 100) / 100);

    const d =
      item.preferPolyline && pts.length === 2
        ? generateLinePath(pts[0], pts[1])
        : item.preferPolyline
        ? pointsToPolylinePath(pts, item.isClosed)
        : pointsToSmoothPath(pts, item.isClosed);

    const refPath = baseSrc || baseDst!;
    out.push({
      id: `${refPath.id}-morph-${pIdx}`,
      d,
      points: pts,
      type: item.preferPolyline ? 'polyline' : 'freehand',
      stroke,
      strokeWidth,
      fill,
      layerId: refPath.layerId,
    });
  }

  return out;
}
