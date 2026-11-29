import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Paintbrush,
  X,
  Film,
  Layers,
  Undo2,
  Redo2,
  RotateCcw,
  Tag,
  Sparkles,
} from 'lucide-react';
import { FlipbookPreviewModal } from './timeline/FlipbookPreviewModal';
import { FlipbookTimelineDock, reorderFramesWithActiveIndex } from './timeline/FlipbookTimelineDock';
import { AdvancedTimelineDock } from './timeline/AdvancedTimelineDock';
import {
  DrawingCanvas,
  OnionStateOption,
  ReferenceGuideOption,
  DrawingCanvasActionsHandle,
  DrawingCanvasHistoryState,
} from './DrawingCanvas';
import {
  VectorPath,
  ColliderType,
  ColliderBounds,
  DrawingLayer,
  AnimationFrame,
  AnimationLoopMode,
  EntityPivot,
  StateAnimationMode,
  StateAdvancedTimeline,
  LayerKeyframe,
  LayerKeyframeEasing,
} from '../types';
import {
  KEYFRAME_TIME_SNAP_TOLERANCE_SEC,
  clearLayerKeyframeMorphPaths,
  cloneLayerKeyframeForPaste,
  createDefaultAdvancedTimeline,
  createInitialAdvancedTimelineRuntime,
  deleteLayerKeyframe,
  evaluateAdvancedTimelineAtTime,
  moveLayerKeyframe,
  normalizeAdvancedTimeline,
  resolveLayerPaths,
  resolveMorphReferencePaths,
  resolveTimelineActiveRange,
  stepAdvancedTimelinePlayback,
  upsertLayerKeyframe,
  EvaluatedLayerPose,
  resolveDefaultLayerPivot,
} from '../utils/physics/advancedTimelineSolver';

interface FullScreenDrawingModalProps {
  mode?: 'edit' | 'create';
  title?: string;
  subtitle?: string;
  entityName?: string;
  onEntityNameChange?: (name: string) => void;
  entityTags?: string;
  onEntityTagsChange?: (tags: string) => void;
  showTagsInput?: boolean;
  saveButtonLabel?: string;
  initialPaths?: VectorPath[];
  initialLayers?: DrawingLayer[];
  initialFrames?: AnimationFrame[];
  initialFrameRate?: number;
  initialAnimationLoop?: AnimationLoopMode;
  initialAnimationMode?: StateAnimationMode;
  initialAdvancedTimeline?: StateAdvancedTimeline;
  enableFlipbook?: boolean;
  initialColliderType?: ColliderType;
  initialColliderBounds?: ColliderBounds;
  isSharedColliderEntity?: boolean;
  isReferenceStateForSharedCollider?: boolean;
  initialOverrideCollider?: boolean;
  onionStates?: OnionStateOption[];
  currentEditingStateName?: string;
  referenceGuide?: ReferenceGuideOption;
  availableReferenceGuides?: ReferenceGuideOption[];
  initialHotspot?: { x: number; y: number };
  isCursorMode?: boolean;
  initialPivot?: EntityPivot;
  enablePivotEditing?: boolean;
  isStatePivotContext?: boolean;
  initialHasStatePivotOverride?: boolean;
  baseEntityPivot?: EntityPivot;
  onSave: (
    paths: VectorPath[],
    dataUrl?: string,
    colliderType?: ColliderType,
    stateName?: string,
    hotspot?: { x: number; y: number },
    layers?: DrawingLayer[],
    colliderBounds?: ColliderBounds,
    overrideCollider?: boolean,
    animationData?: {
      frames?: AnimationFrame[];
      frameRate?: number;
      animationLoop?: AnimationLoopMode;
      animationMode?: StateAnimationMode;
      advancedTimeline?: StateAdvancedTimeline;
    },
    pivotData?: {
      pivot: EntityPivot;
      isStateOverride?: boolean;
    }
  ) => void;
  onClose: () => void;
}

function makeFrameId() {
  return `frame_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

const EMPTY_PATHS: VectorPath[] = [];
const EMPTY_LAYERS: DrawingLayer[] = [];
const EMPTY_ONION_STATES: OnionStateOption[] = [];

export function FullScreenDrawingModal({
  mode = 'edit',
  title,
  subtitle = 'Dessinez votre forme vectorielle en plein écran',
  entityName = '',
  onEntityNameChange,
  entityTags = '',
  onEntityTagsChange,
  showTagsInput = false,
  saveButtonLabel,
  initialPaths = EMPTY_PATHS,
  initialLayers = EMPTY_LAYERS,
  initialFrames,
  initialFrameRate = 8,
  initialAnimationLoop = 'loop',
  initialAnimationMode = 'easy',
  initialAdvancedTimeline,
  enableFlipbook = true,
  initialColliderType = 'box',
  initialColliderBounds,
  isSharedColliderEntity = false,
  isReferenceStateForSharedCollider = false,
  initialOverrideCollider = false,
  onionStates = EMPTY_ONION_STATES,
  currentEditingStateName,
  referenceGuide,
  availableReferenceGuides,
  initialHotspot,
  isCursorMode = false,
  initialPivot,
  enablePivotEditing = true,
  isStatePivotContext = false,
  initialHasStatePivotOverride = false,
  baseEntityPivot,
  onSave,
  onClose,
}: FullScreenDrawingModalProps) {
  const [frames, setFrames] = useState<AnimationFrame[]>(() => {
    if (initialFrames && initialFrames.length > 0) {
      return JSON.parse(JSON.stringify(initialFrames));
    }
    return [
      {
        id: 'frame_1',
        vectorPaths: JSON.parse(JSON.stringify(initialPaths || [])),
        drawingLayers: initialLayers ? JSON.parse(JSON.stringify(initialLayers)) : undefined,
      },
    ];
  });
  const [activeFrameIndex, setActiveFrameIndex] = useState<number>(0);
  const [frameRate, setFrameRate] = useState<number>(Math.max(1, Math.min(24, initialFrameRate || 8)));
  const [animationLoop, setAnimationLoop] = useState<AnimationLoopMode>(initialAnimationLoop || 'loop');
  const [animationMode, setAnimationMode] = useState<StateAnimationMode>(initialAnimationMode || 'easy');
  const [isPlayingPreview, setIsPlayingPreview] = useState<boolean>(false);
  const [previewFrameIndex, setPreviewFrameIndex] = useState<number>(0);

  // État Timeline Avancée (calques animés par keyframes)
  const [advancedTimeline, setAdvancedTimeline] = useState<StateAdvancedTimeline>(() => {
    const baseLayers =
      initialLayers && initialLayers.length > 0
        ? initialLayers
        : [{ id: 'layer-1', name: 'Calque 1', visible: true, locked: false, opacity: 1 }];
    return initialAdvancedTimeline
      ? normalizeAdvancedTimeline(initialAdvancedTimeline)
      : createDefaultAdvancedTimeline(baseLayers);
  });
  const [playheadTimeSec, setPlayheadTimeSec] = useState<number>(0);
  const [autoKeyEnabled, setAutoKeyEnabled] = useState<boolean>(true);
  const [activeLayerId, setActiveLayerId] = useState<string>(
    () => (initialLayers && initialLayers[0]?.id) || 'layer-1'
  );
  const [draftPoseOverride, setDraftPoseOverride] = useState<{
    layerId: string;
    timeSec: number;
    patch: Partial<LayerKeyframe>;
  } | null>(null);

  const [showAnimPivot, setShowAnimPivot] = useState<boolean>(false);
  const [isMorphRedrawMode, setIsMorphRedrawMode] = useState<boolean>(false);
  const [morphReplaceOnStroke, setMorphReplaceOnStroke] = useState<boolean>(true);

  // Historique Undo / Redo chronologique unifié (Canvas + Keyframes Timeline Avancée)
  const [advUndoStack, setAdvUndoStack] = useState<StateAdvancedTimeline[]>([]);
  const [advRedoStack, setAdvRedoStack] = useState<StateAdvancedTimeline[]>([]);
  const [undoSources, setUndoSources] = useState<('canvas' | 'timeline')[]>([]);
  const [redoSources, setRedoSources] = useState<('canvas' | 'timeline')[]>([]);
  const advTimelineRef = useRef<StateAdvancedTimeline>(advancedTimeline);
  advTimelineRef.current = advancedTimeline;
  const advUndoStackRef = useRef<StateAdvancedTimeline[]>(advUndoStack);
  advUndoStackRef.current = advUndoStack;
  const advRedoStackRef = useRef<StateAdvancedTimeline[]>(advRedoStack);
  advRedoStackRef.current = advRedoStack;
  const undoSourcesRef = useRef<('canvas' | 'timeline')[]>(undoSources);
  undoSourcesRef.current = undoSources;
  const redoSourcesRef = useRef<('canvas' | 'timeline')[]>(redoSources);
  redoSourcesRef.current = redoSources;
  const animationModeRef = useRef<StateAnimationMode>(animationMode);
  animationModeRef.current = animationMode;

  const commitAdvancedTimeline = useCallback(
    (next: StateAdvancedTimeline, recordHistory = true) => {
      const normalized = normalizeAdvancedTimeline(next);
      if (recordHistory) {
        const nextUndo = [...advUndoStackRef.current.slice(-39), advTimelineRef.current];
        advUndoStackRef.current = nextUndo;
        setAdvUndoStack(nextUndo);
        advRedoStackRef.current = [];
        setAdvRedoStack([]);

        const nextSources: ('canvas' | 'timeline')[] = [...undoSourcesRef.current.slice(-59), 'timeline'];
        undoSourcesRef.current = nextSources;
        setUndoSources(nextSources);
        redoSourcesRef.current = [];
        setRedoSources([]);
      }
      advTimelineRef.current = normalized;
      setAdvancedTimeline(normalized);
    },
    []
  );

  const [currentDataUrl, setCurrentDataUrl] = useState<string | undefined>(undefined);
  const [currentColliderType, setCurrentColliderType] = useState<ColliderType>(
    initialColliderBounds?.shape || initialColliderType
  );
  const [currentColliderBounds, setCurrentColliderBounds] = useState<ColliderBounds | undefined>(
    initialColliderBounds
  );
  const [currentOverrideCollider, setCurrentOverrideCollider] = useState<boolean>(
    initialOverrideCollider
  );
  const [currentHotspot, setCurrentHotspot] = useState<{ x: number; y: number }>(
    initialHotspot || referenceGuide?.hotspot || { x: 75, y: 25 }
  );
  const [currentPivot, setCurrentPivot] = useState<EntityPivot>(
    initialPivot || baseEntityPivot || { x: 0.5, y: 0.5 }
  );
  const [currentHasStatePivotOverride, setCurrentHasStatePivotOverride] = useState<boolean>(
    initialHasStatePivotOverride
  );
  const [stateName, setStateName] = useState<string>(currentEditingStateName || 'Normal');
  const [isEditingName, setIsEditingName] = useState(false);

  const canvasActionsRef = useRef<DrawingCanvasActionsHandle | null>(null);
  const [historyState, setHistoryState] = useState<DrawingCanvasHistoryState>({
    canUndo: false,
    canRedo: false,
    pathCount: initialPaths.length,
    onionEnabled: false,
    hasOnion: false,
  });
  const historyStateRef = useRef<DrawingCanvasHistoryState>(historyState);
  historyStateRef.current = historyState;
  const handleHistoryStateChange = useCallback((st: DrawingCanvasHistoryState) => {
    historyStateRef.current = st;
    setHistoryState(st);
  }, []);

  const handleCanvasHistoryPush = useCallback(() => {
    const nextSources: ('canvas' | 'timeline')[] = [...undoSourcesRef.current.slice(-59), 'canvas'];
    undoSourcesRef.current = nextSources;
    setUndoSources(nextSources);
    redoSourcesRef.current = [];
    setRedoSources([]);
  }, []);

  const frameCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const safeActiveIdx =
    animationMode === 'advanced' ? 0 : Math.max(0, Math.min(activeFrameIndex, frames.length - 1));
  const activeFrame = frames[safeActiveIdx] || frames[0];
  const framesRef = useRef<AnimationFrame[]>(frames);
  framesRef.current = frames;
  const activeFrameIdRef = useRef<string>(activeFrame?.id || 'frame_1');
  activeFrameIdRef.current = activeFrame?.id || 'frame_1';

  const activeLayersList: DrawingLayer[] = useMemo(() => {
    const l = activeFrame?.drawingLayers;
    return l && l.length > 0
      ? l
      : [{ id: 'layer-1', name: 'Calque 1', visible: true, locked: false, opacity: 1 }];
  }, [activeFrame?.drawingLayers]);

  // Assurer que activeLayerId pointe toujours vers un calque existant
  useEffect(() => {
    if (!activeLayersList.some((l) => l.id === activeLayerId)) {
      setActiveLayerId(activeLayersList[0]?.id || 'layer-1');
    }
  }, [activeLayersList, activeLayerId]);

  // Poses évaluées de la Timeline Avancée + surcharge de drag en temps réel
  const evaluatedAdvancedPoses = useMemo<Record<string, EvaluatedLayerPose> | null>(() => {
    if (!enableFlipbook || animationMode !== 'advanced') return null;
    const base = evaluateAdvancedTimelineAtTime({
      timeline: advancedTimeline,
      layers: activeLayersList,
      paths: activeFrame?.vectorPaths,
      timeSec: playheadTimeSec,
    });
    if (
      draftPoseOverride &&
      Math.abs(draftPoseOverride.timeSec - playheadTimeSec) <= KEYFRAME_TIME_SNAP_TOLERANCE_SEC
    ) {
      const target = base[draftPoseOverride.layerId];
      if (target) {
        base[draftPoseOverride.layerId] = {
          ...target,
          ...draftPoseOverride.patch,
          pivot: draftPoseOverride.patch.pivot
            ? { ...draftPoseOverride.patch.pivot }
            : target.pivot,
        };
      }
    }
    return base;
  }, [
    enableFlipbook,
    animationMode,
    advancedTimeline,
    activeLayersList,
    activeFrame?.vectorPaths,
    playheadTimeSec,
    draftPoseOverride,
  ]);

  const activeKeyframeEasing = useMemo(() => {
    const tr = advancedTimeline.tracks.find((t) => t.layerId === activeLayerId);
    if (!tr || tr.keyframes.length === 0) return undefined;
    const exact = tr.keyframes.find(
      (k) => Math.abs(k.timeSec - playheadTimeSec) <= KEYFRAME_TIME_SNAP_TOLERANCE_SEC
    );
    if (exact) return exact.easing;
    const prev = [...tr.keyframes]
      .filter((k) => k.timeSec <= playheadTimeSec)
      .sort((a, b) => b.timeSec - a.timeSec)[0];
    return prev?.easing;
  }, [advancedTimeline.tracks, activeLayerId, playheadTimeSec]);

  const activeMorphReferencePaths = useMemo(() => {
    if (!enableFlipbook || animationMode !== 'advanced' || !isMorphRedrawMode) return undefined;
    return resolveMorphReferencePaths({
      timeline: advancedTimeline,
      layerId: activeLayerId,
      basePaths: activeFrame?.vectorPaths,
      layers: activeLayersList,
      timeSec: playheadTimeSec,
    });
  }, [
    enableFlipbook,
    animationMode,
    isMorphRedrawMode,
    advancedTimeline,
    activeLayerId,
    activeFrame?.vectorPaths,
    activeLayersList,
    playheadTimeSec,
  ]);

  // Auto-scroll la carte active dans la timeline Easy
  useEffect(() => {
    if (!enableFlipbook || animationMode !== 'easy') return;
    const el = frameCardRefs.current[activeFrame?.id];
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [activeFrame?.id, enableFlipbook, animationMode]);

  // Raccourcis navigation rapide entre frames (Alt+Flèche gauche/droite) en mode Easy
  useEffect(() => {
    if (!enableFlipbook || animationMode !== 'easy') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsPlayingPreview(false);
        setActiveFrameIndex((i) => Math.max(0, i - 1));
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        setIsPlayingPreview(false);
        setActiveFrameIndex((i) => Math.min(frames.length - 1, i + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enableFlipbook, animationMode, frames.length]);

  // Lecture aperçu du Flipbook en direct (mode Easy)
  useEffect(() => {
    if (animationMode !== 'easy' || !isPlayingPreview || frames.length <= 1) return;
    let idx = safeActiveIdx;
    let dir: 1 | -1 = 1;
    setPreviewFrameIndex(idx);

    const intervalMs = Math.max(35, Math.round(1000 / Math.max(1, frameRate)));
    const timer = window.setInterval(() => {
      if (animationLoop === 'ping_pong') {
        let next = idx + dir;
        if (next >= frames.length) {
          dir = -1;
          next = Math.max(0, frames.length - 2);
        } else if (next < 0) {
          dir = 1;
          next = Math.min(frames.length - 1, 1);
        }
        idx = next;
        setPreviewFrameIndex(idx);
      } else if (animationLoop === 'once') {
        if (idx + 1 >= frames.length) {
          setIsPlayingPreview(false);
          return;
        }
        idx = idx + 1;
        setPreviewFrameIndex(idx);
      } else {
        idx = (idx + 1) % frames.length;
        setPreviewFrameIndex(idx);
      }
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [animationMode, isPlayingPreview, frames.length, frameRate, animationLoop, safeActiveIdx]);

  // Lecture aperçu continue sur canvas principal (mode Timeline Avancée)
  useEffect(() => {
    if (animationMode !== 'advanced' || !isPlayingPreview) return;
    const range = resolveTimelineActiveRange(advancedTimeline);
    let rt = createInitialAdvancedTimelineRuntime('preview', {
      ...advancedTimeline,
      autoPlay: true,
    });
    rt.timeSec =
      playheadTimeSec < range.startSec ||
      playheadTimeSec > range.endSec ||
      (playheadTimeSec >= range.endSec - 1e-3 && advancedTimeline.loopMode === 'once')
        ? range.startSec
        : playheadTimeSec;
    rt.isPlaying = true;
    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.08, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      rt = stepAdvancedTimelinePlayback({
        runtime: rt,
        timeline: advTimelineRef.current,
        currentStateId: 'preview',
        dt,
      });
      setPlayheadTimeSec(Math.round(rt.timeSec * 1000) / 1000);
      if (!rt.isPlaying) {
        setIsPlayingPreview(false);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [animationMode, isPlayingPreview]);

  const handleVectorChange = useCallback((paths: VectorPath[], dataUrl?: string) => {
    const targetFrameId = activeFrameIdRef.current;
    setFrames((prev) =>
      prev.map((f) => (f.id === targetFrameId ? { ...f, vectorPaths: paths } : f))
    );
    if (dataUrl && framesRef.current[0]?.id === targetFrameId) {
      setCurrentDataUrl(dataUrl);
    }
  }, []);

  const handleLayersChange = useCallback((layers: DrawingLayer[]) => {
    const targetFrameId = activeFrameIdRef.current;
    setFrames((prev) =>
      prev.map((f) => (f.id === targetFrameId ? { ...f, drawingLayers: layers } : f))
    );
  }, []);

  // Handlers Timeline Avancée
  const handleSwitchAnimationMode = (nextMode: StateAnimationMode) => {
    if (nextMode === animationMode) return;
    setIsPlayingPreview(false);
    setDraftPoseOverride(null);
    setIsMorphRedrawMode(false);
    if (nextMode === 'advanced') {
      setActiveFrameIndex(0);
      setPlayheadTimeSec(0);
      const existingTracks = new Set(advancedTimeline.tracks.map((t) => t.layerId));
      const baseLayers = frames[0]?.drawingLayers || activeLayersList;
      const missingTracks = baseLayers
        .filter((l) => !existingTracks.has(l.id))
        .map((l) => ({ layerId: l.id, keyframes: [] }));
      if (missingTracks.length > 0) {
        commitAdvancedTimeline(
          {
            ...advancedTimeline,
            tracks: [...advancedTimeline.tracks, ...missingTracks],
          },
          false
        );
      }
    }
    setAnimationMode(nextMode);
  };

  const resolveOriginLayerBasePose = useCallback(
    (layerId: string): EvaluatedLayerPose => {
      const baseFrame = framesRef.current[0] || activeFrame;
      const baseLayers = baseFrame?.drawingLayers || activeLayersList;
      const layer = baseLayers.find((l) => l.id === layerId);
      const defaultPivot = resolveDefaultLayerPivot(
        baseFrame?.vectorPaths,
        layerId,
        baseLayers
      );
      return {
        x: 0,
        y: 0,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        pivot: defaultPivot,
        opacity: layer?.opacity ?? 1,
        overrideStrokeColor: false,
        overrideFillColor: false,
        strokeWidthScale: 1,
        hasKeyframes: false,
      };
    },
    [activeFrame, activeLayersList]
  );

  const handleLayerPoseChange = (
    layerId: string,
    patch: Partial<LayerKeyframe>,
    commitHistory: boolean
  ) => {
    setIsPlayingPreview(false);
    const currentPose = evaluatedAdvancedPoses?.[layerId];
    if (!commitHistory) {
      setDraftPoseOverride((prev) => ({
        layerId,
        timeSec: playheadTimeSec,
        patch: {
          ...(prev && prev.layerId === layerId ? prev.patch : {}),
          ...patch,
        },
      }));
      return;
    }

    const mergedPatch: Partial<LayerKeyframe> = {
      ...(draftPoseOverride && draftPoseOverride.layerId === layerId ? draftPoseOverride.patch : {}),
      ...patch,
    };
    const existingTrack = advTimelineRef.current.tracks.find((t) => t.layerId === layerId);
    const hasExactKey = Boolean(
      existingTrack?.keyframes.some(
        (k) => Math.abs(k.timeSec - playheadTimeSec) <= KEYFRAME_TIME_SNAP_TOLERANCE_SEC
      )
    );

    if (autoKeyEnabled || hasExactKey) {
      setDraftPoseOverride(null);
      const { nextTimeline } = upsertLayerKeyframe({
        timeline: advTimelineRef.current,
        layerId,
        timeSec: playheadTimeSec,
        patch: mergedPatch,
        basePose: currentPose,
        originBasePose: resolveOriginLayerBasePose(layerId),
      });
      commitAdvancedTimeline(nextTimeline, true);
    } else {
      setDraftPoseOverride({
        layerId,
        timeSec: playheadTimeSec,
        patch: mergedPatch,
      });
    }
  };

  const handleUpsertKeyframe = (layerId: string, timeSec = playheadTimeSec) => {
    setIsPlayingPreview(false);
    const currentPose = evaluatedAdvancedPoses?.[layerId];
    const draftPatch =
      draftPoseOverride && draftPoseOverride.layerId === layerId ? draftPoseOverride.patch : {};
    setDraftPoseOverride(null);
    const { nextTimeline } = upsertLayerKeyframe({
      timeline: advTimelineRef.current,
      layerId,
      timeSec,
      patch: draftPatch,
      basePose: currentPose,
      originBasePose: resolveOriginLayerBasePose(layerId),
    });
    commitAdvancedTimeline(nextTimeline, true);
  };

  const handleDeleteKeyframe = (layerId: string, keyframeId: string) => {
    setIsPlayingPreview(false);
    setDraftPoseOverride(null);
    const nextTimeline = deleteLayerKeyframe({
      timeline: advTimelineRef.current,
      layerId,
      keyframeId,
    });
    commitAdvancedTimeline(nextTimeline, true);
  };

  const handleDeleteActiveLayerKeyframe = (layerId: string) => {
    const tr = advTimelineRef.current.tracks.find((t) => t.layerId === layerId);
    const exact = tr?.keyframes.find(
      (k) => Math.abs(k.timeSec - playheadTimeSec) <= KEYFRAME_TIME_SNAP_TOLERANCE_SEC
    );
    if (exact) {
      handleDeleteKeyframe(layerId, exact.id);
    }
  };

  const handleMoveKeyframe = (
    layerId: string,
    keyframeId: string,
    nextTimeSec: number,
    commitHistory: boolean
  ) => {
    setIsPlayingPreview(false);
    const nextTimeline = moveLayerKeyframe({
      timeline: advTimelineRef.current,
      layerId,
      keyframeId,
      nextTimeSec,
    });
    commitAdvancedTimeline(nextTimeline, commitHistory);
  };

  const handleUpdateKeyframeEasing = (
    layerId: string,
    keyframeId: string,
    easing: LayerKeyframeEasing
  ) => {
    setIsPlayingPreview(false);
    const nextTimeline: StateAdvancedTimeline = {
      ...advTimelineRef.current,
      tracks: advTimelineRef.current.tracks.map((tr) =>
        tr.layerId !== layerId
          ? tr
          : {
              ...tr,
              keyframes: tr.keyframes.map((kf) =>
                kf.id === keyframeId ? { ...kf, easing } : kf
              ),
            }
      ),
    };
    commitAdvancedTimeline(nextTimeline, true);
  };

  const handlePasteKeyframe = (
    layerId: string,
    timeSec: number,
    sourceKf: LayerKeyframe
  ) => {
    setIsPlayingPreview(false);
    setDraftPoseOverride(null);
    const cloned = cloneLayerKeyframeForPaste(sourceKf, timeSec);
    const { id: _ignoredId, timeSec: _ignoredTime, ...patch } = cloned;
    const { nextTimeline } = upsertLayerKeyframe({
      timeline: advTimelineRef.current,
      layerId,
      timeSec,
      patch,
      originBasePose: resolveOriginLayerBasePose(layerId),
    });
    commitAdvancedTimeline(nextTimeline, true);
  };

  const handleResetLayerPose = (layerId: string) => {
    const defaultPivot = resolveDefaultLayerPivot(
      activeFrame?.vectorPaths,
      layerId,
      activeLayersList
    );
    handleLayerPoseChange(
      layerId,
      {
        x: 0,
        y: 0,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        pivot: defaultPivot,
        opacity: 1,
        overrideStrokeColor: false,
        overrideFillColor: false,
        strokeWidthScale: 1,
      },
      true
    );
  };

  const handleCommitLayerMorphPaths = useCallback(
    (layerId: string, timeSec: number, nextMorphPaths: VectorPath[] | undefined) => {
      setIsPlayingPreview(false);
      setDraftPoseOverride(null);
      if (nextMorphPaths && nextMorphPaths.length > 0) {
        const currentFrame = framesRef.current[0] || activeFrame;
        const baseLayers = currentFrame?.drawingLayers || activeLayersList;
        const baseLayerPaths = resolveLayerPaths(
          currentFrame?.vectorPaths,
          layerId,
          baseLayers
        );
        const currentPose = evaluatedAdvancedPoses?.[layerId];
        const { nextTimeline } = upsertLayerKeyframe({
          timeline: advTimelineRef.current,
          layerId,
          timeSec,
          patch: { morphPaths: nextMorphPaths },
          basePose: currentPose,
          originBasePose: resolveOriginLayerBasePose(layerId),
          baseLayerPaths,
        });
        commitAdvancedTimeline(nextTimeline, true);
      } else {
        const nextTimeline = clearLayerKeyframeMorphPaths({
          timeline: advTimelineRef.current,
          layerId,
          timeSec,
        });
        commitAdvancedTimeline(nextTimeline, true);
      }
    },
    [activeFrame, activeLayersList, evaluatedAdvancedPoses, commitAdvancedTimeline, resolveOriginLayerBasePose]
  );

  const handleStartMorphRedrawFromTimeline = useCallback((layerId: string, timeSec: number) => {
    setIsPlayingPreview(false);
    setDraftPoseOverride(null);
    setActiveLayerId(layerId);
    setPlayheadTimeSec(timeSec);
    setIsMorphRedrawMode(true);
  }, []);

  const handleClearMorphKeyframeById = useCallback(
    (layerId: string, keyframeId: string) => {
      setIsPlayingPreview(false);
      setDraftPoseOverride(null);
      const nextTimeline = clearLayerKeyframeMorphPaths({
        timeline: advTimelineRef.current,
        layerId,
        keyframeId,
      });
      commitAdvancedTimeline(nextTimeline, true);
    },
    [commitAdvancedTimeline]
  );

  const handleToggleLayerVisibilityFromTimeline = (layerId: string) => {
    const baseFrame = framesRef.current[0];
    if (!baseFrame) return;
    const baseLayers = baseFrame.drawingLayers || activeLayersList;
    const updated = baseLayers.map((l) => (l.id === layerId ? { ...l, visible: !l.visible } : l));
    setFrames((prev) =>
      prev.map((f, idx) => (idx === 0 ? { ...f, drawingLayers: updated } : f))
    );
  };

  // Pelure d'oignon automatique de la frame précédente combinée avec les autres états
  const combinedOnionStates = useMemo<OnionStateOption[]>(() => {
    if (!enableFlipbook || animationMode !== 'easy' || safeActiveIdx === 0) return onionStates;
    const prevFrame = frames[safeActiveIdx - 1];
    if (!prevFrame || !prevFrame.vectorPaths || prevFrame.vectorPaths.length === 0) {
      return onionStates;
    }
    return [
      {
        id: '__prev_frame__',
        name: `Frame #${safeActiveIdx} (précédente)`,
        vectorPaths: prevFrame.vectorPaths,
      },
      ...onionStates,
    ];
  }, [enableFlipbook, animationMode, safeActiveIdx, frames, onionStates]);

  const handleAddEmptyFrame = () => {
    setIsPlayingPreview(false);
    const baseLayers = activeFrame?.drawingLayers
      ? JSON.parse(JSON.stringify(activeFrame.drawingLayers))
      : undefined;
    const newFrame: AnimationFrame = {
      id: makeFrameId(),
      vectorPaths: [],
      drawingLayers: baseLayers,
    };
    const insertAt = safeActiveIdx + 1;
    setFrames((prev) => {
      const next = [...prev];
      next.splice(insertAt, 0, newFrame);
      return next;
    });
    setActiveFrameIndex(insertAt);
  };

  const handleDuplicateFrame = (sourceIdx = safeActiveIdx) => {
    setIsPlayingPreview(false);
    const sourceFrame = frames[sourceIdx] || activeFrame;
    const cloned: AnimationFrame = {
      id: makeFrameId(),
      vectorPaths: JSON.parse(JSON.stringify(sourceFrame?.vectorPaths || [])),
      drawingLayers: sourceFrame?.drawingLayers
        ? JSON.parse(JSON.stringify(sourceFrame.drawingLayers))
        : undefined,
    };
    const insertAt = sourceIdx + 1;
    setFrames((prev) => {
      const next = [...prev];
      next.splice(insertAt, 0, cloned);
      return next;
    });
    setActiveFrameIndex(insertAt);
  };

  const handleDeleteFrame = (idxToDelete: number) => {
    if (frames.length <= 1) return;
    setIsPlayingPreview(false);
    setFrames((prev) => prev.filter((_, i) => i !== idxToDelete));
    if (safeActiveIdx >= frames.length - 1) {
      setActiveFrameIndex(Math.max(0, frames.length - 2));
    } else if (idxToDelete < safeActiveIdx) {
      setActiveFrameIndex(Math.max(0, safeActiveIdx - 1));
    }
  };

  const handleMoveFrame = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= frames.length) return;
    handleReorderFrame(idx, target);
  };

  const handleReorderFrame = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= frames.length ||
      toIdx >= frames.length
    ) {
      return;
    }
    setIsPlayingPreview(false);
    const result = reorderFramesWithActiveIndex(frames, fromIdx, toIdx, safeActiveIdx);
    setFrames(result.frames);
    setActiveFrameIndex(result.activeIndex);
  };

  const handleTopUndo = useCallback(() => {
    const sources = undoSourcesRef.current;
    const topSource = sources[sources.length - 1];
    const isAdv = animationModeRef.current === 'advanced';
    const hasAdvUndo = isAdv && advUndoStackRef.current.length > 0;
    const hasCanvasUndo = historyStateRef.current.canUndo;

    if ((topSource === 'timeline' && hasAdvUndo) || (!hasCanvasUndo && hasAdvUndo)) {
      const prev = advUndoStackRef.current[advUndoStackRef.current.length - 1];
      const nextUndo = advUndoStackRef.current.slice(0, -1);
      const nextRedo = [...advRedoStackRef.current, advTimelineRef.current];
      advUndoStackRef.current = nextUndo;
      advRedoStackRef.current = nextRedo;
      setAdvUndoStack(nextUndo);
      setAdvRedoStack(nextRedo);
      advTimelineRef.current = prev;
      setAdvancedTimeline(prev);
      setDraftPoseOverride(null);

      const nextSources = topSource === 'timeline' ? sources.slice(0, -1) : sources;
      undoSourcesRef.current = nextSources;
      setUndoSources(nextSources);
      const nextRedoSources: ('canvas' | 'timeline')[] = [...redoSourcesRef.current, 'timeline'];
      redoSourcesRef.current = nextRedoSources;
      setRedoSources(nextRedoSources);
      return;
    }

    if (hasCanvasUndo) {
      canvasActionsRef.current?.undo();
      if (topSource === 'canvas') {
        const nextSources = sources.slice(0, -1);
        undoSourcesRef.current = nextSources;
        setUndoSources(nextSources);
      }
      const nextRedoSources: ('canvas' | 'timeline')[] = [...redoSourcesRef.current, 'canvas'];
      redoSourcesRef.current = nextRedoSources;
      setRedoSources(nextRedoSources);
    }
  }, []);

  const handleTopRedo = useCallback(() => {
    const sources = redoSourcesRef.current;
    const topSource = sources[sources.length - 1];
    const isAdv = animationModeRef.current === 'advanced';
    const hasAdvRedo = isAdv && advRedoStackRef.current.length > 0;
    const hasCanvasRedo = historyStateRef.current.canRedo;

    if ((topSource === 'timeline' && hasAdvRedo) || (!hasCanvasRedo && hasAdvRedo)) {
      const next = advRedoStackRef.current[advRedoStackRef.current.length - 1];
      const nextRedo = advRedoStackRef.current.slice(0, -1);
      const nextUndo = [...advUndoStackRef.current, advTimelineRef.current];
      advRedoStackRef.current = nextRedo;
      advUndoStackRef.current = nextUndo;
      setAdvRedoStack(nextRedo);
      setAdvUndoStack(nextUndo);
      advTimelineRef.current = next;
      setAdvancedTimeline(next);
      setDraftPoseOverride(null);

      const nextSources = topSource === 'timeline' ? sources.slice(0, -1) : sources;
      redoSourcesRef.current = nextSources;
      setRedoSources(nextSources);
      const nextUndoSources: ('canvas' | 'timeline')[] = [...undoSourcesRef.current, 'timeline'];
      undoSourcesRef.current = nextUndoSources;
      setUndoSources(nextUndoSources);
      return;
    }

    if (hasCanvasRedo) {
      canvasActionsRef.current?.redo();
      if (topSource === 'canvas') {
        const nextSources = sources.slice(0, -1);
        redoSourcesRef.current = nextSources;
        setRedoSources(nextSources);
      }
      const nextUndoSources: ('canvas' | 'timeline')[] = [...undoSourcesRef.current, 'canvas'];
      undoSourcesRef.current = nextUndoSources;
      setUndoSources(nextUndoSources);
    }
  }, []);

  const canTopUndo =
    historyState.canUndo || (animationMode === 'advanced' && advUndoStack.length > 0);
  const canTopRedo =
    historyState.canRedo || (animationMode === 'advanced' && advRedoStack.length > 0);

  const handleSaveClick = () => {
    const primaryFrame = frames[0] || activeFrame;
    const primaryPaths = primaryFrame?.vectorPaths || [];
    const primaryLayers = primaryFrame?.drawingLayers;
    const hasAdvKeys = advancedTimeline.tracks.some((t) => t.keyframes.length > 0);
    onSave(
      primaryPaths,
      currentDataUrl,
      currentColliderType,
      stateName.trim() || undefined,
      currentHotspot,
      primaryLayers,
      currentColliderBounds,
      currentOverrideCollider,
      enableFlipbook
        ? {
            frames: frames.length > 1 ? frames : undefined,
            frameRate,
            animationLoop,
            animationMode,
            advancedTimeline:
              animationMode === 'advanced' || hasAdvKeys
                ? normalizeAdvancedTimeline(advancedTimeline)
                : undefined,
          }
        : undefined,
      enablePivotEditing && !isCursorMode
        ? {
            pivot: currentPivot,
            isStateOverride: isStatePivotContext ? currentHasStatePivotOverride : undefined,
          }
        : undefined
    );
  };

  const isCreateMode = mode === 'create';
  const resolvedSaveLabel =
    saveButtonLabel || (isCreateMode ? 'Ajouter à la scène' : 'Enregistrer le dessin');
  const totalAdvKeys = useMemo(
    () => advancedTimeline.tracks.reduce((sum, tr) => sum + tr.keyframes.length, 0),
    [advancedTimeline.tracks]
  );

  return createPortal(
    <div
      data-modal-open="true"
      className="fixed inset-0 z-[10050] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center px-3 sm:px-6 pt-[76px] pb-4 overflow-hidden select-none"
      style={{ isolation: 'isolate' }}
    >
      <div className="bg-[#f8fafc] w-full h-full rounded-3xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Top Studio Bar Unifiée */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-2.5 border-b border-slate-200 bg-white shrink-0 gap-3 flex-wrap">
          {/* Gauche : Titre / Nom Entité ou État */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="p-2 bg-indigo-100 text-indigo-700 rounded-2xl shrink-0">
              <Paintbrush className="w-5 h-5" />
            </div>

            {isCreateMode ? (
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="font-bold text-slate-800 text-sm tracking-tight shrink-0 hidden md:inline">
                  Atelier de Dessin
                </span>
                <span className="text-slate-300 hidden md:inline">|</span>
                <div className="flex-1 max-w-xs">
                  <input
                    type="text"
                    value={entityName}
                    onChange={(e) => onEntityNameChange?.(e.target.value)}
                    placeholder="Nom de l'objet (ex: Personnage, Étoile...)"
                    className="w-full bg-slate-50 border border-slate-300 focus:bg-white focus:border-indigo-500 rounded-xl px-3 py-1.5 text-xs text-slate-800 font-semibold focus:ring-2 focus:ring-indigo-100 outline-none transition-all shadow-2xs"
                  />
                </div>
                {showTagsInput && (
                  <div className="hidden sm:flex items-center gap-1 max-w-[180px]">
                    <Tag className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      value={entityTags}
                      onChange={(e) => onEntityTagsChange?.(e.target.value)}
                      placeholder="Tags (ex: #joueur)"
                      className="w-full bg-slate-50 border border-slate-200 focus:bg-white rounded-xl px-2.5 py-1.5 text-xs text-slate-700 outline-none"
                    />
                  </div>
                )}
                {enableFlipbook && animationMode === 'easy' && frames.length > 1 && (
                  <span className="text-[11px] font-mono tabular-nums font-bold text-violet-700 bg-violet-100 border border-violet-200 px-2 py-0.5 rounded-lg flex items-center gap-1 shrink-0">
                    <Film className="w-3 h-3" />
                    F{safeActiveIdx + 1}/{frames.length}
                  </span>
                )}
                {enableFlipbook && animationMode === 'advanced' && (
                  <span className="text-[11px] font-mono tabular-nums font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-lg flex items-center gap-1 shrink-0">
                    <Layers className="w-3 h-3" />
                    {totalAdvKeys} clé{totalAdvKeys > 1 ? 's' : ''} · {advancedTimeline.durationSec.toFixed(1)}s
                  </span>
                )}
              </div>
            ) : (
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-slate-500">
                    {title || 'Atelier de Dessin •'}
                  </span>
                  {isEditingName ? (
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-bold text-slate-700">État :</span>
                      <input
                        type="text"
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        onBlur={() => setIsEditingName(false)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') setIsEditingName(false);
                        }}
                        autoFocus
                        className="px-2 py-0.5 text-sm font-bold text-slate-900 bg-white border border-indigo-500 rounded-lg shadow-2xs outline-none"
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsEditingName(true)}
                      className="flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100/80 border border-indigo-200 text-indigo-900 text-sm font-bold transition-all cursor-pointer group"
                      title="Cliquer pour renommer cet état"
                    >
                      <span>État : {stateName}</span>
                      <span className="text-[10px] text-indigo-500 opacity-60 group-hover:opacity-100 underline decoration-dotted">
                        (renommer)
                      </span>
                    </button>
                  )}
                  {enableFlipbook && animationMode === 'easy' && frames.length > 1 && (
                    <span className="text-[11px] font-mono tabular-nums font-bold text-violet-700 bg-violet-100 border border-violet-200 px-2 py-0.5 rounded-lg flex items-center gap-1">
                      <Film className="w-3 h-3" />
                      Frame {safeActiveIdx + 1}/{frames.length}
                    </span>
                  )}
                  {enableFlipbook && animationMode === 'advanced' && (
                    <span className="text-[11px] font-mono tabular-nums font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-lg flex items-center gap-1">
                      <Layers className="w-3 h-3" />
                      Timeline · {totalAdvKeys} clé{totalAdvKeys > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                {subtitle && <p className="text-[11px] text-slate-500 mt-0.5 truncate">{subtitle}</p>}
              </div>
            )}
          </div>

          {/* Centre : Annuler / Rétablir / Tout effacer toujours visibles en haut */}
          <div className="flex items-center gap-1.5 bg-slate-100/80 p-1 rounded-xl border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={handleTopUndo}
              disabled={!canTopUndo}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow-2xs"
              title="Annuler la dernière modification"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Annuler</span>
            </button>
            <button
              type="button"
              onClick={handleTopRedo}
              disabled={!canTopRedo}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow-2xs"
              title="Rétablir la modification annulée"
            >
              <Redo2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Rétablir</span>
            </button>
            <button
              type="button"
              onClick={() => canvasActionsRef.current?.clear()}
              disabled={historyState.pathCount === 0}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
              title="Vider le dessin actif"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Vider</span>
            </button>
          </div>

          {/* Droite : Valider / Fermer */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            >
              Fermer
            </button>
            <button
              type="button"
              onClick={handleSaveClick}
              className="px-4 sm:px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
            >
              {isCreateMode ? <Sparkles className="w-4 h-4" /> : <Check className="w-4 h-4" />}
              <span>{resolvedSaveLabel}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              title="Fermer sans enregistrer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Full-screen Canvas Body */}
        <div className="flex-1 p-3 sm:p-4 overflow-hidden bg-slate-100/60 flex items-center justify-center relative min-h-0">
          <DrawingCanvas
            frameSyncKey={activeFrame.id}
            initialPaths={activeFrame.vectorPaths}
            initialLayers={activeFrame.drawingLayers}
            onLayersChange={handleLayersChange}
            initialColliderType={initialColliderType}
            initialColliderBounds={initialColliderBounds}
            isSharedColliderEntity={isSharedColliderEntity}
            isReferenceStateForSharedCollider={isReferenceStateForSharedCollider}
            initialOverrideCollider={initialOverrideCollider}
            onOverrideColliderChange={(ovr) => setCurrentOverrideCollider(ovr)}
            initialStrokeColor="#000000"
            onionStates={combinedOnionStates}
            currentEditingStateName={isCreateMode ? entityName || 'Nouvel objet' : stateName}
            onVectorChange={handleVectorChange}
            onColliderChange={(type, bounds) => {
              setCurrentColliderType(type);
              setCurrentColliderBounds(bounds);
            }}
            referenceGuide={referenceGuide}
            availableReferenceGuides={availableReferenceGuides}
            initialHotspot={currentHotspot}
            onHotspotChange={(pos) => setCurrentHotspot(pos)}
            isCursorMode={isCursorMode}
            initialPivot={currentPivot}
            enablePivotEditing={enablePivotEditing}
            isStatePivotContext={isStatePivotContext}
            initialHasStatePivotOverride={currentHasStatePivotOverride}
            baseEntityPivot={baseEntityPivot}
            onPivotChange={(p, isOvr) => {
              setCurrentPivot(p);
              if (isOvr !== undefined) setCurrentHasStatePivotOverride(isOvr);
            }}
            actionsRef={canvasActionsRef}
            onHistoryStateChange={handleHistoryStateChange}
            onHistoryPush={handleCanvasHistoryPush}
            onExternalUndo={handleTopUndo}
            onExternalRedo={handleTopRedo}
            hideTopHistoryButtons={true}
            isAdvancedTimelineMode={enableFlipbook && animationMode === 'advanced'}
            advancedLayerPoses={evaluatedAdvancedPoses}
            playheadTimeSec={playheadTimeSec}
            autoKeyEnabled={autoKeyEnabled}
            isPlayingPreview={animationMode === 'advanced' && isPlayingPreview}
            showAnimPivot={showAnimPivot}
            onToggleShowAnimPivot={() => setShowAnimPivot((v) => !v)}
            activeLayerIdExternal={activeLayerId}
            activeKeyframeEasing={activeKeyframeEasing}
            onActiveLayerChange={setActiveLayerId}
            onLayerPoseChange={handleLayerPoseChange}
            onUpsertLayerKeyframe={(lid) => handleUpsertKeyframe(lid)}
            onDeleteActiveLayerKeyframe={handleDeleteActiveLayerKeyframe}
            onResetLayerPose={handleResetLayerPose}
            isMorphRedrawMode={isMorphRedrawMode}
            morphReplaceOnStroke={morphReplaceOnStroke}
            morphReferencePaths={activeMorphReferencePaths}
            onToggleMorphRedrawMode={setIsMorphRedrawMode}
            onToggleMorphReplaceOnStroke={setMorphReplaceOnStroke}
            onCommitLayerMorphPaths={handleCommitLayerMorphPaths}
          />

          {/* Aperçu Animé Live du Flipbook en mode Easy */}
          {animationMode === 'easy' && isPlayingPreview && frames.length > 1 && (
            <FlipbookPreviewModal
              frames={frames}
              previewFrameIndex={previewFrameIndex}
              frameRate={frameRate}
              onStopPreview={() => setIsPlayingPreview(false)}
            />
          )}
        </div>

        {/* Timeline Bas d'écran : Switch transparent entre Timeline Easy et Timeline Avancée */}
        {enableFlipbook && animationMode === 'easy' && (
          <FlipbookTimelineDock
            frames={frames}
            safeActiveIdx={safeActiveIdx}
            frameRate={frameRate}
            animationLoop={animationLoop}
            isPlayingPreview={isPlayingPreview}
            hasOnion={historyState.hasOnion}
            onionEnabled={historyState.onionEnabled}
            frameCardRefs={frameCardRefs}
            onSelectFrame={(idx) => {
              setIsPlayingPreview(false);
              setActiveFrameIndex(idx);
            }}
            onTogglePlayPreview={() => setIsPlayingPreview((p) => !p)}
            onFrameRateChange={setFrameRate}
            onAnimationLoopChange={setAnimationLoop}
            onToggleOnion={() => canvasActionsRef.current?.toggleOnion()}
            onDuplicateFrame={handleDuplicateFrame}
            onAddEmptyFrame={handleAddEmptyFrame}
            onMoveFrame={handleMoveFrame}
            onReorderFrame={handleReorderFrame}
            onDeleteFrame={handleDeleteFrame}
            animationMode={animationMode}
            onAnimationModeChange={handleSwitchAnimationMode}
          />
        )}

        {enableFlipbook && animationMode === 'advanced' && (
          <AdvancedTimelineDock
            layers={activeLayersList}
            activeLayerId={activeLayerId}
            timeline={advancedTimeline}
            playheadTimeSec={playheadTimeSec}
            isPlayingPreview={isPlayingPreview}
            autoKeyEnabled={autoKeyEnabled}
            onAnimationModeChange={handleSwitchAnimationMode}
            onSelectLayer={(lid) => {
              setActiveLayerId(lid);
              setDraftPoseOverride(null);
            }}
            onToggleLayerVisibility={handleToggleLayerVisibilityFromTimeline}
            onSeekTime={(t) => {
              setIsPlayingPreview(false);
              setDraftPoseOverride(null);
              setPlayheadTimeSec(t);
            }}
            onTogglePlayPreview={() => {
              setDraftPoseOverride(null);
              setIsMorphRedrawMode(false);
              setIsPlayingPreview((p) => !p);
            }}
            onToggleAutoKey={() => setAutoKeyEnabled((v) => !v)}
            onUpsertKeyframe={(lid, t) => handleUpsertKeyframe(lid, t)}
            onDeleteKeyframe={handleDeleteKeyframe}
            onMoveKeyframe={handleMoveKeyframe}
            onUpdateKeyframeEasing={handleUpdateKeyframeEasing}
            onPasteKeyframe={handlePasteKeyframe}
            onUpdateTimelineMeta={(patch, commitHistory = true) => {
              setIsPlayingPreview(false);
              const nextTl = normalizeAdvancedTimeline({ ...advTimelineRef.current, ...patch });
              commitAdvancedTimeline(nextTl, commitHistory);
              const nextRange = resolveTimelineActiveRange(nextTl);
              if (playheadTimeSec < nextRange.startSec) {
                setPlayheadTimeSec(nextRange.startSec);
              } else if (playheadTimeSec > nextRange.endSec) {
                setPlayheadTimeSec(nextRange.endSec);
              }
            }}
            onStartMorphRedraw={handleStartMorphRedrawFromTimeline}
            onClearMorphKeyframe={handleClearMorphKeyframeById}
          />
        )}
      </div>
    </div>,
    document.body
  );
}
