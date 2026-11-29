import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Play,
  Pause,
  SkipBack,
  Repeat,
  ArrowLeftRight,
  ArrowRightToLine,
  Diamond,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Film,
  Layers,
  Zap,
  RefreshCw,
  Copy,
  ClipboardPaste,
  CopyPlus,
  Plus,
  PenTool,
} from 'lucide-react';
import {
  AnimationLoopMode,
  DrawingLayer,
  LayerKeyframe,
  LayerKeyframeEasing,
  StateAdvancedTimeline,
  StateAnimationMode,
} from '../../types';
import {
  KEYFRAME_TIME_SNAP_TOLERANCE_SEC,
  resolveTimelineActiveRange,
} from '../../utils/physics/advancedTimelineSolver';
import { EditableNumericValue } from '../shared/EditableNumericValue';

interface AdvancedTimelineDockProps {
  layers: DrawingLayer[];
  activeLayerId: string;
  timeline: StateAdvancedTimeline;
  playheadTimeSec: number;
  isPlayingPreview: boolean;
  autoKeyEnabled: boolean;
  onAnimationModeChange: (mode: StateAnimationMode) => void;
  onSelectLayer: (layerId: string) => void;
  onToggleLayerVisibility?: (layerId: string) => void;
  onSeekTime: (timeSec: number) => void;
  onTogglePlayPreview: () => void;
  onToggleAutoKey: () => void;
  onUpsertKeyframe: (layerId: string, timeSec?: number) => void;
  onDeleteKeyframe: (layerId: string, keyframeId: string) => void;
  onMoveKeyframe: (layerId: string, keyframeId: string, nextTimeSec: number, commitHistory: boolean) => void;
  onUpdateKeyframeEasing: (layerId: string, keyframeId: string, easing: LayerKeyframeEasing) => void;
  onPasteKeyframe: (layerId: string, timeSec: number, sourceKf: LayerKeyframe) => void;
  onUpdateTimelineMeta: (
    patch: Partial<
      Pick<
        StateAdvancedTimeline,
        | 'durationSec'
        | 'startTimeSec'
        | 'endTimeSec'
        | 'closeLoopToStart'
        | 'loopMode'
        | 'autoPlay'
        | 'playbackSpeed'
      >
    >,
    commitHistory?: boolean
  ) => void;
  onStartMorphRedraw?: (layerId: string, timeSec: number) => void;
  onClearMorphKeyframe?: (layerId: string, keyframeId: string) => void;
}

type DragTarget =
  | { type: 'playhead' }
  | { type: 'keyframe'; layerId: string; keyframeId: string }
  | { type: 'range_start' }
  | { type: 'range_end' };

interface TimelineContextMenuState {
  x: number;
  y: number;
  layerId: string;
  timeSec: number;
  keyframeId?: string;
}

interface EasingPopoverState {
  x: number;
  y: number;
  layerId: string;
  keyframeId: string;
  currentEasing: LayerKeyframeEasing;
}

const EASING_OPTIONS: {
  id: LayerKeyframeEasing;
  label: string;
  shortLabel: string;
  svgPath: string;
}[] = [
  { id: 'linear', label: 'Linéaire', shortLabel: 'Lin.', svgPath: 'M 4 20 L 28 4' },
  { id: 'ease_in_out', label: 'Doux (Ease In-Out)', shortLabel: 'Doux', svgPath: 'M 4 20 C 16 20, 16 4, 28 4' },
  { id: 'ease_in', label: 'Accéléré (Ease In)', shortLabel: 'Accél.', svgPath: 'M 4 20 C 16 20, 24 12, 28 4' },
  { id: 'ease_out', label: 'Freiné (Ease Out)', shortLabel: 'Frein.', svgPath: 'M 4 20 C 8 12, 16 4, 28 4' },
  { id: 'hold', label: 'Palier (Instantané)', shortLabel: 'Palier', svgPath: 'M 4 20 L 28 20 L 28 4' },
];

function getConnectorSvgPath(easing: LayerKeyframeEasing): string {
  switch (easing) {
    case 'linear':
      return 'M 0 18 L 100 4';
    case 'ease_in':
      return 'M 0 18 C 52 18, 82 10, 100 4';
    case 'ease_out':
      return 'M 0 18 C 18 10, 48 4, 100 4';
    case 'hold':
      return 'M 0 18 L 99 18 L 100 4';
    case 'ease_in_out':
    default:
      return 'M 0 18 C 45 18, 55 4, 100 4';
  }
}

export const AdvancedTimelineDock: React.FC<AdvancedTimelineDockProps> = ({
  layers,
  activeLayerId,
  timeline,
  playheadTimeSec,
  isPlayingPreview,
  autoKeyEnabled,
  onAnimationModeChange,
  onSelectLayer,
  onToggleLayerVisibility,
  onSeekTime,
  onTogglePlayPreview,
  onToggleAutoKey,
  onUpsertKeyframe,
  onDeleteKeyframe,
  onMoveKeyframe,
  onUpdateKeyframeEasing,
  onPasteKeyframe,
  onUpdateTimelineMeta,
  onStartMorphRedraw,
  onClearMorphKeyframe,
}) => {
  const { duration, startSec, endSec } = resolveTimelineActiveRange(timeline);
  const trackAreaRef = useRef<HTMLDivElement | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const dragTargetRef = useRef<DragTarget | null>(null);

  const [selectedKf, setSelectedKf] = useState<{ layerId: string; keyframeId: string } | null>(null);
  const [copiedKf, setCopiedKf] = useState<LayerKeyframe | null>(null);
  const [contextMenu, setContextMenu] = useState<TimelineContextMenuState | null>(null);
  const [easingPopover, setEasingPopover] = useState<EasingPopoverState | null>(null);

  const callbacksRef = useRef({
    duration,
    startSec,
    endSec,
    onSeekTime,
    onMoveKeyframe,
    onUpdateTimelineMeta,
  });
  callbacksRef.current = {
    duration,
    startSec,
    endSec,
    onSeekTime,
    onMoveKeyframe,
    onUpdateTimelineMeta,
  };

  const resolveTimeFromClientX = (clientX: number): number => {
    const el = trackAreaRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = rect.width > 0 ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : 0;
    const raw = ratio * callbacksRef.current.duration;
    return Math.round(raw * 100) / 100;
  };

  // Drag global (playhead, keyframe, bornes début/fin)
  useEffect(() => {
    if (!dragTarget) return;

    const handleMove = (e: PointerEvent) => {
      const cur = dragTargetRef.current;
      if (!cur) return;
      const t = resolveTimeFromClientX(e.clientX);
      const cb = callbacksRef.current;
      if (cur.type === 'playhead') {
        cb.onSeekTime(t);
      } else if (cur.type === 'keyframe') {
        cb.onMoveKeyframe(cur.layerId, cur.keyframeId, t, false);
        cb.onSeekTime(t);
      } else if (cur.type === 'range_start') {
        const clampedStart = Math.max(0, Math.min(cb.endSec - 0.1, t));
        cb.onUpdateTimelineMeta({ startTimeSec: Math.round(clampedStart * 100) / 100 }, false);
      } else if (cur.type === 'range_end') {
        const clampedEnd = Math.min(cb.duration, Math.max(cb.startSec + 0.1, t));
        cb.onUpdateTimelineMeta({ endTimeSec: Math.round(clampedEnd * 100) / 100 }, false);
      }
    };

    const handleUp = (e: PointerEvent) => {
      const cur = dragTargetRef.current;
      dragTargetRef.current = null;
      setDragTarget(null);
      if (!cur) return;
      const t = resolveTimeFromClientX(e.clientX);
      const cb = callbacksRef.current;
      if (cur.type === 'keyframe') {
        cb.onMoveKeyframe(cur.layerId, cur.keyframeId, t, true);
        cb.onSeekTime(t);
      } else if (cur.type === 'range_start') {
        const clampedStart = Math.max(0, Math.min(cb.endSec - 0.1, t));
        cb.onUpdateTimelineMeta({ startTimeSec: Math.round(clampedStart * 100) / 100 }, true);
      } else if (cur.type === 'range_end') {
        const clampedEnd = Math.min(cb.duration, Math.max(cb.startSec + 0.1, t));
        cb.onUpdateTimelineMeta({ endTimeSec: Math.round(clampedEnd * 100) / 100 }, true);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [Boolean(dragTarget)]);

  // Fermer menu contextuel / popover easing au clic extérieur ou Échap
  useEffect(() => {
    if (!contextMenu && !easingPopover) return;
    const close = () => {
      setContextMenu(null);
      setEasingPopover(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [Boolean(contextMenu), Boolean(easingPopover)]);

  const activeTrack = useMemo(
    () => timeline.tracks.find((tr) => tr.layerId === activeLayerId),
    [timeline.tracks, activeLayerId]
  );

  const activeKfAtPlayhead = useMemo(
    () =>
      activeTrack?.keyframes.find(
        (k) => Math.abs(k.timeSec - playheadTimeSec) <= KEYFRAME_TIME_SNAP_TOLERANCE_SEC
      ),
    [activeTrack, playheadTimeSec]
  );

  const selectedKeyframeObj = useMemo(() => {
    if (selectedKf) {
      const tr = timeline.tracks.find((t) => t.layerId === selectedKf.layerId);
      const found = tr?.keyframes.find((k) => k.id === selectedKf.keyframeId);
      if (found) return { layerId: selectedKf.layerId, kf: found };
    }
    if (activeKfAtPlayhead) {
      return { layerId: activeLayerId, kf: activeKfAtPlayhead };
    }
    return null;
  }, [selectedKf, timeline.tracks, activeKfAtPlayhead, activeLayerId]);

  const handleJumpKeyframe = (dir: -1 | 1) => {
    const kfs = [...(activeTrack?.keyframes || [])].sort((a, b) => a.timeSec - b.timeSec);
    if (kfs.length === 0) return;
    if (dir < 0) {
      const prev = [...kfs]
        .reverse()
        .find((k) => k.timeSec < playheadTimeSec - KEYFRAME_TIME_SNAP_TOLERANCE_SEC);
      onSeekTime(prev ? prev.timeSec : kfs[0].timeSec);
    } else {
      const next = kfs.find((k) => k.timeSec > playheadTimeSec + KEYFRAME_TIME_SNAP_TOLERANCE_SEC);
      onSeekTime(next ? next.timeSec : kfs[kfs.length - 1].timeSec);
    }
  };

  // Graduations lisibles selon la durée
  const tickStep = useMemo(() => {
    if (duration <= 1.2) return 0.2;
    if (duration <= 3) return 0.5;
    if (duration <= 8) return 1;
    return 2;
  }, [duration]);

  const ticks = useMemo(() => {
    const arr: number[] = [];
    const count = Math.floor(duration / tickStep + 1e-6);
    for (let i = 0; i <= count; i++) {
      arr.push(Math.round(i * tickStep * 100) / 100);
    }
    if (arr.length === 0 || Math.abs(arr[arr.length - 1] - duration) > 0.05) {
      arr.push(duration);
    }
    return arr;
  }, [duration, tickStep]);

  const playheadPct = Math.max(0, Math.min(100, (playheadTimeSec / duration) * 100));
  const startPct = Math.max(0, Math.min(100, (startSec / duration) * 100));
  const endPct = Math.max(0, Math.min(100, (endSec / duration) * 100));
  const isPingPong = (timeline.loopMode || 'loop') === 'ping_pong';
  const closeLoopActive = Boolean(timeline.closeLoopToStart) && !isPingPong;

  const findPreviousKeyframe = (layerId: string, timeSec: number): LayerKeyframe | null => {
    const kfs = [...(timeline.tracks.find((t) => t.layerId === layerId)?.keyframes || [])].sort(
      (a, b) => a.timeSec - b.timeSec
    );
    if (kfs.length === 0) return null;
    const before = [...kfs].reverse().find((k) => k.timeSec < timeSec - 0.01);
    return before || kfs[kfs.length - 1];
  };

  const handleDockKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement
    ) {
      return;
    }
    const isMod = e.metaKey || e.ctrlKey;
    if (isMod && e.key.toLowerCase() === 'c' && selectedKeyframeObj) {
      e.preventDefault();
      e.stopPropagation();
      setCopiedKf(selectedKeyframeObj.kf);
    } else if (isMod && e.key.toLowerCase() === 'v' && copiedKf) {
      e.preventDefault();
      e.stopPropagation();
      onPasteKeyframe(activeLayerId, playheadTimeSec, copiedKf);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedKf) {
      e.preventDefault();
      e.stopPropagation();
      onDeleteKeyframe(selectedKf.layerId, selectedKf.keyframeId);
      setSelectedKf(null);
    }
  };

  const contextMenuKf = useMemo(() => {
    if (!contextMenu?.keyframeId) return null;
    return (
      timeline.tracks
        .find((t) => t.layerId === contextMenu.layerId)
        ?.keyframes.find((k) => k.id === contextMenu.keyframeId) || null
    );
  }, [contextMenu, timeline.tracks]);

  return (
    <div
      tabIndex={-1}
      onKeyDown={handleDockKeyDown}
      className="border-t border-slate-200 bg-white px-4 py-2 shrink-0 flex flex-col gap-2 outline-none"
    >
      {/* Barre de transport & paramètres Timeline Avancée */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {/* Gauche : Sélecteur de mode + Transport + Horloge */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => onAnimationModeChange('easy')}
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer transition-colors"
              title="Passer en mode Timeline Easy (Frame par Frame)"
            >
              <Film className="w-3 h-3" />
              <span>Easy</span>
            </button>
            <button
              type="button"
              onClick={() => onAnimationModeChange('advanced')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-600 text-white shadow-2xs flex items-center gap-1 cursor-pointer"
              title="Timeline Avancée active (Keyframes par calque)"
            >
              <Layers className="w-3 h-3" />
              <span>Avancée</span>
            </button>
          </div>

          <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => onSeekTime(startSec)}
              className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 cursor-pointer transition-colors"
              title={`Revenir au début de la plage (${startSec.toFixed(2)}s)`}
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onTogglePlayPreview}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                isPlayingPreview
                  ? 'bg-rose-600 text-white'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white'
              }`}
              title="Lire / Mettre en pause l'aperçu en direct sur le canvas"
            >
              {isPlayingPreview ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isPlayingPreview ? 'Pause' : 'Lire'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleJumpKeyframe(-1)}
              className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 cursor-pointer transition-colors"
              title="Keyframe précédente du calque actif"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleJumpKeyframe(1)}
              className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 cursor-pointer transition-colors"
              title="Keyframe suivante du calque actif"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="text-[11px] font-mono tabular-nums font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
            {playheadTimeSec.toFixed(2)}s <span className="text-slate-400">/ {duration.toFixed(2)}s</span>
          </div>
        </div>

        {/* Droite : Plage Début/Fin, Durée, Boucle, Boucle fermée, Auto-Play, Auto-Key & Keyframes */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1 text-[11px]">
            <span className="font-bold text-indigo-600">Début</span>
            <EditableNumericValue
              value={startSec}
              precision={2}
              unit="s"
              onChange={(v) => {
                const nextStart = Math.max(0, Math.min(endSec - 0.1, v));
                onUpdateTimelineMeta({ startTimeSec: Math.round(nextStart * 100) / 100 }, true);
              }}
              className="font-mono tabular-nums font-bold text-slate-800 w-10 text-right"
            />
            <span className="text-slate-300">·</span>
            <span className="font-bold text-indigo-600">Fin</span>
            <EditableNumericValue
              value={endSec}
              precision={2}
              unit="s"
              onChange={(v) => {
                const nextEnd = Math.min(duration, Math.max(startSec + 0.1, v));
                onUpdateTimelineMeta({ endTimeSec: Math.round(nextEnd * 100) / 100 }, true);
              }}
              className="font-mono tabular-nums font-bold text-slate-800 w-10 text-right"
            />
            <span className="text-slate-300">·</span>
            <span className="font-bold text-slate-500">Durée</span>
            <EditableNumericValue
              value={duration}
              precision={2}
              unit="s"
              onChange={(v) => {
                const nextDuration = Math.max(0.2, Math.min(30, v));
                const hadFullEnd = Math.abs(endSec - duration) < 0.02;
                onUpdateTimelineMeta(
                  {
                    durationSec: nextDuration,
                    endTimeSec: hadFullEnd ? nextDuration : Math.min(endSec, nextDuration),
                    startTimeSec: Math.min(startSec, Math.max(0, nextDuration - 0.1)),
                  },
                  true
                );
              }}
              className="font-mono tabular-nums font-bold text-slate-800 w-10 text-right"
            />
          </div>

          <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-xl border border-slate-200">
            {(
              [
                { id: 'loop', label: 'Boucle', icon: Repeat },
                { id: 'ping_pong', label: 'Ping-Pong', icon: ArrowLeftRight },
                { id: 'once', label: '1×', icon: ArrowRightToLine },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = (timeline.loopMode || 'loop') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateTimelineMeta({ loopMode: opt.id as AnimationLoopMode }, true)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                    active ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span className="hidden md:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={isPingPong}
            onClick={() => onUpdateTimelineMeta({ closeLoopToStart: !timeline.closeLoopToStart }, true)}
            className={`px-2 py-1 rounded-xl text-[10px] font-bold border flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
              closeLoopActive
                ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
            title={
              isPingPong
                ? 'Indisponible en mode Ping-Pong (déjà aller-retour)'
                : 'Interpole automatiquement de la dernière clé vers la 1ère clé jusqu’à la fin de la plage'
            }
          >
            <RefreshCw className="w-3 h-3" />
            <span className="hidden lg:inline">Boucle fermée</span>
          </button>

          <label
            className="flex items-center gap-1.5 px-2 py-1 rounded-xl border border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700 cursor-pointer"
            title="Démarrer automatiquement cette animation à l'entrée dans cet état en mode Play"
          >
            <input
              type="checkbox"
              checked={timeline.autoPlay !== false}
              onChange={(e) => onUpdateTimelineMeta({ autoPlay: e.target.checked }, true)}
              className="accent-indigo-600 rounded cursor-pointer"
            />
            <span className="hidden xl:inline">Auto-Play</span>
          </label>

          <button
            type="button"
            onClick={onToggleAutoKey}
            className={`px-2 py-1 rounded-xl text-[11px] font-bold border flex items-center gap-1 cursor-pointer transition-colors ${
              autoKeyEnabled
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
            title="Enregistre automatiquement une keyframe dès que tu déplaces, tournes ou édites un calque"
          >
            <Zap className="w-3 h-3" />
            <span className="hidden sm:inline">Auto-Key</span>
          </button>

          <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
            <button
              type="button"
              disabled={!selectedKeyframeObj || isPlayingPreview}
              onClick={() => {
                if (selectedKeyframeObj) setCopiedKf(selectedKeyframeObj.kf);
              }}
              className="p-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              title="Copier la clé sélectionnée (ou sous le curseur)"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!copiedKf || isPlayingPreview}
              onClick={() => {
                if (copiedKf) onPasteKeyframe(activeLayerId, playheadTimeSec, copiedKf);
              }}
              className="p-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              title="Coller la clé copiée à la position actuelle"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={isPlayingPreview}
              onClick={() => onUpsertKeyframe(activeLayerId, playheadTimeSec)}
              className="px-2.5 py-1 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
              title="Ajouter ou mettre à jour une keyframe sur le calque actif"
            >
              <Diamond className="w-3 h-3 fill-current" />
              <span>{activeKfAtPlayhead ? 'MàJ Clé' : '+ Clé'}</span>
            </button>
            {activeKfAtPlayhead && (
              <button
                type="button"
                disabled={isPlayingPreview}
                onClick={() => onDeleteKeyframe(activeLayerId, activeKfAtPlayhead.id)}
                className="p-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer disabled:opacity-40"
                title="Supprimer la keyframe sous la tête de lecture"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Grille Pistes par calque + Barre Plage Début/Fin + Règle temporelle */}
      <div className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50/60">
        <div className="flex max-h-40 overflow-y-auto">
          {/* Colonne gauche : Noms des calques */}
          <div className="w-40 sm:w-48 shrink-0 bg-white border-r border-slate-200 flex flex-col">
            <div className="h-10 px-2.5 border-b border-slate-200 flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0">
              <span>Calques ({layers.length})</span>
              <span>Clés</span>
            </div>
            {layers.map((layer) => {
              const isSelected = layer.id === activeLayerId;
              const kfCount =
                timeline.tracks.find((t) => t.layerId === layer.id)?.keyframes.length ?? 0;
              return (
                <div
                  key={layer.id}
                  onClick={() => onSelectLayer(layer.id)}
                  className={`h-7 px-2 border-b border-slate-100 last:border-b-0 flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-indigo-50 text-indigo-900 font-bold'
                      : 'hover:bg-slate-50 text-slate-700 font-medium'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {onToggleLayerVisibility && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLayerVisibility(layer.id);
                        }}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                        title={layer.visible ? 'Masquer' : 'Afficher'}
                      >
                        {layer.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      </button>
                    )}
                    <span className="text-[11px] truncate">{layer.name}</span>
                  </div>
                  <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                    {kfCount}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Zone droite : Barre Début/Fin + Règle temporelle + Lignes de clés */}
          <div
            ref={trackAreaRef}
            className="flex-1 relative min-w-[260px] select-none touch-none"
          >
            {/* Barre visuelle de plage Début / Fin */}
            <div
              className="h-4 border-b border-slate-200 bg-slate-200/70 relative"
              title="Glisser les poignées pour ajuster le début et la fin de lecture"
            >
              <div
                style={{ left: `${startPct}%`, width: `${Math.max(1, endPct - startPct)}%` }}
                className="absolute top-0.5 bottom-0.5 bg-indigo-500/25 border-y border-indigo-400 rounded-xs"
              />
              {/* Poignée Début */}
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragTargetRef.current = { type: 'range_start' };
                  setDragTarget({ type: 'range_start' });
                }}
                style={{ left: `${startPct}%` }}
                className="absolute top-0 bottom-0 w-2.5 -translate-x-1/2 bg-indigo-600 hover:bg-indigo-700 rounded-xs cursor-ew-resize z-20 flex items-center justify-center shadow-2xs"
                title={`Début de plage : ${startSec.toFixed(2)}s`}
              >
                <span className="w-px h-2 bg-white/90" />
              </div>
              {/* Poignée Fin */}
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragTargetRef.current = { type: 'range_end' };
                  setDragTarget({ type: 'range_end' });
                }}
                style={{ left: `${endPct}%` }}
                className="absolute top-0 bottom-0 w-2.5 -translate-x-1/2 bg-indigo-600 hover:bg-indigo-700 rounded-xs cursor-ew-resize z-20 flex items-center justify-center shadow-2xs"
                title={`Fin de plage : ${endSec.toFixed(2)}s`}
              >
                <span className="w-px h-2 bg-white/90" />
              </div>
            </div>

            {/* Règle supérieure interactive */}
            <div
              className="h-6 border-b border-slate-200 bg-slate-100/80 relative cursor-ew-resize"
              onPointerDown={(e) => {
                e.stopPropagation();
                dragTargetRef.current = { type: 'playhead' };
                setDragTarget({ type: 'playhead' });
                onSeekTime(resolveTimeFromClientX(e.clientX));
              }}
            >
              {ticks.map((t) => {
                const leftPct = Math.max(0, Math.min(100, (t / duration) * 100));
                return (
                  <div
                    key={t}
                    style={{ left: `${leftPct}%` }}
                    className="absolute top-0 bottom-0 flex flex-col justify-between -translate-x-1/2 pointer-events-none"
                  >
                    <span className="text-[9px] font-mono tabular-nums text-slate-500 pt-0.5 px-1">
                      {t.toFixed(1)}s
                    </span>
                    <span className="w-px h-1.5 bg-slate-300 mx-auto" />
                  </div>
                );
              })}

              {/* Tête de lecture sur la règle */}
              <div
                style={{ left: `${playheadPct}%` }}
                className="absolute top-0 bottom-0 -translate-x-1/2 flex flex-col items-center pointer-events-none z-20"
              >
                <div className="w-2.5 h-3 bg-indigo-600 rounded-b-sm shadow-2xs" />
              </div>
            </div>

            {/* Pistes horizontales */}
            <div className="relative">
              {layers.map((layer) => {
                const isSelected = layer.id === activeLayerId;
                const kfs = [...(timeline.tracks.find((tr) => tr.layerId === layer.id)?.keyframes || [])].sort(
                  (a, b) => a.timeSec - b.timeSec
                );
                const lastKf = kfs[kfs.length - 1];
                const showCloseLoopSegment =
                  closeLoopActive &&
                  kfs.length >= 2 &&
                  lastKf &&
                  endSec - lastKf.timeSec > KEYFRAME_TIME_SNAP_TOLERANCE_SEC;

                return (
                  <div
                    key={layer.id}
                    onPointerDown={(e) => {
                      if (e.button === 2) return;
                      onSelectLayer(layer.id);
                      const clickedTime = resolveTimeFromClientX(e.clientX);
                      onSeekTime(clickedTime);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      const clickedTime = resolveTimeFromClientX(e.clientX);
                      onSelectLayer(layer.id);
                      onSeekTime(clickedTime);
                      onUpsertKeyframe(layer.id, clickedTime);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const clickedTime = resolveTimeFromClientX(e.clientX);
                      onSelectLayer(layer.id);
                      onSeekTime(clickedTime);
                      setEasingPopover(null);
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        layerId: layer.id,
                        timeSec: clickedTime,
                      });
                    }}
                    className={`h-7 border-b border-slate-100 last:border-b-0 relative cursor-pointer ${
                      isSelected ? 'bg-indigo-50/40' : 'bg-white/60 hover:bg-slate-50'
                    }`}
                    title="Clic: Curseur · Double-clic: + Clé · Clic droit: Menu · Cliquer sur une courbe pour l'easing"
                  >
                    {/* Ligne centrale de piste */}
                    <div className="absolute inset-x-0 top-1/2 h-px bg-slate-200/70 pointer-events-none" />

                    {/* Courbes d'easing inline entre keyframes */}
                    {kfs.slice(0, -1).map((kfA, idx) => {
                      const kfB = kfs[idx + 1];
                      const pctA = Math.max(0, Math.min(100, (kfA.timeSec / duration) * 100));
                      const pctB = Math.max(0, Math.min(100, (kfB.timeSec / duration) * 100));
                      const widthPct = pctB - pctA;
                      if (widthPct <= 0.6) return null;
                      const easing = kfA.easing || 'ease_in_out';
                      return (
                        <button
                          key={`seg-${kfA.id}-${kfB.id}`}
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setContextMenu(null);
                            onSelectLayer(layer.id);
                            setEasingPopover({
                              x: e.clientX,
                              y: e.clientY,
                              layerId: layer.id,
                              keyframeId: kfA.id,
                              currentEasing: easing,
                            });
                          }}
                          style={{ left: `${pctA}%`, width: `${widthPct}%` }}
                          className="absolute top-0.5 bottom-0.5 z-[5] group cursor-pointer flex items-center"
                          title={`Courbe : ${
                            EASING_OPTIONS.find((o) => o.id === easing)?.label || easing
                          } (cliquer pour modifier)`}
                        >
                          <svg
                            viewBox="0 0 100 22"
                            preserveAspectRatio="none"
                            className="w-full h-full overflow-visible"
                          >
                            <path
                              d={getConnectorSvgPath(easing)}
                              fill="none"
                              stroke={isSelected ? '#6366f1' : '#94a3b8'}
                              strokeWidth={2}
                              vectorEffect="non-scaling-stroke"
                              className="opacity-70 group-hover:opacity-100 group-hover:stroke-indigo-700 transition-opacity"
                            />
                          </svg>
                        </button>
                      );
                    })}

                    {/* Segment de retour vers la clé 1 en mode Boucle fermée */}
                    {showCloseLoopSegment && lastKf && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setContextMenu(null);
                          onSelectLayer(layer.id);
                          setEasingPopover({
                            x: e.clientX,
                            y: e.clientY,
                            layerId: layer.id,
                            keyframeId: lastKf.id,
                            currentEasing: lastKf.easing || 'ease_in_out',
                          });
                        }}
                        style={{
                          left: `${Math.max(0, Math.min(100, (lastKf.timeSec / duration) * 100))}%`,
                          width: `${Math.max(
                            0.5,
                            Math.min(100, (endSec / duration) * 100) -
                              Math.max(0, Math.min(100, (lastKf.timeSec / duration) * 100))
                          )}%`,
                        }}
                        className="absolute top-0.5 bottom-0.5 z-[5] group cursor-pointer"
                        title="Retour boucle fermée vers la 1ère clé (cliquer pour ajuster la courbe)"
                      >
                        <svg
                          viewBox="0 0 100 22"
                          preserveAspectRatio="none"
                          className="w-full h-full overflow-visible"
                        >
                          <path
                            d={getConnectorSvgPath(lastKf.easing || 'ease_in_out')}
                            fill="none"
                            stroke="#6366f1"
                            strokeWidth={1.75}
                            strokeDasharray="4 3"
                            vectorEffect="non-scaling-stroke"
                            className="opacity-65 group-hover:opacity-100"
                          />
                        </svg>
                      </button>
                    )}

                    {/* Keyframes losange */}
                    {kfs.map((kf) => {
                      const pct = Math.max(0, Math.min(100, (kf.timeSec / duration) * 100));
                      const isAtPlayhead =
                        isSelected &&
                        Math.abs(kf.timeSec - playheadTimeSec) <= KEYFRAME_TIME_SNAP_TOLERANCE_SEC;
                      const isSelectedKf =
                        selectedKf?.layerId === layer.id && selectedKf?.keyframeId === kf.id;
                      const morphCount = kf.morphPaths?.length ?? 0;
                      const isMorphKf = morphCount > 0;
                      return (
                        <button
                          key={kf.id}
                          type="button"
                          onPointerDown={(e) => {
                            if (e.button === 2) return;
                            e.stopPropagation();
                            onSelectLayer(layer.id);
                            onSeekTime(kf.timeSec);
                            setSelectedKf({ layerId: layer.id, keyframeId: kf.id });
                            const nextDrag: DragTarget = {
                              type: 'keyframe',
                              layerId: layer.id,
                              keyframeId: kf.id,
                            };
                            dragTargetRef.current = nextDrag;
                            setDragTarget(nextDrag);
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onSelectLayer(layer.id);
                            onSeekTime(kf.timeSec);
                            setSelectedKf({ layerId: layer.id, keyframeId: kf.id });
                            setEasingPopover(null);
                            setContextMenu({
                              x: e.clientX,
                              y: e.clientY,
                              layerId: layer.id,
                              timeSec: kf.timeSec,
                              keyframeId: kf.id,
                            });
                          }}
                          style={{ left: `${pct}%` }}
                          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rotate-45 rounded-[2px] border transition-transform cursor-grab active:cursor-grabbing z-10 flex items-center justify-center ${
                            isMorphKf
                              ? isAtPlayhead || isSelectedKf
                                ? 'bg-cyan-600 border-white ring-2 ring-cyan-400/60 scale-110'
                                : 'bg-cyan-500 border-white hover:bg-cyan-600 hover:scale-110'
                              : isAtPlayhead || isSelectedKf
                              ? 'bg-indigo-600 border-white ring-2 ring-indigo-500/40 scale-110'
                              : isSelected
                              ? 'bg-indigo-400 border-white hover:bg-indigo-600 hover:scale-110'
                              : 'bg-slate-400 border-white hover:bg-indigo-500 hover:scale-110'
                          }`}
                          title={`${layer.name} · ${kf.timeSec.toFixed(2)}s${
                            isMorphKf ? ` · Clé de forme (${morphCount} trait${morphCount > 1 ? 's' : ''})` : ''
                          } (glisser · clic droit options)`}
                        >
                          {isMorphKf && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </button>
                      );
                    })}
                  </div>
                );
              })}

              {/* Voiles hors-plage Début/Fin */}
              {startPct > 0.2 && (
                <div
                  style={{ left: 0, width: `${startPct}%` }}
                  className="absolute top-0 bottom-0 bg-slate-900/[0.06] border-r border-indigo-400/50 pointer-events-none z-[15]"
                />
              )}
              {endPct < 99.8 && (
                <div
                  style={{ left: `${endPct}%`, right: 0 }}
                  className="absolute top-0 bottom-0 bg-slate-900/[0.06] border-l border-indigo-400/50 pointer-events-none z-[15]"
                />
              )}

              {/* Fil vertical de tête de lecture */}
              <div
                style={{ left: `${playheadPct}%` }}
                className="absolute top-0 bottom-0 w-px bg-indigo-600 pointer-events-none z-20"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Menu contextuel Clic Droit sur Timeline */}
      {contextMenu &&
        createPortal(
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              left: Math.max(8, Math.min(window.innerWidth - 230, contextMenu.x)),
              top: Math.max(8, Math.min(window.innerHeight - 280, contextMenu.y)),
            }}
            className="fixed z-[10120] w-56 bg-white border border-slate-200 rounded-2xl shadow-xl p-1.5 text-xs text-slate-700 select-none"
          >
            {contextMenuKf ? (
              <>
                <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                  <span>Clé · {contextMenuKf.timeSec.toFixed(2)}s</span>
                  <span className="font-mono text-indigo-600">
                    {EASING_OPTIONS.find((o) => o.id === contextMenuKf.easing)?.shortLabel}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCopiedKf(contextMenuKf);
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl hover:bg-slate-100 flex items-center gap-2 font-semibold cursor-pointer text-left"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                  <span>Copier cette clé</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetT =
                      contextMenuKf.timeSec + 0.25 <= duration
                        ? Math.round((contextMenuKf.timeSec + 0.25) * 100) / 100
                        : Math.max(0, Math.round((contextMenuKf.timeSec - 0.25) * 100) / 100);
                    onPasteKeyframe(contextMenu.layerId, targetT, contextMenuKf);
                    onSeekTime(targetT);
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl hover:bg-slate-100 flex items-center gap-2 font-semibold cursor-pointer text-left"
                >
                  <CopyPlus className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Dupliquer (+0.25s)</span>
                </button>
                {copiedKf && (
                  <button
                    type="button"
                    onClick={() => {
                      onPasteKeyframe(contextMenu.layerId, contextMenuKf.timeSec, copiedKf);
                      setContextMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl hover:bg-slate-100 flex items-center gap-2 font-semibold cursor-pointer text-left"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Coller à cet instant</span>
                  </button>
                )}
                {onStartMorphRedraw && (
                  <button
                    type="button"
                    onClick={() => {
                      onStartMorphRedraw(contextMenu.layerId, contextMenuKf.timeSec);
                      setContextMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl hover:bg-cyan-50 text-cyan-800 flex items-center gap-2 font-semibold cursor-pointer text-left"
                  >
                    <PenTool className="w-3.5 h-3.5 text-cyan-600" />
                    <span>Redessiner la forme ici</span>
                  </button>
                )}
                {contextMenuKf.morphPaths &&
                  contextMenuKf.morphPaths.length > 0 &&
                  onClearMorphKeyframe && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearMorphKeyframe(contextMenu.layerId, contextMenuKf.id);
                        setContextMenu(null);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl hover:bg-slate-100 text-slate-700 flex items-center gap-2 font-semibold cursor-pointer text-left"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
                      <span>Retirer la forme (garder pose)</span>
                    </button>
                  )}
                <div className="my-1 border-t border-slate-100" />
                <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400">Courbe suivante</div>
                <div className="grid grid-cols-3 gap-1 px-1.5 pb-1">
                  {EASING_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onUpdateKeyframeEasing(contextMenu.layerId, contextMenuKf.id, opt.id);
                        setContextMenu(null);
                      }}
                      className={`px-1.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                        contextMenuKf.easing === opt.id
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
                </div>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={() => {
                    onDeleteKeyframe(contextMenu.layerId, contextMenuKf.id);
                    setSelectedKf(null);
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl hover:bg-rose-50 text-rose-600 flex items-center gap-2 font-semibold cursor-pointer text-left"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Supprimer la clé</span>
                </button>
              </>
            ) : (
              <>
                <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Piste · {contextMenu.timeSec.toFixed(2)}s
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onUpsertKeyframe(contextMenu.layerId, contextMenu.timeSec);
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl hover:bg-indigo-50 text-indigo-700 flex items-center gap-2 font-semibold cursor-pointer text-left"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Créer une clé ici</span>
                </button>
                {onStartMorphRedraw && (
                  <button
                    type="button"
                    onClick={() => {
                      onStartMorphRedraw(contextMenu.layerId, contextMenu.timeSec);
                      setContextMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl hover:bg-cyan-50 text-cyan-800 flex items-center gap-2 font-semibold cursor-pointer text-left"
                  >
                    <PenTool className="w-3.5 h-3.5 text-cyan-600" />
                    <span>Redessiner une clé de forme</span>
                  </button>
                )}
                {copiedKf && (
                  <button
                    type="button"
                    onClick={() => {
                      onPasteKeyframe(contextMenu.layerId, contextMenu.timeSec, copiedKf);
                      setContextMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl hover:bg-slate-100 flex items-center gap-2 font-semibold cursor-pointer text-left"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Coller la clé copiée ici</span>
                  </button>
                )}
                {(() => {
                  const prevKf = findPreviousKeyframe(contextMenu.layerId, contextMenu.timeSec);
                  if (!prevKf) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        onPasteKeyframe(contextMenu.layerId, contextMenu.timeSec, prevKf);
                        setContextMenu(null);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl hover:bg-slate-100 flex items-center gap-2 font-semibold cursor-pointer text-left"
                    >
                      <CopyPlus className="w-3.5 h-3.5 text-slate-500" />
                      <span>Dupliquer la précédente ici</span>
                    </button>
                  );
                })()}
              </>
            )}
          </div>,
          document.body
        )}

      {/* Popover Courbe d'Easing sur segment */}
      {easingPopover &&
        createPortal(
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              left: Math.max(8, Math.min(window.innerWidth - 220, easingPopover.x - 90)),
              top: Math.max(8, Math.min(window.innerHeight - 230, easingPopover.y - 210)),
            }}
            className="fixed z-[10120] w-52 bg-white border border-slate-200 rounded-2xl shadow-xl p-2 text-xs text-slate-700 select-none"
          >
            <div className="px-1.5 pb-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Courbe de transition
            </div>
            <div className="flex flex-col gap-1">
              {EASING_OPTIONS.map((opt) => {
                const active = easingPopover.currentEasing === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onUpdateKeyframeEasing(easingPopover.layerId, easingPopover.keyframeId, opt.id);
                      setEasingPopover(null);
                    }}
                    className={`w-full px-2 py-1.5 rounded-xl flex items-center gap-2.5 font-semibold cursor-pointer transition-colors text-left ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    <svg viewBox="0 0 32 24" className="w-6 h-4 shrink-0">
                      <path
                        d={opt.svgPath}
                        fill="none"
                        stroke={active ? '#ffffff' : '#4f46e5'}
                        strokeWidth={2.5}
                        strokeLinecap="round"
                      />
                    </svg>
                    <span className="text-[11px] truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
