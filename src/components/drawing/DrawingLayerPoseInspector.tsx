import React from 'react';
import { Diamond, RotateCcw, Trash2, Crosshair, Palette, Eye, EyeOff, Check, PenTool } from 'lucide-react';
import {
  DrawingLayer,
  LayerKeyframe,
  LayerKeyframeEasing,
  VectorPath,
} from '../../types';
import {
  EvaluatedLayerPose,
  reanchorPoseForLayerPivotChange,
  resolveDefaultLayerPivot,
  resolveLayerSampleColors,
} from '../../utils/physics/advancedTimelineSolver';
import { EditableNumericValue } from '../shared/EditableNumericValue';

interface DrawingLayerPoseInspectorProps {
  activeLayer: DrawingLayer;
  layers: DrawingLayer[];
  paths: VectorPath[];
  pose: EvaluatedLayerPose;
  playheadTimeSec: number;
  autoKeyEnabled: boolean;
  isPlayingPreview: boolean;
  showAnimPivot: boolean;
  onToggleShowAnimPivot: () => void;
  activeKeyframeEasing?: LayerKeyframeEasing;
  onPoseChange: (patch: Partial<LayerKeyframe>, commitHistory: boolean) => void;
  onUpsertKeyframe: () => void;
  onDeleteActiveKeyframe: () => void;
  onResetPose: () => void;
  onBakePoseToPaths?: () => void;
  isMorphRedrawMode?: boolean;
  onToggleMorphRedrawMode?: () => void;
  onClearMorphKeyframe?: () => void;
}

const EASING_OPTIONS: { id: LayerKeyframeEasing; label: string }[] = [
  { id: 'ease_in_out', label: 'Doux (Ease In-Out)' },
  { id: 'linear', label: 'Linéaire' },
  { id: 'ease_in', label: 'Accélérer (Ease In)' },
  { id: 'ease_out', label: 'Ralentir (Ease Out)' },
  { id: 'hold', label: 'Palier (Saut net)' },
];

export const DrawingLayerPoseInspector: React.FC<DrawingLayerPoseInspectorProps> = ({
  activeLayer,
  layers,
  paths,
  pose,
  playheadTimeSec,
  autoKeyEnabled,
  isPlayingPreview,
  showAnimPivot,
  onToggleShowAnimPivot,
  activeKeyframeEasing,
  onPoseChange,
  onUpsertKeyframe,
  onDeleteActiveKeyframe,
  onResetPose,
  onBakePoseToPaths,
  isMorphRedrawMode = false,
  onToggleMorphRedrawMode,
  onClearMorphKeyframe,
}) => {
  const sampleColors = resolveLayerSampleColors(paths, activeLayer.id, layers);
  const morphStrokeCount = pose.morphedPaths?.length ?? 0;
  const strokeHex = pose.strokeColor || sampleColors.strokeColor || '#0f172a';
  const fillHex = pose.fillColor || sampleColors.fillColor || '#6366f1';
  const hasActiveKey = Boolean(pose.activeKeyframeId);
  const hasGeometryTransform =
    Math.abs(pose.x) > 0.1 ||
    Math.abs(pose.y) > 0.1 ||
    Math.abs(pose.rotation) > 0.1 ||
    Math.abs(pose.scaleX - 1) > 0.01 ||
    Math.abs(pose.scaleY - 1) > 0.01;

  return (
    <div className="bg-white p-3 rounded-2xl border border-slate-200 space-y-2.5">
      {/* Header plat mono-élévation */}
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-slate-800 truncate flex items-center gap-1.5">
            <Diamond className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className="truncate">Pose · {activeLayer.name}</span>
          </div>
          <div className="text-[10px] text-slate-500 font-mono tabular-nums mt-0.5">
            t = {playheadTimeSec.toFixed(2)}s
            {hasActiveKey ? ' · Clé active' : autoKeyEnabled ? ' · Auto-Key prêt' : ''}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={isPlayingPreview}
            onClick={onUpsertKeyframe}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer disabled:opacity-40 flex items-center gap-1 ${
              hasActiveKey
                ? 'bg-indigo-600 text-white border-indigo-700'
                : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
            }`}
            title={hasActiveKey ? 'Mettre à jour la keyframe à ce temps' : 'Créer une keyframe à ce temps'}
          >
            <Diamond className="w-2.5 h-2.5 fill-current" />
            <span>{hasActiveKey ? 'MàJ' : '+ Clé'}</span>
          </button>
          {hasActiveKey && (
            <button
              type="button"
              disabled={isPlayingPreview}
              onClick={onDeleteActiveKeyframe}
              className="p-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer disabled:opacity-40"
              title="Supprimer cette keyframe"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Transformations spatiales */}
      <div className="grid grid-cols-2 gap-1.5">
        <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px]">
          <span className="font-bold text-slate-500">X</span>
          <EditableNumericValue
            value={pose.x}
            precision={1}
            unit="px"
            onChange={(v) => onPoseChange({ x: Math.max(-300, Math.min(300, v)) }, true)}
            className="font-mono tabular-nums font-bold text-slate-800 text-right w-14"
          />
        </div>
        <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px]">
          <span className="font-bold text-slate-500">Y</span>
          <EditableNumericValue
            value={pose.y}
            precision={1}
            unit="px"
            onChange={(v) => onPoseChange({ y: Math.max(-300, Math.min(300, v)) }, true)}
            className="font-mono tabular-nums font-bold text-slate-800 text-right w-14"
          />
        </div>

        <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px]">
          <span className="font-bold text-slate-500">Rot.</span>
          <EditableNumericValue
            value={pose.rotation}
            precision={1}
            unit="°"
            onChange={(v) => onPoseChange({ rotation: Math.max(-720, Math.min(720, v)) }, true)}
            className="font-mono tabular-nums font-bold text-slate-800 text-right w-14"
          />
        </div>
        <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px]">
          <span className="font-bold text-slate-500">Opac.</span>
          <EditableNumericValue
            value={Math.round(pose.opacity * 100)}
            precision={0}
            unit="%"
            onChange={(v) => onPoseChange({ opacity: Math.max(0, Math.min(100, v)) / 100 }, true)}
            className="font-mono tabular-nums font-bold text-slate-800 text-right w-12"
          />
        </div>

        <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px]">
          <span className="font-bold text-slate-500">Éch. X</span>
          <EditableNumericValue
            value={pose.scaleX}
            precision={2}
            onChange={(v) => onPoseChange({ scaleX: Math.max(0.1, Math.min(5, v)) }, true)}
            className="font-mono tabular-nums font-bold text-slate-800 text-right w-14"
          />
        </div>
        <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px]">
          <span className="font-bold text-slate-500">Éch. Y</span>
          <EditableNumericValue
            value={pose.scaleY}
            precision={2}
            onChange={(v) => onPoseChange({ scaleY: Math.max(0.1, Math.min(5, v)) }, true)}
            className="font-mono tabular-nums font-bold text-slate-800 text-right w-14"
          />
        </div>
      </div>

      {/* Appliquer au dessin de base sans dépendre d'une keyframe */}
      {onBakePoseToPaths && hasGeometryTransform && (
        <button
          type="button"
          onClick={onBakePoseToPaths}
          className="w-full py-1 px-2 rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-[10px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          title="Appliquer définitivement cette position/rotation/échelle aux tracés du calque et remettre la pose à zéro"
        >
          <Check className="w-3 h-3" />
          <span>Appliquer au dessin du calque</span>
        </button>
      )}

      {/* Morphing de forme (Redessiner une clé vectorielle) */}
      {onToggleMorphRedrawMode && (
        <div className="pt-1.5 border-t border-slate-100 space-y-1.5">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
              <PenTool className="w-3 h-3 text-cyan-600" />
              Morphing de forme
            </span>
            {pose.hasMorphKeyframe && (
              <span className="text-[10px] font-mono font-bold text-cyan-700 bg-cyan-50 border border-cyan-200 px-1.5 py-0.5 rounded-md">
                {morphStrokeCount} trait{morphStrokeCount > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isPlayingPreview}
              onClick={onToggleMorphRedrawMode}
              className={`flex-1 py-1.5 px-2 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40 ${
                isMorphRedrawMode
                  ? 'bg-cyan-600 text-white border-cyan-700 shadow-2xs'
                  : 'bg-cyan-50/80 hover:bg-cyan-100 text-cyan-800 border-cyan-200'
              }`}
              title="Redessiner la forme vectorielle de ce calque à cet instant pour l'interpoler avec les autres clés"
            >
              <PenTool className="w-3 h-3" />
              <span>{isMorphRedrawMode ? 'Quitter dessin clé' : 'Redessiner cette clé'}</span>
            </button>
            {pose.hasMorphKeyframe && onClearMorphKeyframe && (
              <button
                type="button"
                disabled={isPlayingPreview}
                onClick={onClearMorphKeyframe}
                className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-600 cursor-pointer disabled:opacity-40 transition-colors"
                title="Réinitialiser la forme redessinée de cette clé (conserve position/rotation/échelle)"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-1.5 pt-1">
            <span className="text-[10px] font-semibold text-slate-500">Interpolation</span>
            <div className="grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded-lg">
              <button
                type="button"
                disabled={isPlayingPreview}
                onClick={() => onPoseChange({ morphInterpolationMode: 'linear' }, true)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                  (pose.morphInterpolationMode || 'linear') === 'linear'
                    ? 'bg-white text-cyan-800 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                title="Interpolation linéaire point par point"
              >
                Linéaire
              </button>
              <button
                type="button"
                disabled={isPlayingPreview}
                onClick={() => onPoseChange({ morphInterpolationMode: 'curve_length' }, true)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                  pose.morphInterpolationMode === 'curve_length'
                    ? 'bg-cyan-600 text-white shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                title="Préserve la longueur d'arc et la courbure du trait (ex: ver qui se dresse)"
              >
                Courbe &amp; Longueur
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pivot d'animation local du calque */}
      <div className="pt-1.5 border-t border-slate-100 space-y-1.5">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
            <Crosshair className="w-3 h-3 text-amber-600" />
            Pivot d'animation
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleShowAnimPivot}
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border flex items-center gap-1 cursor-pointer transition-colors ${
                showAnimPivot
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-800'
              }`}
              title={
                showAnimPivot
                  ? 'Masquer le point de pivot d’animation sur le canvas'
                  : 'Afficher le point de pivot d’animation sur le canvas pour le déplacer'
              }
            >
              {showAnimPivot ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
              <span>{showAnimPivot ? 'Visible' : 'Masqué'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const def = resolveDefaultLayerPivot(paths, activeLayer.id, layers);
                onPoseChange(reanchorPoseForLayerPivotChange(pose, def), true);
              }}
              className="text-[10px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
              title="Recentrer le pivot d'animation au centre du dessin du calque"
            >
              Centrer
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px]">
            <span className="font-bold text-slate-500">PX</span>
            <EditableNumericValue
              value={Math.round(pose.pivot.x * 1000) / 10}
              precision={1}
              unit="%"
              onChange={(v) => {
                const nextPivot = { ...pose.pivot, x: Math.max(-50, Math.min(150, v)) / 100 };
                onPoseChange(reanchorPoseForLayerPivotChange(pose, nextPivot), true);
              }}
              className="font-mono tabular-nums font-bold text-slate-800 text-right w-14"
            />
          </div>
          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px]">
            <span className="font-bold text-slate-500">PY</span>
            <EditableNumericValue
              value={Math.round(pose.pivot.y * 1000) / 10}
              precision={1}
              unit="%"
              onChange={(v) => {
                const nextPivot = { ...pose.pivot, y: Math.max(-50, Math.min(150, v)) / 100 };
                onPoseChange(reanchorPoseForLayerPivotChange(pose, nextPivot), true);
              }}
              className="font-mono tabular-nums font-bold text-slate-800 text-right w-14"
            />
          </div>
        </div>
      </div>

      {/* Couleurs & Épaisseur de trait interpolables */}
      <div className="pt-1.5 border-t border-slate-100 space-y-1.5">
        <div className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
          <Palette className="w-3 h-3 text-indigo-600" />
          Couleur & Trait (Keyframes)
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px]">
          <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 font-medium">
            <input
              type="checkbox"
              checked={pose.overrideStrokeColor}
              onChange={(e) =>
                onPoseChange(
                  {
                    overrideStrokeColor: e.target.checked,
                    strokeColor: strokeHex,
                  },
                  true
                )
              }
              className="accent-indigo-600 rounded cursor-pointer"
            />
            <span>Trait</span>
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="color"
              value={strokeHex.startsWith('#') && strokeHex.length >= 7 ? strokeHex.slice(0, 7) : '#0f172a'}
              disabled={!pose.overrideStrokeColor}
              onChange={(e) =>
                onPoseChange({ overrideStrokeColor: true, strokeColor: e.target.value }, true)
              }
              className="w-6 h-5 rounded border border-slate-300 bg-white cursor-pointer disabled:opacity-35"
            />
            <span className="text-[10px] font-mono tabular-nums text-slate-500 w-14 text-right">
              {pose.overrideStrokeColor ? strokeHex.slice(0, 7) : 'Original'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px]">
          <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 font-medium">
            <input
              type="checkbox"
              checked={pose.overrideFillColor}
              onChange={(e) =>
                onPoseChange(
                  {
                    overrideFillColor: e.target.checked,
                    fillColor: fillHex,
                  },
                  true
                )
              }
              className="accent-indigo-600 rounded cursor-pointer"
            />
            <span>Remplissage</span>
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="color"
              value={fillHex.startsWith('#') && fillHex.length >= 7 ? fillHex.slice(0, 7) : '#6366f1'}
              disabled={!pose.overrideFillColor}
              onChange={(e) =>
                onPoseChange({ overrideFillColor: true, fillColor: e.target.value }, true)
              }
              className="w-6 h-5 rounded border border-slate-300 bg-white cursor-pointer disabled:opacity-35"
            />
            <span className="text-[10px] font-mono tabular-nums text-slate-500 w-14 text-right">
              {pose.overrideFillColor ? fillHex.slice(0, 7) : 'Original'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          <span className="text-slate-600 font-medium shrink-0">Épaisseur</span>
          <input
            type="range"
            min="0.2"
            max="4"
            step="0.05"
            value={pose.strokeWidthScale}
            onChange={(e) =>
              onPoseChange({ strokeWidthScale: parseFloat(e.target.value) }, false)
            }
            onPointerUp={(e) =>
              onPoseChange(
                { strokeWidthScale: parseFloat((e.target as HTMLInputElement).value) },
                true
              )
            }
            className="w-full accent-indigo-600 h-1 bg-slate-200 rounded-lg cursor-pointer"
          />
          <span className="font-mono tabular-nums font-bold text-slate-700 w-10 text-right shrink-0">
            ×{pose.strokeWidthScale.toFixed(2)}
          </span>
        </div>
      </div>

      {/* Easing & Reset */}
      <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2">
        <select
          aria-label="Courbe d'interpolation"
          value={activeKeyframeEasing || 'ease_in_out'}
          onChange={(e) =>
            onPoseChange({ easing: e.target.value as LayerKeyframeEasing }, true)
          }
          className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-700 outline-none cursor-pointer"
          title="Courbe d'interpolation vers la clé suivante"
        >
          {EASING_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onResetPose}
          className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
          title="Réinitialiser toutes les transformations de pose"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>
    </div>
  );
};
