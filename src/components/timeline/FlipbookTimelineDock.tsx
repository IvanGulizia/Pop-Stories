import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Play,
  Pause,
  Plus,
  Copy,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Film,
  SkipBack,
  Repeat,
  ArrowLeftRight,
  ArrowRightToLine,
  Layers,
  GripVertical,
} from 'lucide-react';
import { AnimationFrame, AnimationLoopMode, StateAnimationMode } from '../../types';
import { renderFrameThumbnailSvg } from './FlipbookPreviewModal';

export function reorderFramesWithActiveIndex<T>(
  frames: T[],
  fromIdx: number,
  toIdx: number,
  activeIdx: number
): { frames: T[]; activeIndex: number } {
  if (
    fromIdx < 0 ||
    fromIdx >= frames.length ||
    toIdx < 0 ||
    toIdx >= frames.length ||
    fromIdx === toIdx
  ) {
    return { frames, activeIndex: activeIdx };
  }
  const nextFrames = [...frames];
  const [moved] = nextFrames.splice(fromIdx, 1);
  nextFrames.splice(toIdx, 0, moved);

  let nextActive = activeIdx;
  if (activeIdx === fromIdx) {
    nextActive = toIdx;
  } else if (fromIdx < activeIdx && toIdx >= activeIdx) {
    nextActive = activeIdx - 1;
  } else if (fromIdx > activeIdx && toIdx <= activeIdx) {
    nextActive = activeIdx + 1;
  }
  return { frames: nextFrames, activeIndex: nextActive };
}

interface TimelineDragState {
  fromIdx: number;
  insertIdx: number;
  pointerX: number;
  pointerY: number;
  offsetX: number;
  offsetY: number;
}

interface FlipbookTimelineDockProps {
  frames: AnimationFrame[];
  safeActiveIdx: number;
  frameRate: number;
  animationLoop: AnimationLoopMode;
  isPlayingPreview: boolean;
  hasOnion: boolean;
  onionEnabled: boolean;
  frameCardRefs: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
  onSelectFrame: (idx: number) => void;
  onTogglePlayPreview: () => void;
  onFrameRateChange: (fps: number) => void;
  onAnimationLoopChange: (loop: AnimationLoopMode) => void;
  onToggleOnion: () => void;
  onDuplicateFrame: (idx: number) => void;
  onAddEmptyFrame: () => void;
  onMoveFrame: (idx: number, dir: -1 | 1) => void;
  onReorderFrame?: (fromIdx: number, toIdx: number) => void;
  onDeleteFrame: (idx: number) => void;
  animationMode?: StateAnimationMode;
  onAnimationModeChange?: (mode: StateAnimationMode) => void;
}

export function FlipbookTimelineDock({
  frames,
  safeActiveIdx,
  frameRate,
  animationLoop,
  isPlayingPreview,
  hasOnion,
  onionEnabled,
  frameCardRefs,
  onSelectFrame,
  onTogglePlayPreview,
  onFrameRateChange,
  onAnimationLoopChange,
  onToggleOnion,
  onDuplicateFrame,
  onAddEmptyFrame,
  onMoveFrame,
  onReorderFrame,
  onDeleteFrame,
  animationMode = 'easy',
  onAnimationModeChange,
}: FlipbookTimelineDockProps) {
  const stripRef = useRef<HTMLDivElement | null>(null);
  const [dragState, setDragState] = useState<TimelineDragState | null>(null);
  const dragStateRef = useRef<TimelineDragState | null>(null);
  const framesRef = useRef(frames);
  framesRef.current = frames;
  const onMoveFrameRef = useRef(onMoveFrame);
  onMoveFrameRef.current = onMoveFrame;
  const onReorderFrameRef = useRef(onReorderFrame);
  onReorderFrameRef.current = onReorderFrame;

  const computeInsertIndex = (clientX: number): number => {
    const curFrames = framesRef.current;
    for (let i = 0; i < curFrames.length; i++) {
      const el = frameCardRefs.current[curFrames[i].id];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midX = rect.left + rect.width / 2;
      if (clientX < midX) {
        return i;
      }
    }
    return curFrames.length;
  };

  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e: PointerEvent) => {
      const cur = dragStateRef.current;
      if (!cur) return;

      // Auto-scroll horizontal si proche des bords de la pellicule
      const stripEl = stripRef.current;
      if (stripEl) {
        const sRect = stripEl.getBoundingClientRect();
        if (e.clientX < sRect.left + 36) {
          stripEl.scrollLeft = Math.max(0, stripEl.scrollLeft - 14);
        } else if (e.clientX > sRect.right - 36) {
          stripEl.scrollLeft += 14;
        }
      }

      const nextInsertIdx = computeInsertIndex(e.clientX);
      const updated: TimelineDragState = {
        ...cur,
        insertIdx: nextInsertIdx,
        pointerX: e.clientX,
        pointerY: e.clientY,
      };
      dragStateRef.current = updated;
      setDragState(updated);
    };

    const finishDrag = (commit: boolean) => {
      const cur = dragStateRef.current;
      dragStateRef.current = null;
      setDragState(null);
      if (!commit || !cur) return;
      const curFrames = framesRef.current;
      const finalToIdx = cur.insertIdx > cur.fromIdx ? cur.insertIdx - 1 : cur.insertIdx;
      if (finalToIdx !== cur.fromIdx && finalToIdx >= 0 && finalToIdx < curFrames.length) {
        if (onReorderFrameRef.current) {
          onReorderFrameRef.current(cur.fromIdx, finalToIdx);
        } else {
          const dir: -1 | 1 = finalToIdx > cur.fromIdx ? 1 : -1;
          const steps = Math.abs(finalToIdx - cur.fromIdx);
          for (let s = 0; s < steps; s++) {
            onMoveFrameRef.current(cur.fromIdx + dir * s, dir);
          }
        }
      }
    };

    const handlePointerUp = () => finishDrag(true);
    const handlePointerCancel = () => finishDrag(false);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [Boolean(dragState)]);

  const handleStartFrameDrag = (e: React.PointerEvent<HTMLButtonElement>, idx: number, frameId: string) => {
    if (frames.length <= 1) return;
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // noop si non capturé
    }
    const cardEl = frameCardRefs.current[frameId];
    const rect = cardEl?.getBoundingClientRect();
    const initial: TimelineDragState = {
      fromIdx: idx,
      insertIdx: idx,
      pointerX: e.clientX,
      pointerY: e.clientY,
      offsetX: rect ? e.clientX - (rect.left + rect.width / 2) : 0,
      offsetY: rect ? e.clientY - (rect.top + rect.height / 2) : 0,
    };
    dragStateRef.current = initial;
    setDragState(initial);
  };

  const hasValidDropTarget =
    dragState !== null &&
    dragState.insertIdx !== dragState.fromIdx &&
    dragState.insertIdx !== dragState.fromIdx + 1;

  const draggedFrame = dragState ? frames[dragState.fromIdx] : null;

  return (
    <div className="border-t border-slate-200 bg-white px-4 py-2.5 shrink-0 flex flex-col gap-2 shadow-[0_-4px_16px_rgba(15,23,42,0.04)]">
      {/* Barre supérieure de transport & cadence */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        {/* Gauche : Sélecteur de mode Easy / Avancée + Navigation Frame */}
        <div className="flex items-center gap-2">
          {onAnimationModeChange ? (
            <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => onAnimationModeChange('easy')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                  animationMode === 'easy'
                    ? 'bg-violet-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Timeline Easy active (Frame par Frame)"
              >
                <Film className="w-3 h-3" />
                <span>Easy</span>
              </button>
              <button
                type="button"
                onClick={() => onAnimationModeChange('advanced')}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                  animationMode === 'advanced'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Passer en Timeline Avancée (Keyframes de calques)"
              >
                <Layers className="w-3 h-3" />
                <span>Avancée</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-violet-50 border border-violet-200 text-violet-800 text-[11px] font-extrabold">
              <Film className="w-3.5 h-3.5 text-violet-600" />
              <span>Timeline Easy</span>
              <span className="text-violet-400 font-normal hidden sm:inline">• Frame par Frame</span>
            </div>
          )}

          <span className="text-[11px] font-mono tabular-nums font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded-lg border border-slate-200">
            F{safeActiveIdx + 1} / {frames.length}
          </span>

          {/* Boutons Transport Précédent / Play / Suivant */}
          <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-xl border border-slate-200">
            <button
              type="button"
              disabled={safeActiveIdx === 0}
              onClick={() => onSelectFrame(0)}
              className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30 cursor-pointer transition-all"
              title="Aller à la première frame"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={safeActiveIdx === 0}
              onClick={() => onSelectFrame(Math.max(0, safeActiveIdx - 1))}
              className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30 cursor-pointer transition-all"
              title="Frame précédente (Alt+←)"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={frames.length <= 1}
              onClick={onTogglePlayPreview}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                isPlayingPreview
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-violet-600 hover:bg-violet-700 text-white shadow-2xs'
              }`}
              title="Lire / Mettre en pause l'aperçu de l'animation"
            >
              {isPlayingPreview ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isPlayingPreview ? 'Pause' : 'Lire'}</span>
            </button>
            <button
              type="button"
              disabled={safeActiveIdx >= frames.length - 1}
              onClick={() => onSelectFrame(Math.min(frames.length - 1, safeActiveIdx + 1))}
              className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30 cursor-pointer transition-all"
              title="Frame suivante (Alt+→)"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Centre / Droite : Cadence FPS + Mode Boucle + Pelure rapide + Actions Frame */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* FPS Presets + Input */}
          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl px-2 py-0.5">
            <span className="text-[10px] font-extrabold text-slate-500 mr-0.5">FPS</span>
            {[4, 8, 12, 24].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onFrameRateChange(preset)}
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                  frameRate === preset
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-500 hover:bg-slate-200/70'
                }`}
              >
                {preset}
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={24}
              value={frameRate}
              onChange={(e) =>
                onFrameRateChange(Math.max(1, Math.min(24, parseInt(e.target.value, 10) || 8)))
              }
              className="w-9 text-xs font-mono font-bold text-slate-800 bg-white border border-slate-200 rounded-md text-center outline-none ml-0.5"
              title="Images par seconde (1 à 24)"
            />
          </div>

          {/* Mode Boucle */}
          <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => onAnimationLoopChange('loop')}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                animationLoop === 'loop'
                  ? 'bg-white text-violet-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
              title="Lire en boucle infinie"
            >
              <Repeat className="w-3 h-3" />
              <span className="hidden md:inline">Boucle</span>
            </button>
            <button
              type="button"
              onClick={() => onAnimationLoopChange('ping_pong')}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                animationLoop === 'ping_pong'
                  ? 'bg-white text-violet-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
              title="Lire en aller-retour (Ping-Pong)"
            >
              <ArrowLeftRight className="w-3 h-3" />
              <span className="hidden md:inline">Aller-retour</span>
            </button>
            <button
              type="button"
              onClick={() => onAnimationLoopChange('once')}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                animationLoop === 'once'
                  ? 'bg-white text-violet-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
              title="Lire une seule fois"
            >
              <ArrowRightToLine className="w-3 h-3" />
              <span className="hidden md:inline">1×</span>
            </button>
          </div>

          {/* Toggle rapide Pelure d'oignon */}
          {hasOnion && (
            <button
              type="button"
              onClick={onToggleOnion}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border flex items-center gap-1 cursor-pointer transition-all ${
                onionEnabled
                  ? 'bg-indigo-600 text-white border-indigo-700 shadow-2xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
              title="Afficher / Masquer la pelure d'oignon (repère F-1)"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Pelure</span>
            </button>
          )}

          {/* Actions d'ajout de frame accessibles en permanence */}
          <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
            <button
              type="button"
              onClick={() => onDuplicateFrame(safeActiveIdx)}
              className="px-2.5 py-1 rounded-xl border border-violet-300 bg-violet-50 hover:bg-violet-100 text-violet-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
              title="Dupliquer la frame active (idéal pour animer la suite avec pelure)"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Dupliquer</span>
            </button>
            <button
              type="button"
              onClick={onAddEmptyFrame}
              className="px-2.5 py-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
              title="Insérer une nouvelle frame vide après la frame active"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Vide</span>
            </button>
          </div>
        </div>
      </div>

      {/* Pellicule / Filmstrip des Frames avec poignée Drag & Drop et marqueur d'insertion */}
      <div
        ref={stripRef}
        className="flex items-center gap-1.5 overflow-x-auto py-1.5 px-1"
      >
        {frames.map((fr, idx) => {
          const isActive = idx === safeActiveIdx;
          const isDraggedSource = dragState?.fromIdx === idx;
          const showInsertBarBefore = hasValidDropTarget && dragState?.insertIdx === idx;
          const shiftRight =
            hasValidDropTarget && dragState && idx >= dragState.insertIdx && idx < dragState.fromIdx;
          const shiftLeft =
            hasValidDropTarget && dragState && idx > dragState.fromIdx && idx < dragState.insertIdx;

          return (
            <React.Fragment key={fr.id}>
              {/* Barre d'insertion visuelle avant la frame */}
              {showInsertBarBefore && (
                <div
                  aria-hidden="true"
                  className="relative shrink-0 w-1.5 h-16 rounded-full bg-violet-600 shadow-[0_0_12px_rgba(124,58,237,0.75)] flex flex-col items-center justify-between -mx-0.5 transition-all"
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-violet-600 border-2 border-white -mt-1 shadow-xs" />
                  <span className="w-2.5 h-2.5 rounded-full bg-violet-600 border-2 border-white -mb-1 shadow-xs" />
                </div>
              )}

              <div
                ref={(el) => {
                  frameCardRefs.current[fr.id] = el;
                }}
                onClick={() => {
                  if (!dragState) onSelectFrame(idx);
                }}
                className={`relative group shrink-0 w-16 h-16 rounded-2xl border-2 flex items-center justify-center p-1.5 transition-all select-none ${
                  isDraggedSource
                    ? 'opacity-35 scale-95 border-dashed border-violet-400 bg-violet-50/40 cursor-grabbing'
                    : isActive
                    ? 'border-violet-600 bg-violet-50/70 shadow-sm ring-2 ring-violet-500/20 scale-[1.02] cursor-pointer'
                    : 'border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-white cursor-pointer'
                } ${shiftRight ? 'translate-x-1' : shiftLeft ? '-translate-x-1' : ''}`}
                title={`Frame ${idx + 1} (${fr.vectorPaths?.length || 0} tracés)`}
              >
                {renderFrameThumbnailSvg(fr)}

                {/* Poignée dédiée au réordonnancement par glisser-déposer (desktop & tablette) */}
                {frames.length > 1 && (
                  <button
                    type="button"
                    onPointerDown={(e) => handleStartFrameDrag(e, idx, fr.id)}
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute top-1 left-1 w-5 h-5 rounded-md flex items-center justify-center touch-none transition-all z-10 ${
                      isDraggedSource
                        ? 'bg-violet-600 text-white cursor-grabbing'
                        : 'bg-white/90 hover:bg-violet-600 text-slate-400 hover:text-white border border-slate-200/80 shadow-2xs cursor-grab opacity-80 group-hover:opacity-100'
                    }`}
                    title="Glisser pour déplacer cette frame dans la timeline"
                    aria-label={`Déplacer la frame ${idx + 1}`}
                  >
                    <GripVertical className="w-3 h-3" />
                  </button>
                )}

                <span
                  className={`absolute bottom-1 left-1 text-[9px] font-mono font-black px-1.5 py-0.2 rounded-md ${
                    isActive ? 'bg-violet-600 text-white' : 'bg-slate-200/90 text-slate-700'
                  }`}
                >
                  F{idx + 1}
                </span>

                {/* Actions rapides sur la frame au survol (masquées pendant un drag) */}
                {!dragState && (
                  <div className="absolute -top-1.5 -right-1.5 hidden group-hover:flex items-center gap-0.5 z-10">
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveFrame(idx, -1);
                        }}
                        className="w-4.5 h-4.5 rounded-full bg-white border border-slate-300 text-slate-700 flex items-center justify-center shadow-xs cursor-pointer hover:bg-slate-100"
                        title="Déplacer avant"
                      >
                        <ChevronLeft className="w-2.5 h-2.5" />
                      </button>
                    )}
                    {idx < frames.length - 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveFrame(idx, 1);
                        }}
                        className="w-4.5 h-4.5 rounded-full bg-white border border-slate-300 text-slate-700 flex items-center justify-center shadow-xs cursor-pointer hover:bg-slate-100"
                        title="Déplacer après"
                      >
                        <ChevronRight className="w-2.5 h-2.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicateFrame(idx);
                      }}
                      className="w-4.5 h-4.5 rounded-full bg-violet-600 text-white flex items-center justify-center shadow-xs cursor-pointer hover:bg-violet-700"
                      title="Dupliquer cette frame"
                    >
                      <Copy className="w-2.5 h-2.5" />
                    </button>
                    {frames.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteFrame(idx);
                        }}
                        className="w-4.5 h-4.5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-xs cursor-pointer hover:bg-rose-700"
                        title="Supprimer cette frame"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </React.Fragment>
          );
        })}

        {/* Barre d'insertion visuelle en fin de pellicule */}
        {hasValidDropTarget && dragState?.insertIdx === frames.length && (
          <div
            aria-hidden="true"
            className="relative shrink-0 w-1.5 h-16 rounded-full bg-violet-600 shadow-[0_0_12px_rgba(124,58,237,0.75)] flex flex-col items-center justify-between -mx-0.5 transition-all"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-violet-600 border-2 border-white -mt-1 shadow-xs" />
            <span className="w-2.5 h-2.5 rounded-full bg-violet-600 border-2 border-white -mb-1 shadow-xs" />
          </div>
        )}

        {/* Raccourci inline fin de pellicule */}
        <button
          type="button"
          onClick={onAddEmptyFrame}
          className="shrink-0 w-14 h-16 rounded-2xl border-2 border-dashed border-slate-300 hover:border-violet-400 bg-slate-50/70 hover:bg-violet-50/60 text-slate-500 hover:text-violet-700 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all"
          title="Ajouter une frame vide à la suite"
        >
          <Plus className="w-4 h-4" />
          <span className="text-[9px] font-bold">Frame</span>
        </button>
      </div>

      {/* Fantôme flottant suivant le pointeur/doigt pendant le glisser-déposer */}
      {dragState && draggedFrame && typeof document !== 'undefined' &&
        createPortal(
          <div
            aria-hidden="true"
            className="fixed pointer-events-none z-[10100] w-16 h-16 rounded-2xl border-2 border-violet-600 bg-white/95 shadow-2xl ring-4 ring-violet-500/25 flex items-center justify-center p-1.5 scale-105"
            style={{
              left: dragState.pointerX - dragState.offsetX - 32,
              top: dragState.pointerY - dragState.offsetY - 32,
            }}
          >
            {renderFrameThumbnailSvg(draggedFrame)}
            <span className="absolute bottom-1 left-1 text-[9px] font-mono font-black px-1.5 py-0.2 rounded-md bg-violet-600 text-white">
              F{dragState.fromIdx + 1}
            </span>
          </div>,
          document.body
        )}
    </div>
  );
}
