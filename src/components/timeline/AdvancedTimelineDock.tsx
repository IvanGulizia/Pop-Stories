import React, { useEffect, useMemo, useRef, useState } from 'react';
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
} from 'lucide-react';
import {
  AnimationLoopMode,
  DrawingLayer,
  StateAdvancedTimeline,
  StateAnimationMode,
} from '../../types';
import { KEYFRAME_TIME_SNAP_TOLERANCE_SEC } from '../../utils/physics/advancedTimelineSolver';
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
  onUpdateTimelineMeta: (
    patch: Partial<Pick<StateAdvancedTimeline, 'durationSec' | 'loopMode' | 'autoPlay' | 'playbackSpeed'>>
  ) => void;
}

type DragTarget =
  | { type: 'playhead' }
  | { type: 'keyframe'; layerId: string; keyframeId: string };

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
  onUpdateTimelineMeta,
}) => {
  const duration = Math.max(0.1, timeline.durationSec || 2);
  const trackAreaRef = useRef<HTMLDivElement | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const dragTargetRef = useRef<DragTarget | null>(null);

  const callbacksRef = useRef({
    duration,
    onSeekTime,
    onMoveKeyframe,
  });
  callbacksRef.current = { duration, onSeekTime, onMoveKeyframe };

  const resolveTimeFromClientX = (clientX: number): number => {
    const el = trackAreaRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = rect.width > 0 ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : 0;
    const raw = ratio * callbacksRef.current.duration;
    return Math.round(raw * 100) / 100;
  };

  useEffect(() => {
    if (!dragTarget) return;

    const handleMove = (e: PointerEvent) => {
      const cur = dragTargetRef.current;
      if (!cur) return;
      const t = resolveTimeFromClientX(e.clientX);
      if (cur.type === 'playhead') {
        callbacksRef.current.onSeekTime(t);
      } else {
        callbacksRef.current.onMoveKeyframe(cur.layerId, cur.keyframeId, t, false);
        callbacksRef.current.onSeekTime(t);
      }
    };

    const handleUp = (e: PointerEvent) => {
      const cur = dragTargetRef.current;
      dragTargetRef.current = null;
      setDragTarget(null);
      if (!cur) return;
      const t = resolveTimeFromClientX(e.clientX);
      if (cur.type === 'keyframe') {
        callbacksRef.current.onMoveKeyframe(cur.layerId, cur.keyframeId, t, true);
        callbacksRef.current.onSeekTime(t);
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

  return (
    <div className="border-t border-slate-200 bg-white px-4 py-2 shrink-0 flex flex-col gap-2">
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
              onClick={() => onSeekTime(0)}
              className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 cursor-pointer transition-colors"
              title="Revenir au début (0.00s)"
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
              title="Keyframes précédente du calque actif"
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

        {/* Droite : Durée, Boucle, Auto-Play, Auto-Key & Keyframes */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1 text-[11px]">
            <span className="font-bold text-slate-500">Durée</span>
            <EditableNumericValue
              value={duration}
              precision={2}
              unit="s"
              onChange={(v) =>
                onUpdateTimelineMeta({ durationSec: Math.max(0.2, Math.min(30, v)) })
              }
              className="font-mono tabular-nums font-bold text-slate-800 w-12 text-right"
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
                  onClick={() => onUpdateTimelineMeta({ loopMode: opt.id as AnimationLoopMode })}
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

          <label
            className="flex items-center gap-1.5 px-2 py-1 rounded-xl border border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700 cursor-pointer"
            title="Démarrer automatiquement cette animation à l'entrée dans cet état en mode Play"
          >
            <input
              type="checkbox"
              checked={timeline.autoPlay !== false}
              onChange={(e) => onUpdateTimelineMeta({ autoPlay: e.target.checked })}
              className="accent-indigo-600 rounded cursor-pointer"
            />
            <span className="hidden sm:inline">Auto-Play</span>
          </label>

          <button
            type="button"
            onClick={onToggleAutoKey}
            className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border flex items-center gap-1 cursor-pointer transition-colors ${
              autoKeyEnabled
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
            title="Enregistre automatiquement une keyframe dès que tu déplaces, tournes ou édites un calque"
          >
            <Zap className="w-3 h-3" />
            <span>Auto-Key</span>
          </button>

          <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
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

      {/* Grille Pistes par calque + Règle temporelle */}
      <div className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50/60">
        <div className="flex max-h-36 overflow-y-auto">
          {/* Colonne gauche : Noms des calques */}
          <div className="w-40 sm:w-48 shrink-0 bg-white border-r border-slate-200 flex flex-col">
            <div className="h-6 px-2.5 border-b border-slate-200 flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0">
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

          {/* Zone droite : Règle temporelle + Lignes de clés */}
          <div
            ref={trackAreaRef}
            className="flex-1 relative min-w-[260px] select-none touch-none"
          >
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
                      {t.toFixed(duration < 2 ? 1 : 1)}s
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
                const kfs =
                  timeline.tracks.find((tr) => tr.layerId === layer.id)?.keyframes || [];
                return (
                  <div
                    key={layer.id}
                    onPointerDown={(e) => {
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
                    className={`h-7 border-b border-slate-100 last:border-b-0 relative cursor-pointer ${
                      isSelected ? 'bg-indigo-50/40' : 'bg-white/60 hover:bg-slate-50'
                    }`}
                    title="Cliquer pour déplacer la tête de lecture · Double-cliquer pour poser une clé"
                  >
                    {/* Ligne centrale de piste */}
                    <div className="absolute inset-x-0 top-1/2 h-px bg-slate-200/70 pointer-events-none" />

                    {/* Keyframes losange */}
                    {kfs.map((kf) => {
                      const pct = Math.max(0, Math.min(100, (kf.timeSec / duration) * 100));
                      const isAtPlayhead =
                        isSelected &&
                        Math.abs(kf.timeSec - playheadTimeSec) <= KEYFRAME_TIME_SNAP_TOLERANCE_SEC;
                      return (
                        <button
                          key={kf.id}
                          type="button"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            onSelectLayer(layer.id);
                            onSeekTime(kf.timeSec);
                            const nextDrag: DragTarget = {
                              type: 'keyframe',
                              layerId: layer.id,
                              keyframeId: kf.id,
                            };
                            dragTargetRef.current = nextDrag;
                            setDragTarget(nextDrag);
                          }}
                          style={{ left: `${pct}%` }}
                          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rotate-45 rounded-[2px] border transition-transform cursor-grab active:cursor-grabbing z-10 ${
                            isAtPlayhead
                              ? 'bg-indigo-600 border-white ring-2 ring-indigo-500/40 scale-110'
                              : isSelected
                              ? 'bg-indigo-400 border-white hover:bg-indigo-600 hover:scale-110'
                              : 'bg-slate-400 border-white hover:bg-indigo-500 hover:scale-110'
                          }`}
                          title={`${layer.name} · ${kf.timeSec.toFixed(2)}s (glisser pour déplacer)`}
                        />
                      );
                    })}
                  </div>
                );
              })}

              {/* Fil vertical de tête de lecture */}
              <div
                style={{ left: `${playheadPct}%` }}
                className="absolute top-0 bottom-0 w-px bg-indigo-600 pointer-events-none z-20"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
