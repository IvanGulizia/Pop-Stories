import { VectorPath, VectorPoint, VectorRect } from '../types';

/**
 * Génère un chemin SVG standard pour un rectangle (éventuellement aux coins arrondis).
 */
export function generateRoundedRectPath(rect: VectorRect): string {
  const { x, y, width, height } = rect;
  const maxR = Math.min(Math.abs(width), Math.abs(height)) / 2;
  const r = Math.min(maxR, Math.max(0, rect.cornerRadius || 0));

  const rx = width < 0 ? x + width : x;
  const ry = height < 0 ? y + height : y;
  const rw = Math.abs(width);
  const rh = Math.abs(height);

  if (r <= 0) {
    return `M ${rx} ${ry} h ${rw} v ${rh} h ${-rw} Z`;
  }

  return (
    `M ${rx + r} ${ry} ` +
    `h ${rw - 2 * r} ` +
    `a ${r} ${r} 0 0 1 ${r} ${r} ` +
    `v ${rh - 2 * r} ` +
    `a ${r} ${r} 0 0 1 ${-r} ${r} ` +
    `h ${-(rw - 2 * r)} ` +
    `a ${r} ${r} 0 0 1 ${-r} ${-r} ` +
    `v ${-(rh - 2 * r)} ` +
    `a ${r} ${r} 0 0 1 ${r} ${-r} Z`
  );
}

/**
 * Génère un chemin SVG fermé pour un cercle.
 */
export function generateCirclePath(cx: number, cy: number, r: number): string {
  const safeR = Math.max(1, r);
  return `M ${cx - safeR} ${cy} a ${safeR} ${safeR} 0 1 0 ${safeR * 2} 0 a ${safeR} ${safeR} 0 1 0 ${-safeR * 2} 0 Z`;
}

/**
 * Génère des points périmétriques pour un cercle (utile pour les colliders et hit-testing).
 */
export function generateCirclePerimeterPoints(
  cx: number,
  cy: number,
  r: number,
  segments = 24
): VectorPoint[] {
  const safeR = Math.max(1, r);
  return Array.from({ length: segments }, (_, idx) => {
    const a = (idx / segments) * Math.PI * 2;
    return {
      x: Math.round((cx + Math.cos(a) * safeR) * 10) / 10,
      y: Math.round((cy + Math.sin(a) * safeR) * 10) / 10,
    };
  });
}

/**
 * Génère un chemin SVG pour un segment droit.
 */
export function generateLinePath(a: VectorPoint, b: VectorPoint): string {
  return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
}

const WEBKIT_PATH_CACHE = new Map<string, string>();
const WEBKIT_PATH_CACHE_MAX = 4000;

type SanitizedSegment =
  | { kind: 'M'; x: number; y: number }
  | { kind: 'L'; x: number; y: number }
  | { kind: 'Q'; cx: number; cy: number; x: number; y: number }
  | { kind: 'C'; c1x: number; c1y: number; c2x: number; c2y: number; x: number; y: number }
  | { kind: 'A'; raw: string }
  | { kind: 'Z' };

/**
 * Nettoie une chaîne SVG `d` pour éliminer les segments quadratiques (`Q`/`T`)
 * colinéaires ou à tangente nulle qui déclenchent le bug de découpe/trous
 * du rasterizer CoreGraphics / WebKit sur iPadOS (Safari et Chrome iOS).
 * - Remplace les `Q` plats/colinéaires par des segments `L` géométriquement équivalents
 *   (en conservant l'extremum en cas de rebroussement à 180°).
 * - Fusionne les segments `L` colinéaires consécutifs allant dans le même sens.
 * - Préserve intactes les vraies courbes `Q`, `C`, `A` ainsi que les points isolés (`M x y L x y`).
 */
export function sanitizeSvgPathForWebKit(d: string): string {
  if (!d || !/[qQtT]/.test(d)) return d;

  const cached = WEBKIT_PATH_CACHE.get(d);
  if (cached !== undefined) return cached;

  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g);
  if (!tokens || tokens.length === 0) return d;

  const segs: SanitizedSegment[] = [];
  let idx = 0;
  let cmd = '';
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;
  let prevCtrlX = 0;
  let prevCtrlY = 0;
  let prevCmd = '';

  const isNum = (tok?: string) => Boolean(tok && /^[-.\d]/.test(tok));
  const nextNum = () => {
    const v = parseFloat(tokens[idx++]);
    return Number.isFinite(v) ? v : 0;
  };
  const fmt = (n: number) => `${Math.round(n * 1000) / 1000}`;

  const getSegmentEndpoint = (seg: SanitizedSegment): { x: number; y: number } | null => {
    if (seg.kind === 'Z' || seg.kind === 'A') return null;
    return { x: seg.x, y: seg.y };
  };

  const pushLine = (lx: number, ly: number) => {
    const last = segs[segs.length - 1];
    if (last && last.kind === 'L') {
      if (Math.hypot(lx - last.x, ly - last.y) <= 1e-4) {
        return;
      }
      const prevSeg = segs.length >= 2 ? segs[segs.length - 2] : undefined;
      const anchor = prevSeg ? getSegmentEndpoint(prevSeg) : null;
      if (anchor) {
        const abx = last.x - anchor.x;
        const aby = last.y - anchor.y;
        const bcx = lx - last.x;
        const bcy = ly - last.y;
        const lenAB = Math.hypot(abx, aby);
        const lenBC = Math.hypot(bcx, bcy);
        if (lenAB > 1e-4 && lenBC > 1e-4) {
          const dot = abx * bcx + aby * bcy;
          const cross = Math.abs(abx * bcy - aby * bcx);
          const perpErr = cross / Math.max(lenAB, lenBC);
          if (dot > 0 && perpErr <= 0.01) {
            last.x = lx;
            last.y = ly;
            return;
          }
        }
      }
    }
    segs.push({ kind: 'L', x: lx, y: ly });
  };

  const pushQuad = (qx: number, qy: number, ex: number, ey: number) => {
    const dx = ex - curX;
    const dy = ey - curY;
    const chordLen = Math.hypot(dx, dy);
    const d1x = qx - curX;
    const d1y = qy - curY;
    const d1Len = Math.hypot(d1x, d1y);
    const d2Len = Math.hypot(ex - qx, ey - qy);

    // Tangente nulle au départ ou à l'arrivée : équivalent géométrique exact à un segment L
    if (d1Len <= 1e-4 || d2Len <= 1e-4) {
      pushLine(ex, ey);
      return;
    }

    // Rebroussement avec extrémités quasi-confondues
    if (chordLen <= 1e-4) {
      if (d1Len > 0.02) {
        pushLine((curX + qx) * 0.5, (curY + qy) * 0.5);
      }
      pushLine(ex, ey);
      return;
    }

    const cross = Math.abs(d1x * dy - d1y * dx);
    const perpDist = cross / chordLen;

    // Segment quadratique colinéaire (origine des fentes verticales/horizontales sur WebKit/CoreGraphics)
    if (perpDist <= 0.02) {
      const proj = (d1x * dx + d1y * dy) / chordLen;
      if (proj >= -1e-4 && proj <= chordLen + 1e-4) {
        pushLine(ex, ey);
        return;
      }
      // Rebroussement colinéaire à 180° : préserver l'extremum exact de la courbe quadratique
      const denom = chordLen - 2 * proj;
      const tStar = Math.abs(denom) > 1e-6 ? -proj / denom : -1;
      if (tStar > 0.01 && tStar < 0.99) {
        const omt = 1 - tStar;
        const mx = omt * omt * curX + 2 * omt * tStar * qx + tStar * tStar * ex;
        const my = omt * omt * curY + 2 * omt * tStar * qy + tStar * tStar * ey;
        pushLine(mx, my);
      }
      pushLine(ex, ey);
      return;
    }

    segs.push({ kind: 'Q', cx: qx, cy: qy, x: ex, y: ey });
  };

  while (idx < tokens.length) {
    if (!isNum(tokens[idx])) {
      cmd = tokens[idx++];
      if (cmd === 'Z' || cmd === 'z') {
        segs.push({ kind: 'Z' });
        curX = startX;
        curY = startY;
        prevCmd = cmd;
        continue;
      }
    } else if (cmd === 'M') {
      cmd = 'L';
    } else if (cmd === 'm') {
      cmd = 'l';
    }

    const isRel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === 'M') {
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      curX = x;
      curY = y;
      startX = x;
      startY = y;
      segs.push({ kind: 'M', x, y });
      prevCmd = cmd;
    } else if (upper === 'L') {
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      pushLine(x, y);
      curX = x;
      curY = y;
      prevCmd = cmd;
    } else if (upper === 'H') {
      const x = nextNum() + (isRel ? curX : 0);
      pushLine(x, curY);
      curX = x;
      prevCmd = cmd;
    } else if (upper === 'V') {
      const y = nextNum() + (isRel ? curY : 0);
      pushLine(curX, y);
      curY = y;
      prevCmd = cmd;
    } else if (upper === 'Q') {
      const cx = nextNum() + (isRel ? curX : 0);
      const cy = nextNum() + (isRel ? curY : 0);
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      pushQuad(cx, cy, x, y);
      prevCtrlX = cx;
      prevCtrlY = cy;
      curX = x;
      curY = y;
      prevCmd = cmd;
    } else if (upper === 'T') {
      const prevUpper = prevCmd.toUpperCase();
      const cx = prevUpper === 'Q' || prevUpper === 'T' ? 2 * curX - prevCtrlX : curX;
      const cy = prevUpper === 'Q' || prevUpper === 'T' ? 2 * curY - prevCtrlY : curY;
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      pushQuad(cx, cy, x, y);
      prevCtrlX = cx;
      prevCtrlY = cy;
      curX = x;
      curY = y;
      prevCmd = cmd;
    } else if (upper === 'C') {
      const c1x = nextNum() + (isRel ? curX : 0);
      const c1y = nextNum() + (isRel ? curY : 0);
      const c2x = nextNum() + (isRel ? curX : 0);
      const c2y = nextNum() + (isRel ? curY : 0);
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      prevCtrlX = c2x;
      prevCtrlY = c2y;
      curX = x;
      curY = y;
      segs.push({ kind: 'C', c1x, c1y, c2x, c2y, x, y });
      prevCmd = cmd;
    } else if (upper === 'S') {
      const prevUpper = prevCmd.toUpperCase();
      const c1x = prevUpper === 'C' || prevUpper === 'S' ? 2 * curX - prevCtrlX : curX;
      const c1y = prevUpper === 'C' || prevUpper === 'S' ? 2 * curY - prevCtrlY : curY;
      const c2x = nextNum() + (isRel ? curX : 0);
      const c2y = nextNum() + (isRel ? curY : 0);
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      prevCtrlX = c2x;
      prevCtrlY = c2y;
      curX = x;
      curY = y;
      segs.push({ kind: 'C', c1x, c1y, c2x, c2y, x, y });
      prevCmd = cmd;
    } else if (upper === 'A') {
      const rx = nextNum();
      const ry = nextNum();
      const angle = nextNum();
      const largeArc = nextNum();
      const sweep = nextNum();
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      curX = x;
      curY = y;
      segs.push({
        kind: 'A',
        raw: `A ${fmt(rx)} ${fmt(ry)} ${fmt(angle)} ${Math.round(largeArc)} ${Math.round(sweep)} ${fmt(x)} ${fmt(y)}`,
      });
      prevCmd = cmd;
    } else {
      return d;
    }
  }

  const out = segs
    .map((seg) => {
      switch (seg.kind) {
        case 'M':
          return `M ${fmt(seg.x)} ${fmt(seg.y)}`;
        case 'L':
          return `L ${fmt(seg.x)} ${fmt(seg.y)}`;
        case 'Q':
          return `Q ${fmt(seg.cx)} ${fmt(seg.cy)}, ${fmt(seg.x)} ${fmt(seg.y)}`;
        case 'C':
          return `C ${fmt(seg.c1x)} ${fmt(seg.c1y)} ${fmt(seg.c2x)} ${fmt(seg.c2y)} ${fmt(seg.x)} ${fmt(seg.y)}`;
        case 'A':
          return seg.raw;
        case 'Z':
          return 'Z';
      }
    })
    .join(' ');

  if (WEBKIT_PATH_CACHE.size >= WEBKIT_PATH_CACHE_MAX) {
    const firstKey = WEBKIT_PATH_CACHE.keys().next().value;
    if (firstKey !== undefined) {
      WEBKIT_PATH_CACHE.delete(firstKey);
    }
  }
  WEBKIT_PATH_CACHE.set(d, out);
  return out;
}

/**
 * Convertit un tableau de points en courbe lissée quadratique.
 */
export function pointsToSmoothPath(points: VectorPoint[], isClosed = false): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    return `M ${points[0].x} ${points[0].y} L ${points[0].x + 0.1} ${points[0].y + 0.1}`;
  }
  if (isClosed && points.length >= 3) {
    const lastPt = points[points.length - 1];
    const firstPt = points[0];
    const loopPts =
      Math.hypot(lastPt.x - firstPt.x, lastPt.y - firstPt.y) <= 0.5 && points.length > 3
        ? points.slice(0, -1)
        : points;
    const n = loopPts.length;
    const startMidX = (loopPts[n - 1].x + loopPts[0].x) / 2;
    const startMidY = (loopPts[n - 1].y + loopPts[0].y) / 2;
    let path = `M ${startMidX} ${startMidY}`;
    for (let i = 0; i < n; i++) {
      const curr = loopPts[i];
      const next = loopPts[(i + 1) % n];
      const midX = (curr.x + next.x) / 2;
      const midY = (curr.y + next.y) / 2;
      path += ` Q ${curr.x} ${curr.y}, ${midX} ${midY}`;
    }
    path += ' Z';
    return sanitizeSvgPathForWebKit(path);
  }
  let path = `M ${points[0].x} ${points[0].y}`;
  const firstMidX = (points[1].x + points[0].x) / 2;
  const firstMidY = (points[1].y + points[0].y) / 2;
  path += ` L ${firstMidX} ${firstMidY}`;
  for (let i = 2; i < points.length; i++) {
    const xc = (points[i].x + points[i - 1].x) / 2;
    const yc = (points[i].y + points[i - 1].y) / 2;
    path += ` Q ${points[i - 1].x} ${points[i - 1].y}, ${xc} ${yc}`;
  }
  path += ` L ${points[points.length - 1].x} ${points[points.length - 1].y}`;
  if (isClosed) {
    path += ' Z';
  }
  return sanitizeSvgPathForWebKit(path);
}

/**
 * Convertit un tableau de points en segments droits (polyligne).
 */
export function pointsToPolylinePath(points: VectorPoint[], isClosed = false): string {
  if (points.length === 0) return '';
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    path += ` L ${points[i].x} ${points[i].y}`;
  }
  if (isClosed) {
    path += ' Z';
  }
  return path;
}

/**
 * Construit un chemin SVG hybride capable de préserver des sommets anguleux nets (`L`)
 * tout en lissant les tronçons courbes (`Q`), avec transition continue selon `cornerWeights[i] ∈ [0, 1]`.
 */
export function pointsToHybridMorphPath(
  points: VectorPoint[],
  cornerWeights: number[],
  isClosed = false
): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    return `M ${points[0].x} ${points[0].y} L ${points[0].x + 0.1} ${points[0].y + 0.1}`;
  }
  if (!cornerWeights || cornerWeights.length !== points.length) {
    return pointsToSmoothPath(points, isClosed);
  }

  let hasAnyCorner = false;
  let allHardCorners = true;
  for (let i = 0; i < cornerWeights.length; i++) {
    const w = cornerWeights[i];
    if (w > 0.02) hasAnyCorner = true;
    if (w < 0.98) allHardCorners = false;
  }

  if (!hasAnyCorner) {
    return pointsToSmoothPath(points, isClosed);
  }
  if (allHardCorners) {
    return pointsToPolylinePath(points, isClosed);
  }

  const rnd = (n: number) => Math.round(n * 100) / 100;
  const lerpPt = (a: VectorPoint, b: VectorPoint, t: number): VectorPoint => ({
    x: rnd(a.x + (b.x - a.x) * t),
    y: rnd(a.y + (b.y - a.y) * t),
  });

  if (isClosed && points.length >= 3) {
    const lastPt = points[points.length - 1];
    const firstPt = points[0];
    const trimClosingDup =
      Math.hypot(lastPt.x - firstPt.x, lastPt.y - firstPt.y) <= 0.5 && points.length > 3;
    const loopPts = trimClosingDup ? points.slice(0, -1) : points;
    const loopWeights = trimClosingDup
      ? cornerWeights.slice(0, -1).map((w, idx) =>
          idx === 0 ? Math.max(w, cornerWeights[cornerWeights.length - 1]) : w
        )
      : cornerWeights;

    const n = loopPts.length;
    const mids: VectorPoint[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = loopPts[i];
      const b = loopPts[(i + 1) % n];
      mids[i] = { x: rnd((a.x + b.x) / 2), y: rnd((a.y + b.y) / 2) };
    }

    const entries: VectorPoint[] = new Array(n);
    const exits: VectorPoint[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const p = loopPts[i];
      const s = Math.max(0, Math.min(1, loopWeights[i] ?? 0));
      const prevMid = mids[(i - 1 + n) % n];
      const nextMid = mids[i];
      if (s >= 0.98) {
        entries[i] = { x: rnd(p.x), y: rnd(p.y) };
        exits[i] = { x: rnd(p.x), y: rnd(p.y) };
      } else if (s <= 0.02) {
        entries[i] = prevMid;
        exits[i] = nextMid;
      } else {
        entries[i] = lerpPt(prevMid, p, s);
        exits[i] = lerpPt(nextMid, p, s);
      }
    }

    let cur = entries[0];
    let path = `M ${cur.x} ${cur.y}`;
    for (let i = 0; i < n; i++) {
      const s = Math.max(0, Math.min(1, loopWeights[i] ?? 0));
      const en = entries[i];
      const ex = exits[i];
      if (Math.hypot(en.x - cur.x, en.y - cur.y) > 0.01) {
        path += ` L ${en.x} ${en.y}`;
        cur = en;
      }
      if (s < 0.98) {
        const ctrl = loopPts[i];
        path += ` Q ${rnd(ctrl.x)} ${rnd(ctrl.y)}, ${ex.x} ${ex.y}`;
        cur = ex;
      }
    }
    path += ' Z';
    return sanitizeSvgPathForWebKit(path);
  }

  let cur: VectorPoint = { x: rnd(points[0].x), y: rnd(points[0].y) };
  let path = `M ${cur.x} ${cur.y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const prevMid: VectorPoint = {
      x: rnd((points[i - 1].x + p.x) / 2),
      y: rnd((points[i - 1].y + p.y) / 2),
    };
    const nextMid: VectorPoint = {
      x: rnd((p.x + points[i + 1].x) / 2),
      y: rnd((p.y + points[i + 1].y) / 2),
    };
    const s = Math.max(0, Math.min(1, cornerWeights[i] ?? 0));
    if (s >= 0.98) {
      const pt = { x: rnd(p.x), y: rnd(p.y) };
      if (Math.hypot(pt.x - cur.x, pt.y - cur.y) > 0.01) {
        path += ` L ${pt.x} ${pt.y}`;
        cur = pt;
      }
    } else if (s <= 0.02) {
      if (Math.hypot(prevMid.x - cur.x, prevMid.y - cur.y) > 0.01) {
        path += ` L ${prevMid.x} ${prevMid.y}`;
        cur = prevMid;
      }
      path += ` Q ${rnd(p.x)} ${rnd(p.y)}, ${nextMid.x} ${nextMid.y}`;
      cur = nextMid;
    } else {
      const en = lerpPt(prevMid, p, s);
      const ex = lerpPt(nextMid, p, s);
      if (Math.hypot(en.x - cur.x, en.y - cur.y) > 0.01) {
        path += ` L ${en.x} ${en.y}`;
        cur = en;
      }
      path += ` Q ${rnd(p.x)} ${rnd(p.y)}, ${ex.x} ${ex.y}`;
      cur = ex;
    }
  }
  const last = { x: rnd(points[points.length - 1].x), y: rnd(points[points.length - 1].y) };
  if (Math.hypot(last.x - cur.x, last.y - cur.y) > 0.01) {
    path += ` L ${last.x} ${last.y}`;
  }
  if (isClosed) {
    path += ' Z';
  }
  return sanitizeSvgPathForWebKit(path);
}

/**
 * Test point-dans-polygone (Ray Casting).
 */
export function isPointInPolygon(point: VectorPoint, vs: VectorPoint[]): boolean {
  if (vs.length < 3) return false;
  const x = point.x;
  const y = point.y;
  let inside = false;
  for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
    const xi = vs[i].x;
    const yi = vs[i].y;
    const xj = vs[j].x;
    const yj = vs[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-6) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Distance minimale d'un point P à un segment [A, B].
 */
export function distToSegment(p: VectorPoint, a: VectorPoint, b: VectorPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Calcule la boîte englobante d'un tracé vectoriel.
 */
export function getPathBounds(
  p: VectorPath,
  fallbackSize = 200
): { x: number; y: number; width: number; height: number } {
  if (p.rect) {
    const rx = p.rect.width < 0 ? p.rect.x + p.rect.width : p.rect.x;
    const ry = p.rect.height < 0 ? p.rect.y + p.rect.height : p.rect.y;
    return {
      x: rx,
      y: ry,
      width: Math.max(4, Math.abs(p.rect.width)),
      height: Math.max(4, Math.abs(p.rect.height)),
    };
  }
  if (p.circle) {
    const { cx, cy, r } = p.circle;
    return {
      x: cx - r,
      y: cy - r,
      width: Math.max(4, r * 2),
      height: Math.max(4, r * 2),
    };
  }
  if (p.points && p.points.length > 0) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of p.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    return {
      x: minX,
      y: minY,
      width: Math.max(8, maxX - minX),
      height: Math.max(8, maxY - minY),
    };
  }
  // Fallback : extraction numérique basique depuis `d`
  const nums = p.d.match(/-?\d+(\.\d+)?/g)?.map(Number);
  if (nums && nums.length >= 2) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const x = nums[i];
      const y = nums[i + 1];
      if (!Number.isNaN(x) && !Number.isNaN(y)) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
    if (minX !== Infinity) {
      return {
        x: minX,
        y: minY,
        width: Math.max(8, maxX - minX),
        height: Math.max(8, maxY - minY),
      };
    }
  }
  return { x: 0, y: 0, width: fallbackSize, height: fallbackSize };
}

/**
 * Calcule la boîte englobante globale d'une sélection de tracés.
 */
export function getSelectionBoundingBox(
  paths: VectorPath[],
  selectedIds: string[]
): { x: number; y: number; width: number; height: number } | null {
  if (selectedIds.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (const p of paths) {
    if (!selectedIds.includes(p.id)) continue;
    const b = getPathBounds(p);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
    count++;
  }
  if (count === 0 || minX === Infinity) return null;
  return {
    x: minX,
    y: minY,
    width: Math.max(8, maxX - minX),
    height: Math.max(8, maxY - minY),
  };
}

/**
 * Hit-test précis d'un tracé vectoriel à une position donnée.
 */
export function isPointNearPath(p: VectorPath, pt: VectorPoint, radius: number): boolean {
  const strokePad = Math.max(radius, (p.strokeWidth || 4) / 2 + radius * 0.5);

  if (p.rect) {
    const b = getPathBounds(p);
    const hasFill = p.fill && p.fill !== 'none';
    if (hasFill) {
      return (
        pt.x >= b.x - strokePad &&
        pt.x <= b.x + b.width + strokePad &&
        pt.y >= b.y - strokePad &&
        pt.y <= b.y + b.height + strokePad
      );
    }
    const corners: VectorPoint[] = [
      { x: b.x, y: b.y },
      { x: b.x + b.width, y: b.y },
      { x: b.x + b.width, y: b.y + b.height },
      { x: b.x, y: b.y + b.height },
    ];
    for (let i = 0; i < 4; i++) {
      if (distToSegment(pt, corners[i], corners[(i + 1) % 4]) <= strokePad) return true;
    }
    return false;
  }

  if (p.circle) {
    const d = Math.hypot(pt.x - p.circle.cx, pt.y - p.circle.cy);
    const hasFill = p.fill && p.fill !== 'none';
    if (hasFill) return d <= p.circle.r + strokePad;
    return Math.abs(d - p.circle.r) <= strokePad;
  }

  if (p.points && p.points.length > 0) {
    if (p.fill && p.fill !== 'none' && p.points.length >= 3 && isPointInPolygon(pt, p.points)) {
      return true;
    }
    if (p.points.length === 1) {
      return Math.hypot(p.points[0].x - pt.x, p.points[0].y - pt.y) <= strokePad;
    }
    for (let i = 0; i < p.points.length - 1; i++) {
      if (distToSegment(pt, p.points[i], p.points[i + 1]) <= strokePad) return true;
    }
    if (p.d.trim().endsWith('Z') && p.points.length >= 3) {
      if (distToSegment(pt, p.points[p.points.length - 1], p.points[0]) <= strokePad) {
        return true;
      }
    }
    return false;
  }

  const b = getPathBounds(p);
  return (
    pt.x >= b.x - strokePad &&
    pt.x <= b.x + b.width + strokePad &&
    pt.y >= b.y - strokePad &&
    pt.y <= b.y + b.height + strokePad
  );
}

/**
 * Vérifie si un point se trouve spécifiquement sur la bordure / le contour d'un tracé
 * (sans inclure l'intérieur rempli), afin de permettre au pot de peinture de recolorer un contour.
 */
export function isPointOnPathStroke(
  p: VectorPath,
  pt: VectorPoint,
  extraTolerance = 3.5
): boolean {
  if (!p.stroke || p.stroke === 'none' || p.strokeWidth === 0) return false;
  const hitPad = Math.max(3, (p.strokeWidth || 4) / 2 + extraTolerance);

  if (p.rect) {
    const b = getPathBounds(p);
    const corners: VectorPoint[] = [
      { x: b.x, y: b.y },
      { x: b.x + b.width, y: b.y },
      { x: b.x + b.width, y: b.y + b.height },
      { x: b.x, y: b.y + b.height },
    ];
    for (let i = 0; i < 4; i++) {
      if (distToSegment(pt, corners[i], corners[(i + 1) % 4]) <= hitPad) return true;
    }
    return false;
  }

  if (p.circle) {
    const dist = Math.hypot(pt.x - p.circle.cx, pt.y - p.circle.cy);
    return Math.abs(dist - p.circle.r) <= hitPad;
  }

  if (p.points && p.points.length > 0) {
    if (p.points.length === 1) {
      return Math.hypot(p.points[0].x - pt.x, p.points[0].y - pt.y) <= hitPad;
    }
    for (let i = 0; i < p.points.length - 1; i++) {
      if (distToSegment(pt, p.points[i], p.points[i + 1]) <= hitPad) return true;
    }
    if (p.d.trim().endsWith('Z') && p.points.length >= 3) {
      if (distToSegment(pt, p.points[p.points.length - 1], p.points[0]) <= hitPad) {
        return true;
      }
    }
    return false;
  }

  const b = getPathBounds(p);
  const corners: VectorPoint[] = [
    { x: b.x, y: b.y },
    { x: b.x + b.width, y: b.y },
    { x: b.x + b.width, y: b.y + b.height },
    { x: b.x, y: b.y + b.height },
  ];
  for (let i = 0; i < 4; i++) {
    if (distToSegment(pt, corners[i], corners[(i + 1) % 4]) <= hitPad) return true;
  }
  return false;
}

/**
 * Retourne le tracé le plus haut dans l'ordre de rendu dont le contour est touché par `pt`.
 */
export function findPathStrokeAtPoint(
  pt: VectorPoint,
  paths: VectorPath[],
  extraTolerance = 3.5
): VectorPath | null {
  for (let i = paths.length - 1; i >= 0; i--) {
    if (isPointOnPathStroke(paths[i], pt, extraTolerance)) {
      return paths[i];
    }
  }
  return null;
}

/**
 * Translate un tracé vectoriel de (dx, dy).
 */
export function translatePath(p: VectorPath, dx: number, dy: number): VectorPath {
  if (p.rect) {
    const newRect = { ...p.rect, x: p.rect.x + dx, y: p.rect.y + dy };
    return {
      ...p,
      rect: newRect,
      d: generateRoundedRectPath(newRect),
      points: p.points ? p.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })) : p.points,
    };
  }
  if (p.circle) {
    const cx = p.circle.cx + dx;
    const cy = p.circle.cy + dy;
    const r = p.circle.r;
    return {
      ...p,
      circle: { cx, cy, r },
      d: generateCirclePath(cx, cy, r),
      points: generateCirclePerimeterPoints(cx, cy, r),
    };
  }
  if (p.points && p.points.length > 0) {
    const newPoints = p.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }));
    const isClosed = p.d.trim().endsWith('Z');
    const newD =
      p.type === 'straight' && newPoints.length >= 2
        ? generateLinePath(newPoints[0], newPoints[newPoints.length - 1])
        : p.type === 'polyline'
        ? pointsToPolylinePath(newPoints, isClosed)
        : pointsToSmoothPath(newPoints, isClosed);
    return {
      ...p,
      points: newPoints,
      d: newD,
    };
  }
  return p;
}

/**
 * Redimensionne un rectangle ou cercle à l'intérieur d'un nouveau VectorRect.
 */
export function resizeShapeToRect(p: VectorPath, newRect: VectorRect): VectorPath {
  if (p.rect) {
    return {
      ...p,
      rect: newRect,
      d: generateRoundedRectPath(newRect),
    };
  }
  if (p.circle) {
    const rx = newRect.width < 0 ? newRect.x + newRect.width : newRect.x;
    const ry = newRect.height < 0 ? newRect.y + newRect.height : newRect.y;
    const rw = Math.abs(newRect.width);
    const rh = Math.abs(newRect.height);
    const r = Math.max(3, Math.min(rw, rh) / 2);
    const cx = rx + rw / 2;
    const cy = ry + rh / 2;
    return {
      ...p,
      circle: { cx, cy, r },
      d: generateCirclePath(cx, cy, r),
      points: generateCirclePerimeterPoints(cx, cy, r),
    };
  }
  return p;
}

export type VectorResizeHandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface BoundsRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Calcule les nouvelles bornes après glissement d'une des 8 poignées (coins + bords).
 * Par défaut le bord / coin opposé reste ancré.
 * - `shiftKey` : conserve les proportions (ratio largeur/hauteur initial)
 * - `altKey` : redimensionne symétriquement par rapport au centre
 */
export function computeResizedBoundsFromHandle(params: {
  handle: VectorResizeHandleId;
  initialBounds: BoundsRect;
  point: VectorPoint;
  shiftKey?: boolean;
  altKey?: boolean;
  minSize?: number;
}): BoundsRect {
  const { handle, initialBounds, point, shiftKey = false, altKey = false, minSize = 6 } = params;
  const hx = handle.includes('w') ? -1 : handle.includes('e') ? 1 : 0;
  const hy = handle.includes('n') ? -1 : handle.includes('s') ? 1 : 0;

  const initW = Math.max(minSize, initialBounds.width);
  const initH = Math.max(minSize, initialBounds.height);
  const aspect = initW / initH;

  if (altKey) {
    const cx = initialBounds.x + initW / 2;
    const cy = initialBounds.y + initH / 2;
    let nw = initW;
    let nh = initH;
    if (hx !== 0) {
      nw = Math.max(minSize, Math.abs(point.x - cx) * 2);
    }
    if (hy !== 0) {
      nh = Math.max(minSize, Math.abs(point.y - cy) * 2);
    }
    if (shiftKey) {
      if (hx !== 0 && hy !== 0) {
        if (Math.abs(nw / initW - 1) >= Math.abs(nh / initH - 1)) {
          nh = Math.max(minSize, nw / aspect);
        } else {
          nw = Math.max(minSize, nh * aspect);
        }
      } else if (hx !== 0) {
        nh = Math.max(minSize, nw / aspect);
      } else if (hy !== 0) {
        nw = Math.max(minSize, nh * aspect);
      }
    }
    return {
      x: Math.round((cx - nw / 2) * 100) / 100,
      y: Math.round((cy - nh / 2) * 100) / 100,
      width: Math.round(nw * 100) / 100,
      height: Math.round(nh * 100) / 100,
    };
  }

  const left = initialBounds.x;
  const top = initialBounds.y;
  const right = left + initW;
  const bottom = top + initH;

  let nx = left;
  let ny = top;
  let nw = initW;
  let nh = initH;

  if (hx === -1) {
    nx = Math.min(right - minSize, point.x);
    nw = right - nx;
  } else if (hx === 1) {
    nx = left;
    nw = Math.max(minSize, point.x - left);
  }

  if (hy === -1) {
    ny = Math.min(bottom - minSize, point.y);
    nh = bottom - ny;
  } else if (hy === 1) {
    ny = top;
    nh = Math.max(minSize, point.y - top);
  }

  if (shiftKey) {
    if (hx !== 0 && hy !== 0) {
      const scaleW = nw / initW;
      const scaleH = nh / initH;
      if (Math.abs(scaleW - 1) >= Math.abs(scaleH - 1)) {
        nh = Math.max(minSize, nw / aspect);
      } else {
        nw = Math.max(minSize, nh * aspect);
      }
      if (hx === -1) nx = right - nw;
      if (hy === -1) ny = bottom - nh;
    } else if (hx !== 0) {
      nh = Math.max(minSize, nw / aspect);
      ny = top + initH / 2 - nh / 2;
    } else if (hy !== 0) {
      nw = Math.max(minSize, nh * aspect);
      nx = left + initW / 2 - nw / 2;
    }
  }

  return {
    x: Math.round(nx * 100) / 100,
    y: Math.round(ny * 100) / 100,
    width: Math.round(nw * 100) / 100,
    height: Math.round(nh * 100) / 100,
  };
}

/**
 * Convertit un rectangle (même aux coins arrondis) en chemin SVG purement polynomial (M / L / Q / Z)
 * afin qu'il reste fidèle lors de transformations non-uniformes ou de rotations.
 */
export function generateRoundedRectQuadraticPath(rect: VectorRect): string {
  const rx = rect.width < 0 ? rect.x + rect.width : rect.x;
  const ry = rect.height < 0 ? rect.y + rect.height : rect.y;
  const rw = Math.abs(rect.width);
  const rh = Math.abs(rect.height);
  const maxR = Math.min(rw, rh) / 2;
  const r = Math.min(maxR, Math.max(0, rect.cornerRadius || 0));

  if (r <= 0.01) {
    return `M ${rx} ${ry} L ${rx + rw} ${ry} L ${rx + rw} ${ry + rh} L ${rx} ${ry + rh} Z`;
  }

  return (
    `M ${rx + r} ${ry} ` +
    `L ${rx + rw - r} ${ry} ` +
    `Q ${rx + rw} ${ry} ${rx + rw} ${ry + r} ` +
    `L ${rx + rw} ${ry + rh - r} ` +
    `Q ${rx + rw} ${ry + rh} ${rx + rw - r} ${ry + rh} ` +
    `L ${rx + r} ${ry + rh} ` +
    `Q ${rx} ${ry + rh} ${rx} ${ry + rh - r} ` +
    `L ${rx} ${ry + r} ` +
    `Q ${rx} ${ry} ${rx + r} ${ry} Z`
  );
}

/**
 * Convertit un cercle ou une ellipse en 4 courbes de Bézier cubiques (invariantes par transformation affine).
 */
export function generateEllipseCubicPath(cx: number, cy: number, rx: number, ry: number): string {
  const safeRx = Math.max(0.5, rx);
  const safeRy = Math.max(0.5, ry);
  const k = 0.5522847498;
  const kx = safeRx * k;
  const ky = safeRy * k;
  return (
    `M ${cx - safeRx} ${cy} ` +
    `C ${cx - safeRx} ${cy - ky} ${cx - kx} ${cy - safeRy} ${cx} ${cy - safeRy} ` +
    `C ${cx + kx} ${cy - safeRy} ${cx + safeRx} ${cy - ky} ${cx + safeRx} ${cy} ` +
    `C ${cx + safeRx} ${cy + ky} ${cx + kx} ${cy + safeRy} ${cx} ${cy + safeRy} ` +
    `C ${cx - kx} ${cy + safeRy} ${cx - safeRx} ${cy + ky} ${cx - safeRx} ${cy} Z`
  );
}

function svgArcToCubicSegments(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  angleDeg: number,
  largeArc: number,
  sweep: number,
  x2: number,
  y2: number
): [number, number, number, number, number, number][] {
  if (Math.hypot(x2 - x1, y2 - y1) < 1e-6) return [];
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx < 1e-6 || ry < 1e-6) {
    return [[x1, y1, x2, y2, x2, y2]];
  }
  const phi = (angleDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;

  const rxSq = rx * rx;
  const rySq = ry * ry;
  const x1pSq = x1p * x1p;
  const y1pSq = y1p * y1p;
  const lambda = x1pSq / rxSq + y1pSq / rySq;
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const sign = largeArc === sweep ? -1 : 1;
  const num = Math.max(0, rx2 * ry2 - rx2 * y1pSq - ry2 * x1pSq);
  const den = rx2 * y1pSq + ry2 * x1pSq || 1e-9;
  const factor = sign * Math.sqrt(num / den);
  const cxp = factor * ((rx * y1p) / ry);
  const cyp = factor * (-(ry * x1p) / rx);

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const vecAngle = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1;
    const clamped = Math.max(-1, Math.min(1, dot / len));
    const a = Math.acos(clamped);
    return ux * vy - uy * vx < 0 ? -a : a;
  };

  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;

  const theta1 = vecAngle(1, 0, ux, uy);
  let dTheta = vecAngle(ux, uy, vx, vy);
  if (!sweep && dTheta > 0) dTheta -= Math.PI * 2;
  if (sweep && dTheta < 0) dTheta += Math.PI * 2;

  const segCount = Math.max(1, Math.ceil(Math.abs(dTheta) / (Math.PI / 2)));
  const delta = dTheta / segCount;
  const alpha = (4 / 3) * Math.tan(delta / 4);

  const segs: [number, number, number, number, number, number][] = [];
  for (let i = 0; i < segCount; i++) {
    const t1 = theta1 + i * delta;
    const t2 = t1 + delta;
    const cos1 = Math.cos(t1);
    const sin1 = Math.sin(t1);
    const cos2 = Math.cos(t2);
    const sin2 = Math.sin(t2);

    const p1x = cos1 - sin1 * alpha;
    const p1y = sin1 + cos1 * alpha;
    const p2x = cos2 + sin2 * alpha;
    const p2y = sin2 - cos2 * alpha;

    const mapEll = (ex: number, ey: number): [number, number] => [
      cx + cosPhi * (rx * ex) - sinPhi * (ry * ey),
      cy + sinPhi * (rx * ex) + cosPhi * (ry * ey),
    ];

    const [c1x, c1y] = mapEll(p1x, p1y);
    const [c2x, c2y] = mapEll(p2x, p2y);
    const [endX, endY] = mapEll(cos2, sin2);
    segs.push([c1x, c1y, c2x, c2y, endX, endY]);
  }
  return segs;
}

/**
 * Transforme les coordonnées d'une chaîne SVG `d` via une fonction point-à-point,
 * en normalisant les commandes relatives, H/V et les arcs A en Bézier absolus afin de supporter
 * toute rotation / mise à l'échelle non-uniforme sans déformer les traits.
 */
export function transformSvgPathD(
  d: string,
  mapPoint: (pt: VectorPoint) => VectorPoint
): string {
  if (!d) return '';
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g);
  if (!tokens || tokens.length === 0) return d;

  const out: string[] = [];
  let idx = 0;
  let cmd = '';
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;
  let prevCtrlX = 0;
  let prevCtrlY = 0;
  let prevCmd = '';

  const isNum = (tok?: string) => Boolean(tok && /^[-.\d]/.test(tok));
  const nextNum = () => parseFloat(tokens[idx++]);
  const fmtPt = (x: number, y: number) => {
    const p = mapPoint({ x, y });
    return `${Math.round(p.x * 100) / 100} ${Math.round(p.y * 100) / 100}`;
  };

  while (idx < tokens.length) {
    if (!isNum(tokens[idx])) {
      cmd = tokens[idx++];
      if (cmd === 'Z' || cmd === 'z') {
        out.push('Z');
        curX = startX;
        curY = startY;
        prevCmd = cmd;
        continue;
      }
    } else if (cmd === 'M') {
      cmd = 'L';
    } else if (cmd === 'm') {
      cmd = 'l';
    }

    const isRel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === 'M') {
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      curX = x;
      curY = y;
      startX = x;
      startY = y;
      out.push(`M ${fmtPt(x, y)}`);
      prevCmd = cmd;
    } else if (upper === 'L') {
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      curX = x;
      curY = y;
      out.push(`L ${fmtPt(x, y)}`);
      prevCmd = cmd;
    } else if (upper === 'H') {
      const x = nextNum() + (isRel ? curX : 0);
      curX = x;
      out.push(`L ${fmtPt(curX, curY)}`);
      prevCmd = cmd;
    } else if (upper === 'V') {
      const y = nextNum() + (isRel ? curY : 0);
      curY = y;
      out.push(`L ${fmtPt(curX, curY)}`);
      prevCmd = cmd;
    } else if (upper === 'Q') {
      const cx = nextNum() + (isRel ? curX : 0);
      const cy = nextNum() + (isRel ? curY : 0);
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      prevCtrlX = cx;
      prevCtrlY = cy;
      curX = x;
      curY = y;
      out.push(`Q ${fmtPt(cx, cy)} ${fmtPt(x, y)}`);
      prevCmd = cmd;
    } else if (upper === 'T') {
      const prevUpper = prevCmd.toUpperCase();
      const cx = prevUpper === 'Q' || prevUpper === 'T' ? 2 * curX - prevCtrlX : curX;
      const cy = prevUpper === 'Q' || prevUpper === 'T' ? 2 * curY - prevCtrlY : curY;
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      prevCtrlX = cx;
      prevCtrlY = cy;
      curX = x;
      curY = y;
      out.push(`Q ${fmtPt(cx, cy)} ${fmtPt(x, y)}`);
      prevCmd = cmd;
    } else if (upper === 'C') {
      const c1x = nextNum() + (isRel ? curX : 0);
      const c1y = nextNum() + (isRel ? curY : 0);
      const c2x = nextNum() + (isRel ? curX : 0);
      const c2y = nextNum() + (isRel ? curY : 0);
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      prevCtrlX = c2x;
      prevCtrlY = c2y;
      curX = x;
      curY = y;
      out.push(`C ${fmtPt(c1x, c1y)} ${fmtPt(c2x, c2y)} ${fmtPt(x, y)}`);
      prevCmd = cmd;
    } else if (upper === 'S') {
      const prevUpper = prevCmd.toUpperCase();
      const c1x = prevUpper === 'C' || prevUpper === 'S' ? 2 * curX - prevCtrlX : curX;
      const c1y = prevUpper === 'C' || prevUpper === 'S' ? 2 * curY - prevCtrlY : curY;
      const c2x = nextNum() + (isRel ? curX : 0);
      const c2y = nextNum() + (isRel ? curY : 0);
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      prevCtrlX = c2x;
      prevCtrlY = c2y;
      curX = x;
      curY = y;
      out.push(`C ${fmtPt(c1x, c1y)} ${fmtPt(c2x, c2y)} ${fmtPt(x, y)}`);
      prevCmd = cmd;
    } else if (upper === 'A') {
      const rx = nextNum();
      const ry = nextNum();
      const angle = nextNum();
      const largeArc = nextNum();
      const sweep = nextNum();
      const x = nextNum() + (isRel ? curX : 0);
      const y = nextNum() + (isRel ? curY : 0);
      const segs = svgArcToCubicSegments(curX, curY, rx, ry, angle, largeArc, sweep, x, y);
      for (const [c1x, c1y, c2x, c2y, ex, ey] of segs) {
        out.push(`C ${fmtPt(c1x, c1y)} ${fmtPt(c2x, c2y)} ${fmtPt(ex, ey)}`);
      }
      curX = x;
      curY = y;
      prevCmd = cmd;
    } else {
      break;
    }
  }

  return out.join(' ');
}

/**
 * Redimensionne n'importe quel tracé vectoriel (freehand, polyline, rect, cercle, bucket)
 * d'une boîte englobante `oldBounds` vers `newBounds` SANS modifier l'épaisseur `strokeWidth`.
 */
export function scalePathInBounds(
  p: VectorPath,
  oldBounds: BoundsRect,
  newBounds: BoundsRect
): VectorPath {
  const safeOldW = Math.max(1e-4, oldBounds.width);
  const safeOldH = Math.max(1e-4, oldBounds.height);
  const sx = newBounds.width / safeOldW;
  const sy = newBounds.height / safeOldH;
  const mapPoint = (pt: VectorPoint): VectorPoint => ({
    x: Math.round((newBounds.x + (pt.x - oldBounds.x) * sx) * 100) / 100,
    y: Math.round((newBounds.y + (pt.y - oldBounds.y) * sy) * 100) / 100,
  });

  if (p.rect) {
    const topLeft = mapPoint({ x: p.rect.x, y: p.rect.y });
    const nextRect: VectorRect = {
      x: topLeft.x,
      y: topLeft.y,
      width: Math.max(2, Math.round(p.rect.width * sx * 100) / 100),
      height: Math.max(2, Math.round(p.rect.height * sy * 100) / 100),
      cornerRadius: p.rect.cornerRadius,
    };
    return {
      ...p,
      rect: nextRect,
      d: generateRoundedRectPath(nextRect),
    };
  }

  if (p.circle) {
    const nextCenter = mapPoint({ x: p.circle.cx, y: p.circle.cy });
    const nextRx = Math.max(1.5, p.circle.r * sx);
    const nextRy = Math.max(1.5, p.circle.r * sy);
    if (Math.abs(sx - sy) <= 0.015) {
      const nextR = Math.round(((nextRx + nextRy) / 2) * 100) / 100;
      return {
        ...p,
        circle: { cx: nextCenter.x, cy: nextCenter.y, r: nextR },
        d: generateCirclePath(nextCenter.x, nextCenter.y, nextR),
        points: generateCirclePerimeterPoints(nextCenter.x, nextCenter.y, nextR),
      };
    }
    const perimPts = Array.from({ length: 24 }, (_, idx) => {
      const a = (idx / 24) * Math.PI * 2;
      return {
        x: Math.round((nextCenter.x + Math.cos(a) * nextRx) * 10) / 10,
        y: Math.round((nextCenter.y + Math.sin(a) * nextRy) * 10) / 10,
      };
    });
    return {
      ...p,
      type: 'freehand',
      circle: undefined,
      points: perimPts,
      d: generateEllipseCubicPath(nextCenter.x, nextCenter.y, nextRx, nextRy),
    };
  }

  if (p.points && p.points.length > 0 && p.type !== 'fill_bucket') {
    const nextPoints = p.points.map(mapPoint);
    const isClosed = p.d.trim().endsWith('Z');
    const nextD =
      p.type === 'straight' && nextPoints.length >= 2
        ? generateLinePath(nextPoints[0], nextPoints[nextPoints.length - 1])
        : p.type === 'polyline'
        ? pointsToPolylinePath(nextPoints, isClosed)
        : pointsToSmoothPath(nextPoints, isClosed);
    return {
      ...p,
      points: nextPoints,
      d: nextD,
    };
  }

  return {
    ...p,
    d: transformSvgPathD(p.d, mapPoint),
    points: p.points ? p.points.map(mapPoint) : p.points,
  };
}

/**
 * Sous-échantillonne les segments longs (ex: lignes droites à 2 points)
 * afin que la gomme précise puisse couper n'importe quelle portion d'un trait droit.
 */
function densifyPoints(points: VectorPoint[], step: number): VectorPoint[] {
  if (points.length < 2) return points;
  const out: VectorPoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (dist > step) {
      const steps = Math.min(120, Math.ceil(dist / step));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        out.push({
          x: prev.x + (curr.x - prev.x) * t,
          y: prev.y + (curr.y - prev.y) * t,
        });
      }
    }
    out.push(curr);
  }
  return out;
}

/**
 * Gomme Précise (partielle) : coupe les segments de traits à l'intérieur du rayon donné,
 * et efface les formes géométriques touchées.
 */
export function erasePathsAtPoint(
  paths: VectorPath[],
  pt: VectorPoint,
  radius: number,
  targetLayerId?: string,
  fallbackLayerId?: string
): { nextPaths: VectorPath[]; changed: boolean } {
  let changed = false;
  const nextPaths: VectorPath[] = [];
  const stepSize = Math.max(2, Math.min(8, radius * 0.45));

  for (const p of paths) {
    if (targetLayerId) {
      const resolvedLayer = p.layerId || fallbackLayerId;
      if (resolvedLayer !== targetLayerId) {
        nextPaths.push(p);
        continue;
      }
    }

    if (p.rect || p.circle || p.type === 'fill_bucket') {
      if (isPointNearPath(p, pt, radius)) {
        changed = true;
        continue;
      }
      nextPaths.push(p);
      continue;
    }

    if (p.points && p.points.length > 0) {
      const sampled = p.type === 'straight' || p.type === 'polyline'
        ? densifyPoints(p.points, stepSize)
        : p.points;

      const remainingChunks: VectorPoint[][] = [];
      let currentChunk: VectorPoint[] = [];
      let pathChanged = false;

      for (const pPoint of sampled) {
        const dist = Math.hypot(pPoint.x - pt.x, pPoint.y - pt.y);
        if (dist <= radius) {
          pathChanged = true;
          changed = true;
          if (currentChunk.length >= 2) {
            remainingChunks.push(currentChunk);
          }
          currentChunk = [];
        } else {
          currentChunk.push(pPoint);
        }
      }

      if (currentChunk.length >= 2) {
        remainingChunks.push(currentChunk);
      }

      if (!pathChanged) {
        nextPaths.push(p);
      } else if (remainingChunks.length > 0) {
        remainingChunks.forEach((chunk, cIdx) => {
          const isClosed = p.d.trim().endsWith('Z') && remainingChunks.length === 1;
          const newD =
            p.type === 'polyline' || p.type === 'straight'
              ? pointsToPolylinePath(chunk, isClosed)
              : pointsToSmoothPath(chunk, isClosed);
          nextPaths.push({
            ...p,
            id: `${p.id}-sub-${cIdx}-${Date.now().toString(36)}`,
            type: p.type === 'straight' ? 'polyline' : p.type,
            points: chunk,
            d: newD,
          });
        });
      }
    } else if (isPointNearPath(p, pt, radius)) {
      changed = true;
    } else {
      nextPaths.push(p);
    }
  }

  return { nextPaths, changed };
}

/**
 * Gomme Trait / Objet : supprime la forme entière touchée par le pointeur.
 */
export function eraseWholeStrokesAtPoint(
  paths: VectorPath[],
  pt: VectorPoint,
  radius: number,
  targetLayerId?: string,
  fallbackLayerId?: string
): { nextPaths: VectorPath[]; changed: boolean } {
  let changed = false;
  const nextPaths = paths.filter((p) => {
    if (targetLayerId) {
      const resolvedLayer = p.layerId || fallbackLayerId;
      if (resolvedLayer !== targetLayerId) return true;
    }
    if (isPointNearPath(p, pt, radius)) {
      changed = true;
      return false;
    }
    return true;
  });
  return { nextPaths, changed };
}
