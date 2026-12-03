import {
  AnimationLoopMode,
  DrawingLayer,
  EntityPivot,
  LayerKeyframe,
  LayerKeyframeEasing,
  LayerKeyframeTrack,
  StateAdvancedTimeline,
  VectorPath,
  VectorPoint,
} from '../../types';
import {
  generateCirclePath,
  generateCirclePerimeterPoints,
  generateEllipseCubicPath,
  generateLinePath,
  generateRoundedRectPath,
  generateRoundedRectQuadraticPath,
  pointsToPolylinePath,
  pointsToSmoothPath,
  transformSvgPathD,
} from '../vectorDrawing';
import { interpolateMorphPaths } from '../strokeMorphSolver';

export const KEYFRAME_TIME_SNAP_TOLERANCE_SEC = 0.025;
export const ADVANCED_TIMELINE_VIEWBOX_SIZE = 200;

export interface LayerBoundsBox {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export interface EvaluatedLayerPose {
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  pivot: EntityPivot;
  opacity: number;
  overrideStrokeColor: boolean;
  strokeColor?: string;
  overrideFillColor: boolean;
  fillColor?: string;
  strokeWidthScale: number;
  hasKeyframes: boolean;
  activeKeyframeId?: string;
  morphedPaths?: VectorPath[];
  hasMorphKeyframe?: boolean;
  morphInterpolationMode?: 'linear' | 'curve_length';
}

export interface AdvancedTimelineRuntimeState {
  timeSec: number;
  isPlaying: boolean;
  pingPongDir: 1 | -1;
  speedMultiplier: number;
  lastStateId: string;
  completedOnce: boolean;
  drivenOverrideActive: boolean;
}

export function clampUnit(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function createDefaultLayerKeyframe(
  timeSec: number,
  overrides: Partial<LayerKeyframe> = {}
): LayerKeyframe {
  const safeTime = Math.max(0, Math.round(timeSec * 1000) / 1000);
  return {
    id: overrides.id || `kf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timeSec: safeTime,
    easing: overrides.easing || 'ease_in_out',
    x: overrides.x ?? 0,
    y: overrides.y ?? 0,
    rotation: overrides.rotation ?? 0,
    scaleX: overrides.scaleX ?? 1,
    scaleY: overrides.scaleY ?? 1,
    pivot: overrides.pivot
      ? { x: clampFinite(overrides.pivot.x, 0.5), y: clampFinite(overrides.pivot.y, 0.5) }
      : { x: 0.5, y: 0.5 },
    opacity: overrides.opacity !== undefined ? clampUnit(overrides.opacity) : 1,
    overrideStrokeColor: Boolean(overrides.overrideStrokeColor),
    strokeColor: overrides.strokeColor,
    overrideFillColor: Boolean(overrides.overrideFillColor),
    fillColor: overrides.fillColor,
    strokeWidthScale:
      overrides.strokeWidthScale !== undefined
        ? Math.max(0.1, Math.min(6, overrides.strokeWidthScale))
        : 1,
    ...(overrides.morphPaths && overrides.morphPaths.length > 0
      ? {
          morphPaths: overrides.morphPaths.map((p) => ({
            ...p,
            points: p.points ? p.points.map((pt) => ({ ...pt })) : undefined,
            rect: p.rect ? { ...p.rect } : undefined,
            circle: p.circle ? { ...p.circle } : undefined,
          })),
        }
      : {}),
    ...(overrides.morphInterpolationMode
      ? { morphInterpolationMode: overrides.morphInterpolationMode }
      : {}),
  };
}

function clampFinite(val: number, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

export function createDefaultAdvancedTimeline(layers?: DrawingLayer[]): StateAdvancedTimeline {
  return {
    durationSec: 2,
    loopMode: 'loop',
    autoPlay: true,
    playbackSpeed: 1,
    tracks: (layers || []).map((l) => ({
      layerId: l.id,
      keyframes: [],
    })),
  };
}

export function cloneAdvancedTimeline(
  tl?: StateAdvancedTimeline | null
): StateAdvancedTimeline | undefined {
  if (!tl) return undefined;
  return JSON.parse(JSON.stringify(tl));
}

export interface TimelineActiveRange {
  duration: number;
  startSec: number;
  endSec: number;
  span: number;
}

export function resolveTimelineActiveRange(
  timeline?: Partial<StateAdvancedTimeline> | null
): TimelineActiveRange {
  const duration = Math.max(0.1, Math.min(60, Math.round((timeline?.durationSec || 2) * 100) / 100));
  const minSpan = Math.min(0.05, duration);
  const rawStart =
    typeof timeline?.startTimeSec === 'number' && Number.isFinite(timeline.startTimeSec)
      ? timeline.startTimeSec
      : 0;
  const startSec = Math.max(
    0,
    Math.min(Math.max(0, duration - minSpan), Math.round(rawStart * 100) / 100)
  );
  const rawEnd =
    typeof timeline?.endTimeSec === 'number' && Number.isFinite(timeline.endTimeSec)
      ? timeline.endTimeSec
      : duration;
  const endSec = Math.max(
    Math.min(duration, startSec + minSpan),
    Math.min(duration, Math.round(rawEnd * 100) / 100)
  );
  return {
    duration,
    startSec,
    endSec,
    span: Math.max(minSpan, Math.round((endSec - startSec) * 100) / 100),
  };
}

export function normalizeAdvancedTimeline(
  tl?: StateAdvancedTimeline | null
): StateAdvancedTimeline {
  const base = tl || createDefaultAdvancedTimeline();
  const range = resolveTimelineActiveRange(base);
  const durationSec = range.duration;
  const loopMode: AnimationLoopMode =
    base.loopMode === 'ping_pong' || base.loopMode === 'once' ? base.loopMode : 'loop';
  const playbackSpeed =
    typeof base.playbackSpeed === 'number' && Number.isFinite(base.playbackSpeed)
      ? Math.max(0.05, Math.min(10, base.playbackSpeed))
      : 1;
  const seenLayers = new Set<string>();
  const tracks: LayerKeyframeTrack[] = [];

  for (const tr of base.tracks || []) {
    if (!tr || !tr.layerId || seenLayers.has(tr.layerId)) continue;
    seenLayers.add(tr.layerId);
    const sortedKfs = [...(tr.keyframes || [])]
      .map((kf) =>
        createDefaultLayerKeyframe(Math.max(0, Math.min(durationSec, kf.timeSec ?? 0)), kf)
      )
      .sort((a, b) => a.timeSec - b.timeSec);
    tracks.push({
      layerId: tr.layerId,
      keyframes: sortedKfs,
    });
  }

  return {
    durationSec,
    ...(range.startSec > 0 || base.startTimeSec !== undefined ? { startTimeSec: range.startSec } : {}),
    ...(range.endSec < durationSec || base.endTimeSec !== undefined ? { endTimeSec: range.endSec } : {}),
    ...(base.closeLoopToStart ? { closeLoopToStart: true } : {}),
    loopMode,
    autoPlay: base.autoPlay !== false,
    playbackSpeed,
    tracks,
  };
}

export function applyKeyframeEasing(t: number, easing: LayerKeyframeEasing = 'linear'): number {
  const x = clampUnit(t);
  switch (easing) {
    case 'hold':
      return x >= 1 ? 1 : 0;
    case 'ease_in':
      return x * x * x;
    case 'ease_out': {
      const inv = 1 - x;
      return 1 - inv * inv * inv;
    }
    case 'ease_in_out':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'linear':
    default:
      return x;
  }
}

interface RgbaTuple {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseCssColorToRgba(color?: string | null): RgbaTuple | null {
  if (!color) return null;
  const trimmed = color.trim().toLowerCase();
  if (!trimmed || trimmed === 'none' || trimmed === 'transparent') {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      if ([r, g, b, a].some((v) => Number.isNaN(v))) return null;
      return { r, g, b, a };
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
  const rgbMatch = trimmed.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/
  );
  if (rgbMatch) {
    return {
      r: Math.max(0, Math.min(255, Number(rgbMatch[1]))),
      g: Math.max(0, Math.min(255, Number(rgbMatch[2]))),
      b: Math.max(0, Math.min(255, Number(rgbMatch[3]))),
      a: rgbMatch[4] !== undefined ? clampUnit(Number(rgbMatch[4])) : 1,
    };
  }
  return null;
}

export function rgbaToCssHex(rgba: RgbaTuple): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  const hex = `#${toHex(rgba.r)}${toHex(rgba.g)}${toHex(rgba.b)}`;
  if (rgba.a < 0.996) {
    return `${hex}${toHex(rgba.a * 255)}`;
  }
  return hex;
}

export function interpolateCssColor(
  colorA: string | undefined,
  colorB: string | undefined,
  t: number
): string {
  const safeT = clampUnit(t);
  const a = parseCssColorToRgba(colorA);
  const b = parseCssColorToRgba(colorB);
  if (!a && !b) return colorB || colorA || '#000000';
  if (!a) return colorB || '#000000';
  if (!b) return colorA || '#000000';
  return rgbaToCssHex({
    r: a.r + (b.r - a.r) * safeT,
    g: a.g + (b.g - a.g) * safeT,
    b: a.b + (b.b - a.b) * safeT,
    a: a.a + (b.a - a.a) * safeT,
  });
}

function getVectorPathBoundsLocal(path: VectorPath): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (path.rect) {
    return {
      minX: path.rect.x,
      minY: path.rect.y,
      maxX: path.rect.x + path.rect.width,
      maxY: path.rect.y + path.rect.height,
    };
  }
  if (path.circle) {
    return {
      minX: path.circle.cx - path.circle.r,
      minY: path.circle.cy - path.circle.r,
      maxX: path.circle.cx + path.circle.r,
      maxY: path.circle.cy + path.circle.r,
    };
  }
  if (path.points && path.points.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pt of path.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
    if (Number.isFinite(minX)) {
      return { minX, minY, maxX, maxY };
    }
  }
  if (path.d) {
    const nums = path.d.match(/-?\d*\.?\d+/g);
    if (nums && nums.length >= 2) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const x = parseFloat(nums[i]);
        const y = parseFloat(nums[i + 1]);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
      if (Number.isFinite(minX)) {
        return { minX, minY, maxX, maxY };
      }
    }
  }
  return null;
}

export function resolveLayerPaths(
  paths: VectorPath[] | undefined,
  layerId: string,
  layers: DrawingLayer[] | undefined
): VectorPath[] {
  if (!paths || paths.length === 0) return [];
  if (!layers || layers.length === 0) return paths;
  const fallbackLayerId = layers[layers.length - 1]?.id || 'layer-1';
  const validIds = new Set(layers.map((l) => l.id));
  return paths.filter((p) => {
    const resolved = p.layerId && validIds.has(p.layerId) ? p.layerId : fallbackLayerId;
    return resolved === layerId;
  });
}

export function computeLayerBoundsInViewBox(
  paths: VectorPath[] | undefined,
  layerId: string,
  layers: DrawingLayer[] | undefined
): LayerBoundsBox | null {
  const layerPaths = resolveLayerPaths(paths, layerId, layers);
  if (layerPaths.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of layerPaths) {
    const b = getVectorPathBoundsLocal(p);
    if (!b) continue;
    const pad = Math.max(0, (p.strokeWidth || 0) / 2);
    if (b.minX - pad < minX) minX = b.minX - pad;
    if (b.minY - pad < minY) minY = b.minY - pad;
    if (b.maxX + pad > maxX) maxX = b.maxX + pad;
    if (b.maxY + pad > maxY) maxY = b.maxY + pad;
  }

  if (!Number.isFinite(minX)) return null;
  const width = Math.max(4, maxX - minX);
  const height = Math.max(4, maxY - minY);
  return {
    x: minX,
    y: minY,
    width,
    height,
    centerX: minX + width / 2,
    centerY: minY + height / 2,
  };
}

export function resolveDefaultLayerPivot(
  paths: VectorPath[] | undefined,
  layerId: string,
  layers: DrawingLayer[] | undefined
): EntityPivot {
  const bounds = computeLayerBoundsInViewBox(paths, layerId, layers);
  if (!bounds) return { x: 0.5, y: 0.5 };
  return {
    x: Math.round((bounds.centerX / ADVANCED_TIMELINE_VIEWBOX_SIZE) * 1000) / 1000,
    y: Math.round((bounds.centerY / ADVANCED_TIMELINE_VIEWBOX_SIZE) * 1000) / 1000,
  };
}

export function resolveLayerSampleColors(
  paths: VectorPath[] | undefined,
  layerId: string,
  layers: DrawingLayer[] | undefined
): { strokeColor: string; fillColor: string } {
  const layerPaths = resolveLayerPaths(paths, layerId, layers);
  let strokeColor = '#0f172a';
  let fillColor = '#6366f1';
  for (const p of layerPaths) {
    if (p.stroke && p.stroke !== 'none' && p.stroke !== 'transparent') {
      strokeColor = p.stroke;
      break;
    }
  }
  for (const p of layerPaths) {
    if (p.fill && p.fill !== 'none' && p.fill !== 'transparent') {
      fillColor = p.fill;
      break;
    }
  }
  return { strokeColor, fillColor };
}

export function evaluateLayerTrackAtTime(params: {
  track?: LayerKeyframeTrack;
  baseOpacity?: number;
  timeSec: number;
  defaultPivot?: EntityPivot;
  baseSampleColors?: { strokeColor?: string; fillColor?: string };
  basePaths?: VectorPath[];
  closeLoopToStart?: boolean;
  activeEndSec?: number;
}): EvaluatedLayerPose {
  const {
    track,
    baseOpacity = 1,
    timeSec,
    defaultPivot,
    baseSampleColors,
    basePaths,
    closeLoopToStart = false,
    activeEndSec,
  } = params;
  const fallbackPivot = defaultPivot || { x: 0.5, y: 0.5 };
  const rawKeyframes = track?.keyframes || [];
  if (rawKeyframes.length === 0) {
    return {
      x: 0,
      y: 0,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      pivot: { ...fallbackPivot },
      opacity: clampUnit(baseOpacity),
      overrideStrokeColor: false,
      overrideFillColor: false,
      strokeWidthScale: 1,
      hasKeyframes: false,
    };
  }

  const kfs = [...rawKeyframes].sort((a, b) => a.timeSec - b.timeSec);
  const exactKf = kfs.find(
    (k) => Math.abs(k.timeSec - timeSec) <= KEYFRAME_TIME_SNAP_TOLERANCE_SEC
  );
  const trackHasMorph = kfs.some((k) => k.morphPaths && k.morphPaths.length > 0);
  const resolveKfMorphPaths = (kf: LayerKeyframe): VectorPath[] =>
    kf.morphPaths && kf.morphPaths.length > 0 ? kf.morphPaths : basePaths || [];

  const poseFromKf = (kf: LayerKeyframe): EvaluatedLayerPose => ({
    x: kf.x ?? 0,
    y: kf.y ?? 0,
    rotation: kf.rotation ?? 0,
    scaleX: kf.scaleX ?? 1,
    scaleY: kf.scaleY ?? 1,
    pivot: kf.pivot ? { ...kf.pivot } : { ...fallbackPivot },
    opacity: clampUnit(kf.opacity ?? baseOpacity),
    overrideStrokeColor: Boolean(kf.overrideStrokeColor),
    strokeColor: kf.strokeColor,
    overrideFillColor: Boolean(kf.overrideFillColor),
    fillColor: kf.fillColor,
    strokeWidthScale: kf.strokeWidthScale ?? 1,
    hasKeyframes: true,
    activeKeyframeId: exactKf?.id,
    ...(trackHasMorph ? { morphedPaths: resolveKfMorphPaths(kf) } : {}),
    hasMorphKeyframe: Boolean(exactKf?.morphPaths && exactKf.morphPaths.length > 0),
    morphInterpolationMode: exactKf?.morphInterpolationMode || kf.morphInterpolationMode || 'linear',
  });

  if (kfs.length === 1 || timeSec <= kfs[0].timeSec) {
    return poseFromKf(kfs[0]);
  }
  const lastKf = kfs[kfs.length - 1];
  const canCloseLoopSegment =
    closeLoopToStart &&
    activeEndSec !== undefined &&
    activeEndSec - lastKf.timeSec > KEYFRAME_TIME_SNAP_TOLERANCE_SEC;

  let kfA = kfs[0];
  let kfB = kfs[kfs.length - 1];
  let segEndTime = kfB.timeSec;

  if (timeSec >= lastKf.timeSec) {
    if (!canCloseLoopSegment) {
      return poseFromKf(lastKf);
    }
    kfA = lastKf;
    kfB = kfs[0];
    segEndTime = activeEndSec!;
  } else {
    for (let i = 0; i < kfs.length - 1; i++) {
      if (timeSec >= kfs[i].timeSec && timeSec <= kfs[i + 1].timeSec) {
        kfA = kfs[i];
        kfB = kfs[i + 1];
        segEndTime = kfB.timeSec;
        break;
      }
    }
  }

  const span = Math.max(1e-5, segEndTime - kfA.timeSec);
  const rawT = clampUnit((timeSec - kfA.timeSec) / span);
  const easing = kfA.easing || 'linear';

  if (easing === 'hold') {
    return poseFromKf(rawT >= 1 ? kfB : kfA);
  }

  const t = applyKeyframeEasing(rawT, easing);
  const lerp = (a: number, b: number) => a + (b - a) * t;

  const hasStrokeOverrideA = Boolean(kfA.overrideStrokeColor && kfA.strokeColor);
  const hasStrokeOverrideB = Boolean(kfB.overrideStrokeColor && kfB.strokeColor);
  let overrideStrokeColor = false;
  let strokeColor: string | undefined;
  if (hasStrokeOverrideA || hasStrokeOverrideB) {
    overrideStrokeColor = true;
    const colA = hasStrokeOverrideA
      ? kfA.strokeColor!
      : baseSampleColors?.strokeColor || kfB.strokeColor!;
    const colB = hasStrokeOverrideB
      ? kfB.strokeColor!
      : baseSampleColors?.strokeColor || kfA.strokeColor!;
    strokeColor = interpolateCssColor(colA, colB, t);
  }

  const hasFillOverrideA = Boolean(kfA.overrideFillColor && kfA.fillColor);
  const hasFillOverrideB = Boolean(kfB.overrideFillColor && kfB.fillColor);
  let overrideFillColor = false;
  let fillColor: string | undefined;
  if (hasFillOverrideA || hasFillOverrideB) {
    overrideFillColor = true;
    const colA = hasFillOverrideA
      ? kfA.fillColor!
      : baseSampleColors?.fillColor || kfB.fillColor!;
    const colB = hasFillOverrideB
      ? kfB.fillColor!
      : baseSampleColors?.fillColor || kfA.fillColor!;
    fillColor = interpolateCssColor(colA, colB, t);
  }

  let morphedPaths: VectorPath[] | undefined;
  const activeMorphMode = kfB.morphInterpolationMode || kfA.morphInterpolationMode || 'linear';
  if (trackHasMorph) {
    const morphA = resolveKfMorphPaths(kfA);
    const morphB = resolveKfMorphPaths(kfB);
    morphedPaths =
      morphA === morphB ? morphA : interpolateMorphPaths(morphA, morphB, t, activeMorphMode);
  }

  return {
    x: Math.round(lerp(kfA.x ?? 0, kfB.x ?? 0) * 100) / 100,
    y: Math.round(lerp(kfA.y ?? 0, kfB.y ?? 0) * 100) / 100,
    rotation: Math.round(lerp(kfA.rotation ?? 0, kfB.rotation ?? 0) * 100) / 100,
    scaleX: Math.round(lerp(kfA.scaleX ?? 1, kfB.scaleX ?? 1) * 1000) / 1000,
    scaleY: Math.round(lerp(kfA.scaleY ?? 1, kfB.scaleY ?? 1) * 1000) / 1000,
    pivot: {
      x: Math.round(lerp(kfA.pivot?.x ?? fallbackPivot.x, kfB.pivot?.x ?? fallbackPivot.x) * 1000) / 1000,
      y: Math.round(lerp(kfA.pivot?.y ?? fallbackPivot.y, kfB.pivot?.y ?? fallbackPivot.y) * 1000) / 1000,
    },
    opacity: Math.round(clampUnit(lerp(kfA.opacity ?? baseOpacity, kfB.opacity ?? baseOpacity)) * 1000) / 1000,
    overrideStrokeColor,
    strokeColor,
    overrideFillColor,
    fillColor,
    strokeWidthScale:
      Math.round(lerp(kfA.strokeWidthScale ?? 1, kfB.strokeWidthScale ?? 1) * 1000) / 1000,
    hasKeyframes: true,
    activeKeyframeId: exactKf?.id,
    ...(morphedPaths ? { morphedPaths } : {}),
    hasMorphKeyframe: Boolean(exactKf?.morphPaths && exactKf.morphPaths.length > 0),
    morphInterpolationMode: activeMorphMode,
  };
}

export function resolveMorphReferencePaths(params: {
  timeline?: StateAdvancedTimeline | null;
  layerId: string;
  basePaths?: VectorPath[];
  layers?: DrawingLayer[];
  timeSec: number;
}): VectorPath[] {
  const { timeline, layerId, basePaths, layers, timeSec } = params;
  const fallback = resolveLayerPaths(basePaths, layerId, layers);
  const track = timeline?.tracks.find((t) => t.layerId === layerId);
  if (!track || track.keyframes.length === 0) return fallback;
  const sorted = [...track.keyframes].sort((a, b) => a.timeSec - b.timeSec);
  const before = [...sorted]
    .reverse()
    .find((k) => k.timeSec < timeSec - KEYFRAME_TIME_SNAP_TOLERANCE_SEC);
  if (before) {
    return before.morphPaths && before.morphPaths.length > 0 ? before.morphPaths : fallback;
  }
  const after = sorted.find((k) => k.timeSec > timeSec + KEYFRAME_TIME_SNAP_TOLERANCE_SEC);
  if (after && after.morphPaths && after.morphPaths.length > 0) {
    return after.morphPaths;
  }
  return fallback;
}

export function evaluateAdvancedTimelineAtTime(params: {
  timeline?: StateAdvancedTimeline | null;
  layers?: DrawingLayer[];
  paths?: VectorPath[];
  timeSec: number;
}): Record<string, EvaluatedLayerPose> {
  const { timeline, layers = [], paths, timeSec } = params;
  const result: Record<string, EvaluatedLayerPose> = {};
  const trackMap = new Map<string, LayerKeyframeTrack>();
  for (const tr of timeline?.tracks || []) {
    trackMap.set(tr.layerId, tr);
  }

  const effectiveLayers: DrawingLayer[] =
    layers.length > 0
      ? layers
      : [{ id: 'layer-1', name: 'Calque 1', visible: true, locked: false, opacity: 1 }];

  const range = resolveTimelineActiveRange(timeline);
  const closeLoopToStart = Boolean(timeline?.closeLoopToStart);

  for (const layer of effectiveLayers) {
    const defaultPivot = resolveDefaultLayerPivot(paths, layer.id, effectiveLayers);
    const baseSampleColors = resolveLayerSampleColors(paths, layer.id, effectiveLayers);
    const baseLayerPaths = resolveLayerPaths(paths, layer.id, effectiveLayers);
    result[layer.id] = evaluateLayerTrackAtTime({
      track: trackMap.get(layer.id),
      baseOpacity: layer.opacity ?? 1,
      timeSec,
      defaultPivot,
      baseSampleColors,
      basePaths: baseLayerPaths,
      closeLoopToStart,
      activeEndSec: range.endSec,
    });
  }

  return result;
}

export function buildLayerSvgTransform(
  pose: Pick<EvaluatedLayerPose, 'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY' | 'pivot'>,
  viewBoxSize = ADVANCED_TIMELINE_VIEWBOX_SIZE
): string | undefined {
  const hasTranslation = Math.abs(pose.x) > 1e-3 || Math.abs(pose.y) > 1e-3;
  const hasRotation = Math.abs(pose.rotation) > 1e-3;
  const hasScale = Math.abs(pose.scaleX - 1) > 1e-3 || Math.abs(pose.scaleY - 1) > 1e-3;
  if (!hasTranslation && !hasRotation && !hasScale) {
    return undefined;
  }
  const px = (pose.pivot?.x ?? 0.5) * viewBoxSize;
  const py = (pose.pivot?.y ?? 0.5) * viewBoxSize;
  if (!hasRotation && !hasScale) {
    return `translate(${pose.x}, ${pose.y})`;
  }
  return `translate(${px + pose.x}, ${py + pose.y}) rotate(${pose.rotation}) scale(${pose.scaleX}, ${pose.scaleY}) translate(${-px}, ${-py})`;
}

export function transformPointByPose(
  pt: VectorPoint,
  pose: Pick<EvaluatedLayerPose, 'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY' | 'pivot'>,
  viewBoxSize = ADVANCED_TIMELINE_VIEWBOX_SIZE
): VectorPoint {
  const px = (pose.pivot?.x ?? 0.5) * viewBoxSize;
  const py = (pose.pivot?.y ?? 0.5) * viewBoxSize;
  const sx = (pt.x - px) * (pose.scaleX ?? 1);
  const sy = (pt.y - py) * (pose.scaleY ?? 1);
  const rad = ((pose.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: Math.round((px + (pose.x || 0) + sx * cos - sy * sin) * 100) / 100,
    y: Math.round((py + (pose.y || 0) + sx * sin + sy * cos) * 100) / 100,
  };
}

export function inverseTransformPointByPose(
  pt: VectorPoint,
  pose: Pick<EvaluatedLayerPose, 'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY' | 'pivot'>,
  viewBoxSize = ADVANCED_TIMELINE_VIEWBOX_SIZE
): VectorPoint {
  const px = (pose.pivot?.x ?? 0.5) * viewBoxSize;
  const py = (pose.pivot?.y ?? 0.5) * viewBoxSize;
  const dx = pt.x - (px + (pose.x || 0));
  const dy = pt.y - (py + (pose.y || 0));
  const rad = (-(pose.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  const rawSx = pose.scaleX ?? 1;
  const rawSy = pose.scaleY ?? 1;
  const safeSx = Math.abs(rawSx) < 1e-4 ? (rawSx < 0 ? -1e-4 : 1e-4) : rawSx;
  const safeSy = Math.abs(rawSy) < 1e-4 ? (rawSy < 0 ? -1e-4 : 1e-4) : rawSy;
  return {
    x: Math.round((px + rx / safeSx) * 100) / 100,
    y: Math.round((py + ry / safeSy) * 100) / 100,
  };
}

/**
 * Recalcule (x, y) lors d'un déplacement du point de pivot d'animation afin que
 * le calque reste visuellement exactement à la même position/orientation sur le canvas.
 */
export function reanchorPoseForLayerPivotChange(
  pose: Pick<EvaluatedLayerPose, 'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY' | 'pivot'>,
  nextPivot: EntityPivot,
  viewBoxSize = ADVANCED_TIMELINE_VIEWBOX_SIZE
): { pivot: EntityPivot; x: number; y: number } {
  const dPx = (nextPivot.x - (pose.pivot?.x ?? 0.5)) * viewBoxSize;
  const dPy = (nextPivot.y - (pose.pivot?.y ?? 0.5)) * viewBoxSize;
  const rad = ((pose.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const scaledDx = dPx * (pose.scaleX ?? 1);
  const scaledDy = dPy * (pose.scaleY ?? 1);
  const rotDx = scaledDx * cos - scaledDy * sin;
  const rotDy = scaledDx * sin + scaledDy * cos;
  return {
    pivot: { x: nextPivot.x, y: nextPivot.y },
    x: Math.round(((pose.x || 0) - dPx + rotDx) * 100) / 100,
    y: Math.round(((pose.y || 0) - dPy + rotDy) * 100) / 100,
  };
}

function mapVectorPathWithPointFn(
  path: VectorPath,
  mapPoint: (pt: VectorPoint) => VectorPoint,
  preserveNativePrimitivesIfAxisAligned?: {
    hasRotation: boolean;
    uniformScale: number | null;
  }
): VectorPath {
  const canKeepAxisAligned = Boolean(
    preserveNativePrimitivesIfAxisAligned &&
      !preserveNativePrimitivesIfAxisAligned.hasRotation
  );
  const uniformScale = preserveNativePrimitivesIfAxisAligned?.uniformScale ?? null;

  if (path.rect) {
    if (canKeepAxisAligned) {
      const p1 = mapPoint({ x: path.rect.x, y: path.rect.y });
      const p2 = mapPoint({
        x: path.rect.x + path.rect.width,
        y: path.rect.y + path.rect.height,
      });
      const nextRect = {
        x: Math.min(p1.x, p2.x),
        y: Math.min(p1.y, p2.y),
        width: Math.max(1, Math.abs(p2.x - p1.x)),
        height: Math.max(1, Math.abs(p2.y - p1.y)),
        cornerRadius: path.rect.cornerRadius,
      };
      return {
        ...path,
        rect: nextRect,
        d: generateRoundedRectPath(nextRect),
      };
    }
    const qPath = generateRoundedRectQuadraticPath(path.rect);
    return {
      ...path,
      rect: undefined,
      d: transformSvgPathD(qPath, mapPoint),
    };
  }

  if (path.circle) {
    if (canKeepAxisAligned && uniformScale !== null) {
      const nc = mapPoint({ x: path.circle.cx, y: path.circle.cy });
      const nr = Math.max(1, Math.round(path.circle.r * uniformScale * 100) / 100);
      return {
        ...path,
        circle: { cx: nc.x, cy: nc.y, r: nr },
        d: generateCirclePath(nc.x, nc.y, nr),
        points: generateCirclePerimeterPoints(nc.x, nc.y, nr),
      };
    }
    const { cx, cy, r } = path.circle;
    const cubicD = generateEllipseCubicPath(cx, cy, r, r);
    return {
      ...path,
      type: 'freehand',
      circle: undefined,
      points: (path.points && path.points.length > 0
        ? path.points
        : generateCirclePerimeterPoints(cx, cy, r)
      ).map(mapPoint),
      d: transformSvgPathD(cubicD, mapPoint),
    };
  }

  if (path.points && path.points.length > 0 && path.type !== 'fill_bucket') {
    const nextPoints = path.points.map(mapPoint);
    const isClosed = path.d.trim().endsWith('Z');
    const nextD =
      path.type === 'straight' && nextPoints.length >= 2
        ? generateLinePath(nextPoints[0], nextPoints[nextPoints.length - 1])
        : path.type === 'polyline'
        ? pointsToPolylinePath(nextPoints, isClosed)
        : pointsToSmoothPath(nextPoints, isClosed);
    return {
      ...path,
      points: nextPoints,
      d: nextD,
    };
  }

  return {
    ...path,
    d: transformSvgPathD(path.d, mapPoint),
    points: path.points ? path.points.map(mapPoint) : path.points,
  };
}

/**
 * Transforme géométriquement un VectorPath selon la pose du calque dans le repère 200x200
 * sans appliquer de `<g transform="scale(...)">` SVG, ce qui préserve intégralement
 * l'épaisseur et le rendu isotrope du trait vectoriel.
 */
export function transformVectorPathByPose(
  path: VectorPath,
  pose: Pick<EvaluatedLayerPose, 'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY' | 'pivot'>,
  viewBoxSize = ADVANCED_TIMELINE_VIEWBOX_SIZE
): VectorPath {
  if (!buildLayerSvgTransform(pose, viewBoxSize)) return path;
  const hasRotation = Math.abs(pose.rotation || 0) > 1e-3;
  const sx = Math.abs(pose.scaleX ?? 1);
  const sy = Math.abs(pose.scaleY ?? 1);
  const uniformScale = Math.abs(sx - sy) <= 0.01 ? (sx + sy) / 2 : null;
  return mapVectorPathWithPointFn(
    path,
    (pt) => transformPointByPose(pt, pose, viewBoxSize),
    { hasRotation, uniformScale }
  );
}

export function inverseTransformVectorPathByPose(
  path: VectorPath,
  pose: Pick<EvaluatedLayerPose, 'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY' | 'pivot'>,
  viewBoxSize = ADVANCED_TIMELINE_VIEWBOX_SIZE
): VectorPath {
  if (!buildLayerSvgTransform(pose, viewBoxSize)) return path;
  const hasRotation = Math.abs(pose.rotation || 0) > 1e-3;
  const sx = Math.abs(pose.scaleX ?? 1);
  const sy = Math.abs(pose.scaleY ?? 1);
  const invUniform = Math.abs(sx - sy) <= 0.01 && sx > 1e-4 ? 1 / ((sx + sy) / 2) : null;
  return mapVectorPathWithPointFn(
    path,
    (pt) => inverseTransformPointByPose(pt, pose, viewBoxSize),
    { hasRotation, uniformScale: invUniform }
  );
}

export function cloneLayerKeyframeForPaste(
  source: LayerKeyframe,
  targetTimeSec: number
): LayerKeyframe {
  return createDefaultLayerKeyframe(targetTimeSec, {
    ...source,
    id: undefined,
    timeSec: targetTimeSec,
    pivot: source.pivot ? { ...source.pivot } : { x: 0.5, y: 0.5 },
  });
}

export function upsertLayerKeyframe(params: {
  timeline: StateAdvancedTimeline;
  layerId: string;
  timeSec: number;
  patch: Partial<LayerKeyframe>;
  basePose?: EvaluatedLayerPose;
  originBasePose?: EvaluatedLayerPose;
  baseLayerPaths?: VectorPath[];
  seedStartKeyframe?: boolean;
}): { nextTimeline: StateAdvancedTimeline; keyframeId: string } {
  const norm = normalizeAdvancedTimeline(params.timeline);
  const clampedTime = Math.max(
    0,
    Math.min(norm.durationSec, Math.round(params.timeSec * 1000) / 1000)
  );
  const tracks = norm.tracks.map((tr) => ({
    layerId: tr.layerId,
    keyframes: tr.keyframes.map((k) => ({ ...k, pivot: { ...k.pivot } })),
  }));
  let targetTrack = tracks.find((t) => t.layerId === params.layerId);
  if (!targetTrack) {
    targetTrack = { layerId: params.layerId, keyframes: [] };
    tracks.push(targetTrack);
  }

  // Comportement type Unity : si on ajoute une première clé à t > 0 sur une piste sans clé antérieure,
  // créer automatiquement une clé d'origine à t = 0 conservant les paramètres de base du calque.
  if (
    params.seedStartKeyframe !== false &&
    clampedTime > KEYFRAME_TIME_SNAP_TOLERANCE_SEC &&
    !targetTrack.keyframes.some((k) => k.timeSec < clampedTime - KEYFRAME_TIME_SNAP_TOLERANCE_SEC)
  ) {
    const origin = params.originBasePose || params.basePose;
    const shouldSeedMorph =
      Boolean(params.patch.morphPaths && params.patch.morphPaths.length > 0) &&
      Boolean(params.baseLayerPaths && params.baseLayerPaths.length > 0);
    targetTrack.keyframes.push(
      createDefaultLayerKeyframe(0, {
        x: origin?.x ?? 0,
        y: origin?.y ?? 0,
        rotation: origin?.rotation ?? 0,
        scaleX: origin?.scaleX ?? 1,
        scaleY: origin?.scaleY ?? 1,
        pivot: origin?.pivot ? { ...origin.pivot } : { x: 0.5, y: 0.5 },
        opacity: origin?.opacity ?? 1,
        overrideStrokeColor: origin?.overrideStrokeColor ?? false,
        strokeColor: origin?.strokeColor,
        overrideFillColor: origin?.overrideFillColor ?? false,
        fillColor: origin?.fillColor,
        strokeWidthScale: origin?.strokeWidthScale ?? 1,
        ...(shouldSeedMorph ? { morphPaths: params.baseLayerPaths } : {}),
      })
    );
  }

  const existingIdx = targetTrack.keyframes.findIndex(
    (k) => Math.abs(k.timeSec - clampedTime) <= KEYFRAME_TIME_SNAP_TOLERANCE_SEC
  );
  if (existingIdx >= 0) {
    const prev = targetTrack.keyframes[existingIdx];
    const updated = createDefaultLayerKeyframe(prev.timeSec, {
      ...prev,
      ...params.patch,
      id: prev.id,
      pivot: params.patch.pivot ? { ...params.patch.pivot } : { ...prev.pivot },
    });
    targetTrack.keyframes[existingIdx] = updated;
    return {
      nextTimeline: normalizeAdvancedTimeline({ ...norm, tracks }),
      keyframeId: updated.id,
    };
  }

  const base = params.basePose;
  const created = createDefaultLayerKeyframe(clampedTime, {
    x: base?.x ?? 0,
    y: base?.y ?? 0,
    rotation: base?.rotation ?? 0,
    scaleX: base?.scaleX ?? 1,
    scaleY: base?.scaleY ?? 1,
    pivot: base?.pivot ? { ...base.pivot } : { x: 0.5, y: 0.5 },
    opacity: base?.opacity ?? 1,
    overrideStrokeColor: base?.overrideStrokeColor ?? false,
    strokeColor: base?.strokeColor,
    overrideFillColor: base?.overrideFillColor ?? false,
    fillColor: base?.fillColor,
    strokeWidthScale: base?.strokeWidthScale ?? 1,
    ...params.patch,
  });
  targetTrack.keyframes.push(created);
  targetTrack.keyframes.sort((a, b) => a.timeSec - b.timeSec);
  return {
    nextTimeline: normalizeAdvancedTimeline({ ...norm, tracks }),
    keyframeId: created.id,
  };
}

export function moveLayerKeyframe(params: {
  timeline: StateAdvancedTimeline;
  layerId: string;
  keyframeId: string;
  nextTimeSec: number;
}): StateAdvancedTimeline {
  const norm = normalizeAdvancedTimeline(params.timeline);
  const clampedTime = Math.max(
    0,
    Math.min(norm.durationSec, Math.round(params.nextTimeSec * 1000) / 1000)
  );
  const tracks = norm.tracks.map((tr) => {
    if (tr.layerId !== params.layerId) return tr;
    return {
      ...tr,
      keyframes: tr.keyframes
        .map((kf) => (kf.id === params.keyframeId ? { ...kf, timeSec: clampedTime } : kf))
        .sort((a, b) => a.timeSec - b.timeSec),
    };
  });
  return normalizeAdvancedTimeline({ ...norm, tracks });
}

export function deleteLayerKeyframe(params: {
  timeline: StateAdvancedTimeline;
  layerId: string;
  keyframeId: string;
}): StateAdvancedTimeline {
  const norm = normalizeAdvancedTimeline(params.timeline);
  const tracks = norm.tracks.map((tr) => {
    if (tr.layerId !== params.layerId) return tr;
    return {
      ...tr,
      keyframes: tr.keyframes.filter((kf) => kf.id !== params.keyframeId),
    };
  });
  return normalizeAdvancedTimeline({ ...norm, tracks });
}

export function clearLayerKeyframeMorphPaths(params: {
  timeline: StateAdvancedTimeline;
  layerId: string;
  keyframeId?: string;
  timeSec?: number;
}): StateAdvancedTimeline {
  const norm = normalizeAdvancedTimeline(params.timeline);
  const tracks = norm.tracks.map((tr) => {
    if (tr.layerId !== params.layerId) return tr;
    return {
      ...tr,
      keyframes: tr.keyframes.map((kf) => {
        const matchesId = params.keyframeId ? kf.id === params.keyframeId : false;
        const matchesTime =
          params.timeSec !== undefined
            ? Math.abs(kf.timeSec - params.timeSec) <= KEYFRAME_TIME_SNAP_TOLERANCE_SEC
            : false;
        if (!matchesId && !matchesTime) return kf;
        const { morphPaths: _removed, ...rest } = kf;
        return rest;
      }),
    };
  });
  return normalizeAdvancedTimeline({ ...norm, tracks });
}

export function collectDistinctKeyframeTimes(timeline: StateAdvancedTimeline): number[] {
  const times: number[] = [];
  for (const tr of timeline.tracks || []) {
    for (const kf of tr.keyframes || []) {
      if (!times.some((t) => Math.abs(t - kf.timeSec) <= KEYFRAME_TIME_SNAP_TOLERANCE_SEC)) {
        times.push(kf.timeSec);
      }
    }
  }
  return times.sort((a, b) => a - b);
}

export function createInitialAdvancedTimelineRuntime(
  stateId: string,
  timeline?: StateAdvancedTimeline | null
): AdvancedTimelineRuntimeState {
  const range = resolveTimelineActiveRange(timeline);
  return {
    timeSec: range.startSec,
    isPlaying: timeline ? timeline.autoPlay !== false : false,
    pingPongDir: 1,
    speedMultiplier: timeline?.playbackSpeed ?? 1,
    lastStateId: stateId,
    completedOnce: false,
    drivenOverrideActive: false,
  };
}

export function stepAdvancedTimelinePlayback(params: {
  runtime: AdvancedTimelineRuntimeState;
  timeline: StateAdvancedTimeline;
  currentStateId: string;
  dt: number;
  drivenProgress01?: number | null;
}): AdvancedTimelineRuntimeState {
  const { timeline, currentStateId, dt, drivenProgress01 } = params;
  const { startSec, endSec, span } = resolveTimelineActiveRange(timeline);
  const loopMode: AnimationLoopMode = timeline.loopMode || 'loop';
  const safeDt = Math.max(0, Math.min(dt, 0.1));

  const rt: AdvancedTimelineRuntimeState = { ...params.runtime };
  if (rt.lastStateId !== currentStateId) {
    rt.lastStateId = currentStateId;
    rt.timeSec = startSec;
    rt.pingPongDir = 1;
    rt.isPlaying = timeline.autoPlay !== false;
    rt.speedMultiplier = timeline.playbackSpeed ?? 1;
    rt.completedOnce = false;
    rt.drivenOverrideActive = false;
  }

  if (drivenProgress01 !== null && drivenProgress01 !== undefined && Number.isFinite(drivenProgress01)) {
    rt.drivenOverrideActive = true;
    rt.timeSec = startSec + clampUnit(drivenProgress01) * span;
    return rt;
  }

  rt.drivenOverrideActive = false;
  if (!rt.isPlaying) {
    rt.timeSec = Math.max(startSec, Math.min(endSec, rt.timeSec));
    return rt;
  }

  const speed = Number.isFinite(rt.speedMultiplier) ? rt.speedMultiplier : 1;
  const delta = safeDt * speed;

  if (loopMode === 'ping_pong') {
    let next = rt.timeSec + rt.pingPongDir * delta;
    if (next >= endSec) {
      const overshoot = next - endSec;
      next = Math.max(startSec, endSec - overshoot);
      rt.pingPongDir = -1;
    } else if (next <= startSec) {
      const undershoot = startSec - next;
      next = Math.min(endSec, startSec + undershoot);
      rt.pingPongDir = 1;
    }
    rt.timeSec = next;
  } else if (loopMode === 'once') {
    const next = rt.timeSec + delta;
    if (next >= endSec) {
      rt.timeSec = endSec;
      rt.isPlaying = false;
      rt.completedOnce = true;
    } else if (next <= startSec && delta < 0) {
      rt.timeSec = startSec;
      rt.isPlaying = false;
    } else {
      rt.timeSec = Math.max(startSec, next);
    }
  } else {
    let rel = (rt.timeSec - startSec + delta) % span;
    if (rel < 0) rel += span;
    rt.timeSec = startSec + rel;
  }

  return rt;
}

export function applyAdvancedTimelineRuleControl(params: {
  runtime: AdvancedTimelineRuntimeState;
  timeline: StateAdvancedTimeline;
  currentStateId: string;
  mode: 'set_frame' | 'step_frame' | 'set_progress' | 'reset' | 'play' | 'pause' | 'set_speed';
  frameNumber?: number;
  stepDelta?: number;
  progressPercent?: number;
  loop?: boolean;
  speedMultiplier?: number;
}): AdvancedTimelineRuntimeState {
  const {
    timeline,
    currentStateId,
    mode,
    frameNumber = 1,
    stepDelta = 1,
    progressPercent = 0,
    loop = false,
    speedMultiplier = 1,
  } = params;
  const { startSec, endSec, span } = resolveTimelineActiveRange(timeline);
  const rt: AdvancedTimelineRuntimeState = {
    ...params.runtime,
    lastStateId: currentStateId,
  };

  if (mode === 'play') {
    if (
      (rt.timeSec >= endSec - 1e-3 && timeline.loopMode === 'once') ||
      rt.timeSec < startSec ||
      rt.timeSec > endSec
    ) {
      rt.timeSec = startSec;
    }
    rt.isPlaying = true;
    rt.completedOnce = false;
    return rt;
  }
  if (mode === 'pause') {
    rt.isPlaying = false;
    return rt;
  }
  if (mode === 'set_speed') {
    rt.speedMultiplier = Math.max(0.05, Math.min(10, speedMultiplier));
    return rt;
  }
  if (mode === 'reset') {
    rt.timeSec = startSec;
    rt.pingPongDir = 1;
    rt.completedOnce = false;
    rt.isPlaying = timeline.autoPlay !== false;
    return rt;
  }
  if (mode === 'set_progress') {
    rt.timeSec = startSec + clampUnit(progressPercent / 100) * span;
    rt.isPlaying = false;
    return rt;
  }

  const distinctTimes = collectDistinctKeyframeTimes(timeline);
  if (mode === 'set_frame') {
    if (distinctTimes.length > 0) {
      const idx = Math.max(0, Math.min(distinctTimes.length - 1, Math.round(frameNumber) - 1));
      rt.timeSec = distinctTimes[idx];
    } else {
      rt.timeSec = startSec;
    }
    rt.isPlaying = false;
    return rt;
  }

  // step_frame : naviguer entre les timestamps de keyframes (ou par pas de 10% sur la plage active)
  rt.isPlaying = false;
  if (distinctTimes.length > 0) {
    const delta = Math.round(stepDelta);
    let curIdx = distinctTimes.findIndex((t) => t >= rt.timeSec - KEYFRAME_TIME_SNAP_TOLERANCE_SEC);
    if (curIdx === -1) curIdx = distinctTimes.length - 1;
    let nextIdx = curIdx + delta;
    if (loop) {
      nextIdx = ((nextIdx % distinctTimes.length) + distinctTimes.length) % distinctTimes.length;
    } else {
      nextIdx = Math.max(0, Math.min(distinctTimes.length - 1, nextIdx));
    }
    rt.timeSec = distinctTimes[nextIdx];
  } else {
    const relNext = rt.timeSec - startSec + stepDelta * (span * 0.1);
    rt.timeSec = loop
      ? startSec + (((relNext % span) + span) % span)
      : Math.max(startSec, Math.min(endSec, startSec + relNext));
  }
  return rt;
}

export function resolveDrawingMorphContext(params: {
  isAdvancedTimelineMode: boolean;
  isMorphRedrawMode: boolean;
  autoKeyEnabled: boolean;
  playheadTimeSec: number;
  hasCommitHandler: boolean;
  activePose?: EvaluatedLayerPose;
}): {
  isAutoMorphDrawMode: boolean;
  isMorphPathEditingMode: boolean;
  activeLayerHasAnyMorph: boolean;
  hasExactMorphKey: boolean;
} {
  if (!params.isAdvancedTimelineMode || !params.hasCommitHandler) {
    return {
      isAutoMorphDrawMode: false,
      isMorphPathEditingMode: false,
      activeLayerHasAnyMorph: false,
      hasExactMorphKey: false,
    };
  }
  const activeLayerHasAnyMorph = Boolean(params.activePose?.morphedPaths);
  const hasExactMorphKey = Boolean(params.activePose?.hasMorphKeyframe);
  const isPastOrigin = params.playheadTimeSec > KEYFRAME_TIME_SNAP_TOLERANCE_SEC;
  const canAutoKey = params.autoKeyEnabled || hasExactMorphKey;

  return {
    isAutoMorphDrawMode:
      params.isMorphRedrawMode || (canAutoKey && (isPastOrigin || activeLayerHasAnyMorph)),
    isMorphPathEditingMode:
      params.isMorphRedrawMode || (canAutoKey && activeLayerHasAnyMorph),
    activeLayerHasAnyMorph,
    hasExactMorphKey,
  };
}

