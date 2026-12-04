import React from 'react';
import { Dices, Eye, HeartPulse, Layers, Paintbrush, Plus, Shield, Sliders, Sparkles } from 'lucide-react';
import {
  CustomParticlePreset,
  Entity,
  EntityState,
  HealthBehaviorConfig,
  LookAtBehaviorConfig,
  ParticleEmitterBehaviorConfig,
  SceneTransitionType,
  StrokeWiggleBehaviorConfig,
} from '../../types';
import { SCENE_TRANSITION_OPTIONS } from '../rulebook/ruleBookTypes';
import { EditableNumericValue } from '../shared/EditableNumericValue';
import { ParticleInspectorSummary } from '../particles/ParticleInspectorSummary';
import { EMPTY_LIST, EMPTY_RECORD, useSceneStore } from '../../store/useSceneStore';
import { BehaviorSubSection } from './BehaviorSubSection';
import { BehaviorRuleShortcutButton } from './BehaviorRuleShortcutButton';

export function LookAtBehaviorControls({
  b,
  update,
  entityId,
  targetEntityOptions,
  entityTypeOptions,
  availableTags,
}: {
  b: LookAtBehaviorConfig;
  update: (partial: any) => void;
  entityId?: string;
  targetEntityOptions: Entity[];
  entityTypeOptions: { type: string; label: string }[];
  availableTags: string[];
}) {
  const lookMode = b.lookMode || 'rotate';
  const maxAngleVal = b.maxAngle ?? 0;
  const isFreeCone = maxAngleVal <= 0 || maxAngleVal >= 180;
  const rx = b.orbitRadius ?? 8;
  const ry = b.orbitRadiusY ?? rx;

  return (
    <div className="space-y-1.5">
      <BehaviorSubSection
        title="Mode & Cible"
        subtitle="Rotation ou orbite œil, cible suivie"
        icon={<Eye className="w-3.5 h-3.5 text-indigo-600" />}
        summaryBadge={lookMode === 'pupil_orbit' ? 'Orbite Œil' : 'Rotation'}
        persistKey={entityId ? `${entityId}:${b.id}:lookat_target` : undefined}
        defaultOpen={true}
      >
      {/* Sélecteur de mode LookAt */}
      <div className="p-2 bg-white rounded-xl border border-slate-200 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-700 text-xs">Mode de suivi</span>
          <span className="text-[10px] text-slate-400">Fonctionne aussi sur enfants</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => update({ lookMode: 'rotate' })}
            className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
              lookMode === 'rotate'
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            Rotation (Tête)
          </button>
          <button
            type="button"
            onClick={() => update({ lookMode: 'pupil_orbit' })}
            className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
              lookMode === 'pupil_orbit'
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            Orbite / Pupille (Œil)
          </button>
        </div>
      </div>

      {/* Ligne 1: Type de cible à regarder */}
      <div className="p-2 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-2">
        <span className="font-bold text-slate-700 text-xs">Cible à regarder</span>
        <select
          value={b.targetType}
          onChange={(e) => update({ targetType: e.target.value as any })}
          className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-medium text-slate-800 max-w-[190px]"
        >
          <option value="mouse">Curseur / Souris</option>
          <option value="entity">Entité précise</option>
          <option value="nearest_type">Type d'objet le plus proche</option>
          <option value="nearest_tag">Tag le plus proche (#tag)</option>
        </select>
      </div>

      {/* Ligne 2: Entité cible, Type ou Tag si applicable */}
      {b.targetType === 'entity' && (
        <div className="p-2 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-2">
          <span className="font-bold text-slate-700 text-xs">Entité visée</span>
          <select
            value={b.targetEntityId || ''}
            onChange={(e) => update({ targetEntityId: e.target.value })}
            className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-medium text-slate-800 max-w-[160px]"
          >
            <option value="">-- Choisir une entité --</option>
            {targetEntityOptions.map((ent) => (
              <option key={ent.id} value={ent.id}>
                {ent.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {b.targetType === 'nearest_type' && (
        <div className="p-2 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-2">
          <span className="font-bold text-slate-700 text-xs">Type recherché</span>
          <select
            value={b.targetEntityType || ''}
            onChange={(e) => update({ targetEntityType: e.target.value })}
            className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-medium text-slate-800 max-w-[160px]"
          >
            <option value="">-- Choisir un type --</option>
            {entityTypeOptions.map((opt) => (
              <option key={opt.type} value={opt.type}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {b.targetType === 'nearest_tag' && (
        <div className="p-2 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-2">
          <span className="font-bold text-slate-700 text-xs">Tag recherché</span>
          <input
            type="text"
            list={`tags-lookat-${b.id}`}
            placeholder="ex: ennemi, joueur..."
            value={b.targetTag || ''}
            onChange={(e) => update({ targetTag: e.target.value.replace(/^#/, '') })}
            className="w-32 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-medium text-slate-800"
          />
          <datalist id={`tags-lookat-${b.id}`}>
            {availableTags.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </div>
      )}
      </BehaviorSubSection>

      <BehaviorSubSection
        title={lookMode === 'pupil_orbit' ? 'Orbite & Réactivité' : 'Angles, Cône & Lissage'}
        subtitle="Limites, flip miroir et vitesse de suivi"
        icon={<Sliders className="w-3.5 h-3.5 text-indigo-600" />}
        summaryBadge={lookMode === 'pupil_orbit' ? `${rx}×${ry}px` : isFreeCone ? '360°' : `±${maxAngleVal}°`}
        persistKey={entityId ? `${entityId}:${b.id}:lookat_angles` : undefined}
        defaultOpen={true}
      >
      {lookMode === 'rotate' ? (
        <>
          {/* Orientation du dessin & Flip contextuel Gauche/Droite */}
          <div className="p-2 bg-white rounded-xl border border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-700 text-xs">Comportement Gauche/Droite</span>
            </div>
            <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => update({ flipMode: 'none' })}
                className={`py-1 px-2 rounded-md text-[10px] font-bold cursor-pointer transition-all ${
                  (b.flipMode || 'none') === 'none'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-white/70'
                }`}
              >
                Rotation libre 360°
              </button>
              <button
                type="button"
                onClick={() => update({ flipMode: 'flipX' })}
                className={`py-1 px-2 rounded-md text-[10px] font-bold cursor-pointer transition-all ${
                  b.flipMode === 'flipX'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-white/70'
                }`}
              >
                Flip miroir auto (Tête)
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
              <span className="text-[11px] font-semibold text-slate-600">Dessin orienté vers :</span>
              <div className="grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => update({ facingDirection: 'right' })}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                    (b.facingDirection || 'right') === 'right'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  Droite →
                </button>
                <button
                  type="button"
                  onClick={() => update({ facingDirection: 'left' })}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                    b.facingDirection === 'left'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  ← Gauche
                </button>
              </div>
            </div>

            {b.flipMode === 'flipX' && (
              <div className="pt-1 border-t border-slate-100">
                <div className="flex justify-between items-center text-[11px] text-slate-700 mb-0.5">
                  <span className="font-semibold">Zone morte flip (Anti-scintillement)</span>
                  <EditableNumericValue
                    value={b.flipDeadzone ?? 12}
                    unit="px"
                    precision={0}
                    onChange={(val) => update({ flipDeadzone: val })}
                    className="font-mono font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded text-[10px]"
                  />
                </div>
                <input
                  type="range"
                  min="0"
                  max="40"
                  step="2"
                  value={Math.max(0, Math.min(40, b.flipDeadzone ?? 12))}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) update({ flipDeadzone: v });
                  }}
                  className="w-full accent-indigo-600 h-1.5"
                />
              </div>
            )}
          </div>

          {/* Ligne 3: Décalage angulaire */}
          <div className="p-2 bg-white rounded-xl border border-slate-200">
            <div className="flex justify-between items-center text-xs text-slate-700 mb-1">
              <span className="font-bold">Décalage d'angle</span>
              <EditableNumericValue
                value={b.rotationOffset || 0}
                unit="°"
                precision={0}
                onChange={(val) => update({ rotationOffset: val })}
                className="font-mono font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded text-[11px]"
              />
            </div>
            <input
              type="range"
              min="-180"
              max="180"
              step="5"
              value={Math.max(-180, Math.min(180, b.rotationOffset || 0))}
              onChange={(e) => update({ rotationOffset: parseFloat(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          {/* Cône de rotation max (clamp autour de l'orientation de repos) */}
          <div className="p-2 bg-white rounded-xl border border-slate-200">
            <div className="flex justify-between items-center text-xs text-slate-700 mb-1">
              <div>
                <span className="font-bold">Cône de rotation max</span>
                <span className="text-[10px] text-slate-400 block">
                  Empêche une tête de faire un tour complet à l'envers
                </span>
              </div>
              <EditableNumericValue
                value={maxAngleVal}
                unit="°"
                precision={0}
                displayText={isFreeCone ? 'Libre 360°' : `±${maxAngleVal}°`}
                onChange={(val) => update({ maxAngle: val })}
                className="font-mono font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded text-[11px] shrink-0"
              />
            </div>
            <input
              type="range"
              min="0"
              max="180"
              step="5"
              value={Math.max(0, Math.min(180, maxAngleVal))}
              onChange={(e) => update({ maxAngle: parseFloat(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>
        </>
      ) : (
        <>
          {/* Orbite horizontale (X) */}
          <div className="p-2 bg-white rounded-xl border border-slate-200">
            <div className="flex justify-between items-center text-xs text-slate-700 mb-1">
              <div>
                <span className="font-bold">Rayon horizontal (Orbite X)</span>
                <span className="text-[10px] text-slate-400 block">
                  Amplitude de glissement gauche/droite de la pupille
                </span>
              </div>
              <EditableNumericValue
                value={rx}
                unit="px"
                precision={0}
                onChange={(val) => update({ orbitRadius: val })}
                className="font-mono font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded text-[11px]"
              />
            </div>
            <input
              type="range"
              min="1"
              max="50"
              step="1"
              value={Math.max(1, Math.min(50, rx))}
              onChange={(e) => update({ orbitRadius: parseFloat(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          {/* Orbite verticale (Y) */}
          <div className="p-2 bg-white rounded-xl border border-slate-200">
            <div className="flex justify-between items-center text-xs text-slate-700 mb-1">
              <div>
                <span className="font-bold">Rayon vertical (Orbite Y)</span>
                <span className="text-[10px] text-slate-400 block">
                  Amplitude haut/bas (utile pour des yeux ovales)
                </span>
              </div>
              <EditableNumericValue
                value={ry}
                unit="px"
                precision={0}
                onChange={(val) => update({ orbitRadiusY: val })}
                className="font-mono font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded text-[11px]"
              />
            </div>
            <input
              type="range"
              min="1"
              max="50"
              step="1"
              value={Math.max(1, Math.min(50, ry))}
              onChange={(e) => update({ orbitRadiusY: parseFloat(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>
        </>
      )}

      {/* Ligne 4: Lissage / Réactivité */}
      <div className="p-2 bg-white rounded-xl border border-slate-200">
        <div className="flex justify-between items-center text-xs text-slate-700 mb-1">
          <div>
            <span className="font-bold">
              {lookMode === 'pupil_orbit' ? 'Réactivité du regard' : 'Lissage angulaire'}
            </span>
            <span className="text-[10px] text-slate-400 block">
              {lookMode === 'pupil_orbit'
                ? '0 = suivi instantané, sinon glissement fluide'
                : '0 = instantané, sinon vitesse de pivot'}
            </span>
          </div>
          <EditableNumericValue
            value={b.smoothSpeed || 0}
            unit="°/s"
            precision={0}
            onChange={(val) => update({ smoothSpeed: val })}
            className="font-mono font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded text-[11px]"
          />
        </div>
        <input
          type="range"
          min="0"
          max="720"
          step="30"
          value={Math.max(0, Math.min(720, b.smoothSpeed || 0))}
          onChange={(e) => update({ smoothSpeed: parseFloat(e.target.value) })}
          className="w-full accent-indigo-600"
        />
      </div>
      </BehaviorSubSection>
    </div>
  );
}

export function ParticleEmitterBehaviorControls({
  b,
  update,
  customParticles,
  onOpenParticleEditor,
}: {
  b: ParticleEmitterBehaviorConfig;
  update: (partial: any) => void;
  customParticles: CustomParticlePreset[];
  onOpenParticleDrawer?: (editingPreset?: CustomParticlePreset) => void;
  onOpenParticleEditor: (initialView?: 'studio' | 'draw_custom') => void;
  onDeleteCustomParticle?: (presetId: string) => void;
  targetEntityOptions?: Entity[];
  entityTypeOptions?: { type: string; label: string }[];
  availableTags?: string[];
}) {
  const selectedCustomIds: string[] =
    b.customParticleIds && b.customParticleIds.length > 0
      ? b.customParticleIds
      : b.customParticleId
      ? [b.customParticleId]
      : [];

  return (
    <ParticleInspectorSummary
      mode="emitter"
      customParticles={customParticles}
      summary={{
        shape: b.shape || 'circle',
        customParticleIds: selectedCustomIds,
        color: b.color || '#f59e0b',
        color2: b.color2,
        colorMode: b.colorMode,
        rate: b.rate ?? 14,
        rateMax: b.rateMax,
        speed: b.speed ?? 140,
        speedMax: b.speedMax,
        size: b.size ?? 6,
        sizeMax: b.sizeMax,
        lifetime: b.lifetime ?? 0.8,
        lifetimeMax: b.lifetimeMax,
        gravity: b.gravity ?? 160,
        spread: b.spread ?? 60,
        angle: b.angle ?? -90,
        directionMode: b.directionMode,
        emissionShape: b.emissionShape,
        anchor: b.anchor,
        anchorBoundsSource: b.anchorBoundsSource,
        offsetX: b.offsetX,
        offsetY: b.offsetY,
        emitterDuration: b.emitterDuration,
        emitterLoop: b.emitterLoop,
        initialBurstCount: b.initialBurstCount,
        burstInterval: b.burstInterval,
        burstCount: b.burstCount,
      }}
      onOpenStudio={(view) => onOpenParticleEditor(view)}
      onApplySavedPreset={(mapped) =>
        update({
          shape: mapped.shape,
          customParticleId: mapped.customParticleId,
          customParticleIds: mapped.customParticleIds,
          customParticleMode: mapped.customParticleMode,
          useParticleTint: mapped.useParticleTint,
          color: mapped.color,
          color2: mapped.color2,
          colorMode: mapped.colorMode,
          rate: mapped.rate ?? b.rate,
          rateMax: mapped.rateMax,
          speed: mapped.speed,
          speedMax: mapped.speedMax,
          size: mapped.size,
          sizeMax: mapped.sizeMax,
          endSizeScale: mapped.endSizeScale,
          lifetime: mapped.lifetime,
          lifetimeMax: mapped.lifetimeMax,
          gravity: mapped.gravity,
          drag: mapped.drag,
          opacityStart: mapped.opacityStart,
          opacityEnd: mapped.opacityEnd,
          spinSpeed: mapped.spinSpeed,
          spread: mapped.spread,
          angle: mapped.angle,
          directionMode: mapped.directionMode,
          directionTargetMode: mapped.directionTargetMode,
          directionTargetEntityId: mapped.directionTargetEntityId,
          directionTargetEntityType: mapped.directionTargetEntityType,
          directionTargetTag: mapped.directionTargetTag,
          offsetX: mapped.offsetX ?? b.offsetX,
          offsetY: mapped.offsetY ?? b.offsetY,
          anchor: mapped.anchor ?? b.anchor,
          anchorBoundsSource: mapped.anchorBoundsSource ?? b.anchorBoundsSource,
          followRotation: mapped.followRotation ?? b.followRotation,
          emissionShape: mapped.emissionShape,
          emissionRadius: mapped.emissionRadius,
          emissionWidth: mapped.emissionWidth,
          emissionHeight: mapped.emissionHeight,
          emitterDuration: mapped.emitterDuration,
          emitterLoop: mapped.emitterLoop,
          initialBurstCount: mapped.initialBurstCount,
          burstInterval: mapped.burstInterval,
          burstCount: mapped.burstCount,
        })
      }
    />
  );
}

export function HealthBehaviorControls({
  b,
  update,
  entityId,
  availableTags,
  stateList,
  onQuickCreateState,
  onEditStateDrawing,
}: {
  b: HealthBehaviorConfig;
  update: (partial: any) => void;
  entityId?: string;
  availableTags: string[];
  stateList: EntityState[];
  onQuickCreateState?: (suggestedName: string, folderName?: string) => string;
  onEditStateDrawing?: (stateId: string) => void;
}) {
  const scenes = useSceneStore((s) => s.scenes || EMPTY_LIST);
  const activeSceneId = useSceneStore((s) => s.activeSceneId);

  const vulTop = b.vulnerableTop !== false;
  const vulBottom = b.vulnerableBottom !== false;
  const vulLeft = b.vulnerableLeft !== false;
  const vulRight = b.vulnerableRight !== false;
  const onDeath = b.onDeath || 'destroy';
  const linkedHealthStates = [b.hurtStateId, b.recoverStateId, b.deathStateId].filter(Boolean).length;

  return (
    <div className="space-y-1.5">
      <BehaviorSubSection
        title="PV & Danger"
        subtitle="Points de vie max et tag blessant"
        icon={<HeartPulse className="w-3.5 h-3.5 text-rose-600" />}
        summaryBadge={`${b.maxHp ?? 3} PV${b.damageTag ? ` • #${b.damageTag}` : ''}`}
        persistKey={entityId ? `${entityId}:${b.id}:health_hp` : undefined}
        defaultOpen={true}
        ruleShortcuts={
          <BehaviorRuleShortcutButton
            entityId={entityId}
            triggerType="collision"
            triggerPhase="enter"
            label="Dégât / Contact"
          />
        }
      >
      {/* Points de vie max */}
      <div className="p-2 bg-white rounded-xl border border-slate-200">
        <div className="flex justify-between items-center text-xs text-slate-700 mb-1">
          <span className="font-bold">Points de vie max (PV)</span>
          <EditableNumericValue
            value={b.maxHp ?? 3}
            unit="PV"
            precision={0}
            onChange={(val) => update({ maxHp: val })}
            className="font-mono font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded text-[11px]"
          />
        </div>
        <input
          type="range"
          min="1"
          max="20"
          step="1"
          value={Math.max(1, Math.min(20, b.maxHp ?? 3))}
          onChange={(e) => {
            const v = parseInt(e.target.value, 10);
            if (Number.isFinite(v)) update({ maxHp: v });
          }}
          className="w-full accent-rose-500"
        />
      </div>

      {/* Tag danger au contact */}
      <div className="p-2 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-2">
        <div>
          <span className="font-bold text-slate-700 text-xs block">Tag de danger (#tag)</span>
          <span className="text-[10px] text-slate-400">Entités ou calques colliders qui blessent</span>
        </div>
        <input
          type="text"
          list={`tags-health-${b.id}`}
          placeholder="ex: danger, ennemi"
          value={b.damageTag || ''}
          onChange={(e) => update({ damageTag: e.target.value.replace(/^#/, '') })}
          className="w-32 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-medium text-slate-800"
        />
        <datalist id={`tags-health-${b.id}`}>
          {availableTags.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </div>
      </BehaviorSubSection>

      {/* Côtés vulnérables / immunisés (style Goomba) */}
      <BehaviorSubSection
        title="Côtés vulnérables & Knockback"
        subtitle="Directions protégées, invincibilité et recul"
        icon={<Shield className="w-3.5 h-3.5 text-rose-600" />}
        summaryBadge={`${b.knockbackForce ?? 220} px/s`}
        persistKey={entityId ? `${entityId}:${b.id}:health_sides` : undefined}
        defaultOpen={false}
      >
      <div className="p-2 bg-white rounded-xl border border-slate-200 space-y-2">
        <div>
          <span className="font-bold text-slate-700 text-xs block">Côtés vulnérables aux dégâts</span>
          <span className="text-[10px] text-slate-400">
            Décochez un côté pour le rendre immunisé (ex : décochez Haut pour écraser un ennemi)
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1 max-w-[210px] mx-auto">
          <div />
          <button
            type="button"
            onClick={() => update({ vulnerableTop: !vulTop })}
            className={`py-1 px-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-all ${
              vulTop
                ? 'bg-rose-50 border-rose-300 text-rose-800'
                : 'bg-emerald-50 border-emerald-300 text-emerald-800'
            }`}
          >
            {vulTop ? '↑ Haut (Vuln.)' : '🛡️ Haut'}
          </button>
          <div />
          <button
            type="button"
            onClick={() => update({ vulnerableLeft: !vulLeft })}
            className={`py-1 px-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-all ${
              vulLeft
                ? 'bg-rose-50 border-rose-300 text-rose-800'
                : 'bg-emerald-50 border-emerald-300 text-emerald-800'
            }`}
          >
            {vulLeft ? '← Gauche' : '🛡️ Gauche'}
          </button>
          <div className="flex items-center justify-center text-[10px] font-black text-slate-400">
            {vulTop && vulBottom && vulLeft && vulRight ? '4/4' : '🛡️'}
          </div>
          <button
            type="button"
            onClick={() => update({ vulnerableRight: !vulRight })}
            className={`py-1 px-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-all ${
              vulRight
                ? 'bg-rose-50 border-rose-300 text-rose-800'
                : 'bg-emerald-50 border-emerald-300 text-emerald-800'
            }`}
          >
            {vulRight ? 'Droite →' : '🛡️ Droite'}
          </button>
          <div />
          <button
            type="button"
            onClick={() => update({ vulnerableBottom: !vulBottom })}
            className={`py-1 px-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-all ${
              vulBottom
                ? 'bg-rose-50 border-rose-300 text-rose-800'
                : 'bg-emerald-50 border-emerald-300 text-emerald-800'
            }`}
          >
            {vulBottom ? '↓ Bas' : '🛡️ Bas'}
          </button>
          <div />
        </div>

        <div className="flex items-center justify-between pt-1 border-t border-slate-100">
          <div>
            <div className="font-bold text-slate-700 text-[11px]">Immunisé en haut si saut descendant</div>
            <div className="text-[9px] text-slate-400">Bloque le dégât quand on retombe sur la cible (vy &gt; 0)</div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(b.immuneTopWhenFalling)}
            onChange={(e) => update({ immuneTopWhenFalling: e.target.checked })}
            className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
          />
        </div>
      </div>

      {/* Durée d'invincibilité & effet visuel optionnel */}
      <div className="p-2 bg-white rounded-xl border border-slate-200 space-y-2">
        <div>
          <div className="flex justify-between items-center text-xs text-slate-700 mb-1">
            <span className="font-bold">Invincibilité après choc</span>
            <EditableNumericValue
              value={b.damageCooldown ?? 1.0}
              unit="s"
              precision={1}
              onChange={(val) => update({ damageCooldown: val })}
              className="font-mono font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded text-[11px]"
            />
          </div>
          <input
            type="range"
            min="0.2"
            max="4.0"
            step="0.1"
            value={Math.max(0.2, Math.min(4.0, b.damageCooldown ?? 1.0))}
            onChange={(e) => update({ damageCooldown: parseFloat(e.target.value) })}
            className="w-full accent-indigo-600"
          />
        </div>
        <div className="flex items-center justify-between pt-1.5 border-t border-slate-100">
          <div>
            <div className="font-bold text-slate-700 text-[11px]">Clignotement d'opacité aux dégâts</div>
            <div className="text-[9px] text-slate-400">Désactivé par défaut (activer pour un clignotement auto)</div>
          </div>
          <input
            type="checkbox"
            checked={b.blinkOnDamage === true}
            onChange={(e) => update({ blinkOnDamage: e.target.checked })}
            className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
          />
        </div>
      </div>

      {/* Recul (Knockback) */}
      <div className="p-2 bg-white rounded-xl border border-slate-200">
        <div className="flex justify-between items-center text-xs text-slate-700 mb-1">
          <span className="font-bold">Recul au choc (Knockback)</span>
          <EditableNumericValue
            value={b.knockbackForce ?? 220}
            unit="px/s"
            precision={0}
            onChange={(val) => update({ knockbackForce: val })}
            className="font-mono font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded text-[11px]"
          />
        </div>
        <input
          type="range"
          min="0"
          max="600"
          step="20"
          value={Math.max(0, Math.min(600, b.knockbackForce ?? 220))}
          onChange={(e) => update({ knockbackForce: parseFloat(e.target.value) })}
          className="w-full accent-indigo-600"
        />
      </div>
      </BehaviorSubSection>

      {/* État Blessé temporaire */}
      <BehaviorSubSection
        title="États & Action à 0 PV"
        subtitle="Blessure, mort, transition scène et jauge"
        icon={<Layers className="w-3.5 h-3.5 text-rose-600" />}
        summaryBadge={linkedHealthStates > 0 ? `${linkedHealthStates} états` : onDeath}
        persistKey={entityId ? `${entityId}:${b.id}:health_death` : undefined}
        defaultOpen={true}
        tone="rose"
        ruleShortcuts={
          <BehaviorRuleShortcutButton
            entityId={entityId}
            triggerType="state_change"
            triggerPhase="state_enter"
            label="Changement d'état PV"
          />
        }
      >
      <div className="p-2 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <span className="font-bold text-slate-700 text-xs block">État « Blessé » (Optionnel)</span>
          <span className="text-[10px] text-slate-400">Protégé par le garde-fou pendant l'invincibilité</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <select
            value={b.hurtStateId || ''}
            onChange={(e) => update({ hurtStateId: e.target.value || undefined })}
            className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-medium text-slate-800 max-w-[125px]"
          >
            <option value="">-- Aucun --</option>
            {stateList.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
          {onQuickCreateState && (
            <button
              type="button"
              onClick={() => {
                const createdId = onQuickCreateState('Blessé', 'Santé');
                if (createdId) update({ hurtStateId: createdId });
              }}
              className="p-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg cursor-pointer"
              title="Créer et lier l'état « Blessé »"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
          {b.hurtStateId && onEditStateDrawing && (
            <button
              type="button"
              onClick={() => onEditStateDrawing(b.hurtStateId!)}
              className="p-1 bg-slate-50 hover:bg-indigo-100 text-indigo-700 border border-slate-200 rounded-lg cursor-pointer"
              title="Dessiner l'état « Blessé »"
            >
              <Paintbrush className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* État de retour après blessure */}
      {b.hurtStateId && (
        <div className="p-2 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <span className="font-bold text-slate-700 text-xs block">Retour après blessure</span>
            <span className="text-[10px] text-slate-400">Redonne la main au contrôleur</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <select
              value={b.recoverStateId || ''}
              onChange={(e) => update({ recoverStateId: e.target.value || undefined })}
              className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-medium text-slate-800 max-w-[125px]"
            >
              <option value="">État précédent (auto)</option>
              {stateList.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
            {b.recoverStateId && onEditStateDrawing && (
              <button
                type="button"
                onClick={() => onEditStateDrawing(b.recoverStateId!)}
                className="p-1 bg-slate-50 hover:bg-indigo-100 text-indigo-700 border border-slate-200 rounded-lg cursor-pointer"
                title="Dessiner cet état"
              >
                <Paintbrush className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Action à 0 PV */}
      <div className="p-2 bg-white rounded-xl border border-slate-200 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-slate-700 text-xs">Quand PV = 0</span>
          <select
            value={onDeath}
            onChange={(e) => update({ onDeath: e.target.value as any })}
            className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-medium text-slate-800 max-w-[175px]"
          >
            <option value="destroy">Détruire l'entité</option>
            <option value="change_state">Passer à un état (Mort)</option>
            <option value="restart_scene">Recharger la scène actuelle</option>
            <option value="change_scene">Aller à une autre scène</option>
            <option value="none">Ne rien faire (0 PV)</option>
          </select>
        </div>

        {(onDeath === 'change_state' || onDeath === 'restart_scene' || onDeath === 'change_scene') && (
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <span className="font-bold text-slate-700 text-[11px] min-w-0 truncate">
              {onDeath === 'change_state' ? 'État « Mort / K.O. »' : 'État animation Mort (optionnel)'}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <select
                value={b.deathStateId || ''}
                onChange={(e) => update({ deathStateId: e.target.value || undefined })}
                className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-medium text-slate-800 max-w-[125px]"
              >
                <option value="">-- Aucun --</option>
                {stateList.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
              {onQuickCreateState && (
                <button
                  type="button"
                  onClick={() => {
                    const createdId = onQuickCreateState('Mort', 'Santé');
                    if (createdId) update({ deathStateId: createdId });
                  }}
                  className="p-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg cursor-pointer"
                  title="Créer et lier l'état « Mort »"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
              {b.deathStateId && onEditStateDrawing && (
                <button
                  type="button"
                  onClick={() => onEditStateDrawing(b.deathStateId!)}
                  className="p-1 bg-slate-50 hover:bg-indigo-100 text-indigo-700 border border-slate-200 rounded-lg cursor-pointer"
                  title="Dessiner l'état « Mort »"
                >
                  <Paintbrush className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {(onDeath === 'restart_scene' || onDeath === 'change_scene') && (
          <div className="space-y-2 pt-1.5 border-t border-slate-100">
            {onDeath === 'change_scene' && (
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-700 text-[11px]">Scène cible</span>
                <select
                  value={b.deathTargetSceneId || scenes.find((s) => s.id !== activeSceneId)?.id || scenes[0]?.id || ''}
                  onChange={(e) => update({ deathTargetSceneId: e.target.value || undefined })}
                  className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-medium text-slate-800 max-w-[160px]"
                >
                  {scenes.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <div className="flex justify-between items-center text-[11px] text-slate-700 mb-0.5">
                <span className="font-bold">Délai avant transition (anim. Mort)</span>
                <EditableNumericValue
                  value={b.deathDelaySec ?? 0}
                  unit="s"
                  precision={2}
                  onChange={(val) => update({ deathDelaySec: val })}
                  className="font-mono font-bold text-rose-600"
                />
              </div>
              <input
                type="range"
                min="0"
                max="5"
                step="0.1"
                value={Math.max(0, Math.min(5, b.deathDelaySec ?? 0))}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (Number.isFinite(v)) update({ deathDelaySec: v });
                }}
                className="w-full accent-rose-500 cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-700 text-[11px]">Bloquer les contrôles pendant le délai</div>
                <div className="text-[9px] text-slate-400">Empêche de bouger durant l'animation de mort</div>
              </div>
              <input
                type="checkbox"
                checked={b.disableControlsOnDeath !== false}
                onChange={(e) => update({ disableControlsOnDeath: e.target.checked })}
                className="w-4 h-4 accent-rose-500 rounded cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-[1fr_76px] gap-1.5 items-end">
              <div>
                <label className="text-[10px] font-bold text-slate-600 block mb-0.5">Transition de scène</label>
                <select
                  value={b.deathSceneTransition || 'fade'}
                  onChange={(e) => update({ deathSceneTransition: e.target.value as SceneTransitionType })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-800"
                >
                  {SCENE_TRANSITION_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-600 block mb-0.5">Durée (s)</label>
                <input
                  type="number"
                  step="any"
                  value={b.deathSceneTransitionDuration ?? 0.45}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) update({ deathSceneTransitionDuration: v });
                  }}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono text-slate-800"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Afficher barre / cœurs en jeu */}
      <div className="flex items-center justify-between p-2 bg-white rounded-xl border border-slate-200">
        <div>
          <div className="font-bold text-slate-700 text-xs">Afficher les PV en Mode Play</div>
          <div className="text-[10px] text-slate-400">Cœurs / jauge au-dessus de l'objet</div>
        </div>
        <input
          type="checkbox"
          checked={b.showHealthBar !== false}
          onChange={(e) => update({ showHealthBar: e.target.checked })}
          className="w-4 h-4 accent-rose-500 rounded cursor-pointer"
        />
      </div>
      </BehaviorSubSection>
    </div>
  );
}

export function StrokeWiggleBehaviorControls({
  b,
  update,
  entityId,
}: {
  b: StrokeWiggleBehaviorConfig;
  update: (partial: any) => void;
  entityId?: string;
}) {
  const initialGameVariables = useSceneStore((s) => s.initialGameVariables || EMPTY_RECORD);
  const variableNames = Array.from(new Set(['score', ...Object.keys(initialGameVariables)])).sort();
  const hasCustomStep = b.segmentStep !== undefined && b.segmentStep > 0;
  const hasVarBinding = Boolean(b.amplitudeVariableName || b.fpsVariableName);

  const fpsVal = Math.max(0, Math.min(24, Math.round(b.fps ?? 6)));
  const frameCountVal = Math.max(1, Math.min(6, Math.round(b.frameCount ?? 4)));
  const isStatic = fpsVal === 0 || frameCountVal <= 1;

  const lastActiveRef = React.useRef<{ fps: number; frameCount: number }>({
    fps: fpsVal > 0 ? fpsVal : 6,
    frameCount: frameCountVal > 1 ? frameCountVal : 4,
  });
  if (fpsVal > 0) lastActiveRef.current.fps = fpsVal;
  if (frameCountVal > 1) lastActiveRef.current.frameCount = frameCountVal;

  return (
    <div className="space-y-1.5">
      <BehaviorSubSection
        title="Amplitude & Rythme"
        subtitle="Intensité, cadence FPS et boucles"
        icon={<Sparkles className="w-3.5 h-3.5 text-cyan-600" />}
        summaryBadge={isStatic ? `${b.amplitude ?? 2.2}px • Statique` : `${b.amplitude ?? 2.2}px • ${fpsVal}Hz`}
        persistKey={entityId ? `${entityId}:${b.id}:wiggle_rhythm` : undefined}
        defaultOpen={true}
      >
      {/* Mode Animé / Statique */}
      <div className="p-2 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-2">
        <div>
          <span className="font-bold text-slate-700 text-xs block">Mode</span>
          <span className="text-[10px] text-slate-400 block">
            {isStatic ? 'Déformation crayon figée' : 'Animation en boucle'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() =>
              update({
                fps: fpsVal > 0 ? fpsVal : lastActiveRef.current.fps || 6,
                frameCount: frameCountVal > 1 ? frameCountVal : lastActiveRef.current.frameCount || 4,
              })
            }
            className={`py-1 px-2.5 rounded-md text-[10px] font-bold cursor-pointer transition-all ${
              !isStatic
                ? 'bg-cyan-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-white/70'
            }`}
          >
            Animé
          </button>
          <button
            type="button"
            onClick={() => update({ fps: 0 })}
            className={`py-1 px-2.5 rounded-md text-[10px] font-bold cursor-pointer transition-all ${
              isStatic
                ? 'bg-cyan-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-white/70'
            }`}
          >
            Statique
          </button>
        </div>
      </div>

      {/* Amplitude */}
      <div className="p-2 bg-white rounded-xl border border-slate-200">
        <div className="flex justify-between items-center text-xs text-slate-700 mb-1">
          <span className="font-bold">Amplitude du tremblement</span>
          <EditableNumericValue
            value={b.amplitude ?? 2.2}
            precision={1}
            onChange={(val) => update({ amplitude: val })}
            className="font-mono font-bold text-cyan-700 bg-cyan-50 px-1.5 py-0.5 rounded text-[11px]"
          />
        </div>
        <input
          type="range"
          min="0"
          max="15"
          step="0.2"
          value={Math.max(0, Math.min(15, b.amplitude ?? 2.2))}
          onChange={(e) => update({ amplitude: parseFloat(e.target.value) })}
          className="w-full accent-cyan-600 cursor-pointer"
        />
      </div>

      {/* Fréquence FPS */}
      <div className="p-2 bg-white rounded-xl border border-slate-200">
        <div className="flex justify-between items-center text-xs text-slate-700 mb-1">
          <div>
            <span className="font-bold">Rythme (FPS)</span>
            <span className="text-[10px] text-slate-400 block">
              0 Hz = figé · 4–8 Hz = crayonné naturel
            </span>
          </div>
          <EditableNumericValue
            value={fpsVal}
            unit="Hz"
            precision={0}
            displayText={fpsVal === 0 ? '0 Hz (Statique)' : `${fpsVal} Hz`}
            onChange={(val) => update({ fps: Math.max(0, Math.min(24, Math.round(val))) })}
            className="font-mono font-bold text-cyan-700 bg-cyan-50 px-1.5 py-0.5 rounded text-[11px] shrink-0"
          />
        </div>
        <input
          type="range"
          min="0"
          max="24"
          step="1"
          value={fpsVal}
          onChange={(e) => update({ fps: parseInt(e.target.value, 10) })}
          className="w-full accent-cyan-600 cursor-pointer"
        />
      </div>

      {/* Nombre de variantes pré-calculées */}
      <div className="p-2 bg-white rounded-xl border border-slate-200">
        <div className="flex justify-between items-center text-xs text-slate-700 mb-1">
          <span className="font-bold">Variantes en boucle</span>
          <EditableNumericValue
            value={frameCountVal}
            unit={frameCountVal <= 1 ? 'tracé' : 'tracés'}
            precision={0}
            displayText={frameCountVal <= 1 ? '1 tracé (Statique)' : `${frameCountVal} tracés`}
            onChange={(val) => update({ frameCount: Math.max(1, Math.min(6, Math.round(val))) })}
            className="font-mono font-bold text-cyan-700 bg-cyan-50 px-1.5 py-0.5 rounded text-[11px]"
          />
        </div>
        <input
          type="range"
          min="1"
          max="6"
          step="1"
          value={frameCountVal}
          onChange={(e) => update({ frameCount: parseInt(e.target.value, 10) })}
          className="w-full accent-cyan-600 cursor-pointer"
        />
      </div>
      </BehaviorSubSection>

      {/* Finesse / Longueur d'onde (preset ou pas exact en px) */}
      <BehaviorSubSection
        title="Longueur d'onde & Direction"
        subtitle="Espacement des vibrations, lissage et axe"
        icon={<Sliders className="w-3.5 h-3.5 text-cyan-600" />}
        summaryBadge={hasCustomStep ? `${b.segmentStep}px` : b.detail || 'medium'}
        persistKey={entityId ? `${entityId}:${b.id}:wiggle_wave` : undefined}
        defaultOpen={true}
      >
      <div className="p-2 bg-white rounded-xl border border-slate-200 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-700 text-xs">Espacement des vibrations</span>
          {hasCustomStep && (
            <button
              type="button"
              onClick={() => update({ segmentStep: undefined })}
              className="text-[10px] font-semibold text-cyan-700 hover:underline cursor-pointer"
            >
              Revenir aux préréglages
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-lg">
          {([
            { id: 'low', label: 'Douce', step: 38 },
            { id: 'medium', label: 'Normale', step: 20 },
            { id: 'high', label: 'Nerveuse', step: 10 },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => update({ detail: opt.id, segmentStep: undefined })}
              className={`py-1 px-2 rounded-md text-[10px] font-bold cursor-pointer transition-all ${
                !hasCustomStep && (b.detail || 'medium') === opt.id
                  ? 'bg-cyan-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div>
          <div className="flex justify-between items-center text-[11px] text-slate-600 mb-0.5">
            <span>Longueur d&apos;onde (px)</span>
            <EditableNumericValue
              value={b.segmentStep ?? ((b.detail || 'medium') === 'low' ? 38 : (b.detail || 'medium') === 'high' ? 10 : 20)}
              unit="px"
              precision={0}
              displayText={
                hasCustomStep
                  ? `${b.segmentStep}px`
                  : `Auto (${(b.detail || 'medium') === 'low' ? 38 : (b.detail || 'medium') === 'high' ? 10 : 20}px)`
              }
              onChange={(val) => update({ segmentStep: val })}
              className="font-mono font-bold text-cyan-700"
            />
          </div>
          <input
            type="range"
            min="4"
            max="80"
            step="2"
            value={Math.max(
              4,
              Math.min(80, b.segmentStep ?? ((b.detail || 'medium') === 'low' ? 38 : (b.detail || 'medium') === 'high' ? 10 : 20))
            )}
            onChange={(e) => update({ segmentStep: parseInt(e.target.value, 10) })}
            className="w-full accent-cyan-600 cursor-pointer"
          />
          <span className="text-[10px] text-slate-400 block">
            Plus la valeur est grande, plus les crêtes d&apos;ondulation sont espacées
          </span>
        </div>

        {/* Lissage de l'onde */}
        <div className="pt-1 border-t border-slate-100">
          <div className="flex justify-between items-center text-xs text-slate-700 mb-0.5">
            <div>
              <span className="font-bold">Lissage de l&apos;onde</span>
              <span className="text-[10px] text-slate-400 block">Anguleux (0%) ↔ Ondulation souple (100%)</span>
            </div>
            <EditableNumericValue
              value={Math.round((b.smoothness ?? 0.75) * 100)}
              unit="%"
              precision={0}
              onChange={(pct) => update({ smoothness: pct / 100 })}
              className="font-mono font-bold text-cyan-700 bg-cyan-50 px-1.5 py-0.5 rounded text-[11px] shrink-0"
            />
          </div>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={Math.max(0, Math.min(1, b.smoothness ?? 0.75))}
            onChange={(e) => update({ smoothness: parseFloat(e.target.value) })}
            className="w-full accent-cyan-600 cursor-pointer"
          />
        </div>

        {/* Direction de vibration */}
        <div className="pt-1 border-t border-slate-100">
          <span className="font-bold text-slate-700 text-xs block mb-1">Direction de déformation</span>
          <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-lg">
            {([
              { id: 'xy', label: 'Libre X/Y' },
              { id: 'normal', label: 'Normale' },
              { id: 'mixed', label: 'Mixte' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => update({ displacementMode: opt.id })}
                className={`py-1 px-1.5 rounded-md text-[10px] font-bold cursor-pointer transition-all ${
                  (b.displacementMode || 'xy') === opt.id
                    ? 'bg-cyan-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-white/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      </BehaviorSubSection>

      {/* Contrôles avancés : Anisotropie verticale, Stabilité des bouts & Graine */}
      <BehaviorSubSection
        title="Avancé & Graine"
        subtitle="Échelle Y/X, bouts et graine aléatoire"
        icon={<Dices className="w-3.5 h-3.5 text-cyan-600" />}
        summaryBadge={`#${b.seed ?? 0}`}
        persistKey={entityId ? `${entityId}:${b.id}:wiggle_advanced` : undefined}
        defaultOpen={false}
      >
      <div className="p-2 bg-white rounded-xl border border-slate-200 space-y-2">
        <div>
          <div className="flex justify-between items-center text-xs text-slate-700 mb-0.5">
            <span className="font-bold">Échelle verticale (Y / X)</span>
            <EditableNumericValue
              value={b.verticalScale ?? 1}
              precision={1}
              displayText={`×${(b.verticalScale ?? 1).toFixed(1)}`}
              onChange={(val) => update({ verticalScale: val })}
              className="font-mono font-bold text-cyan-700 bg-cyan-50 px-1.5 py-0.5 rounded text-[11px]"
            />
          </div>
          <input
            type="range"
            min="0"
            max="2"
            step="0.1"
            value={Math.max(0, Math.min(2, b.verticalScale ?? 1))}
            onChange={(e) => update({ verticalScale: parseFloat(e.target.value) })}
            className="w-full accent-cyan-600 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between items-center text-xs text-slate-700 mb-0.5">
            <div>
              <span className="font-bold">Stabilité des extrémités</span>
              <span className="text-[10px] text-slate-400 block">Ancre les bouts sur les traits ouverts</span>
            </div>
            <EditableNumericValue
              value={Math.round((b.endpointStability ?? 0) * 100)}
              unit="%"
              precision={0}
              onChange={(pct) => update({ endpointStability: pct / 100 })}
              className="font-mono font-bold text-cyan-700 bg-cyan-50 px-1.5 py-0.5 rounded text-[11px] shrink-0"
            />
          </div>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={Math.max(0, Math.min(1, b.endpointStability ?? 0))}
            onChange={(e) => update({ endpointStability: parseFloat(e.target.value) })}
            className="w-full accent-cyan-600 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between items-center text-xs text-slate-700 mb-0.5">
            <span className="font-bold">Graine aléatoire (Seed)</span>
            <div className="flex items-center gap-1.5">
              <EditableNumericValue
                value={b.seed ?? 0}
                precision={0}
                displayText={`#${b.seed ?? 0}`}
                onChange={(val) => update({ seed: val })}
                className="font-mono font-bold text-slate-600 text-[11px]"
              />
              <button
                type="button"
                onClick={() => update({ seed: Math.floor(Math.random() * 1000) })}
                className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-cyan-50 text-slate-700 hover:text-cyan-700 text-[10px] font-bold flex items-center gap-1 cursor-pointer border border-slate-200"
                title="Générer une nouvelle graine"
              >
                <Dices className="w-3 h-3" /> Aléatoire
              </button>
            </div>
          </div>
          <input
            type="range"
            min="0"
            max="999"
            step="1"
            value={Math.max(0, Math.min(999, b.seed ?? 0))}
            onChange={(e) => update({ seed: parseInt(e.target.value, 10) })}
            className="w-full accent-cyan-600 cursor-pointer"
          />
        </div>
      </div>
      </BehaviorSubSection>

      {/* Piloter par Variables (optionnel) */}
      <details
        open={hasVarBinding}
        className="p-2 bg-cyan-50/40 rounded-xl border border-cyan-200/80 space-y-1.5"
      >
        <summary className="text-xs font-bold text-cyan-900 cursor-pointer select-none flex items-center justify-between">
          <span>Piloter par Variables (optionnel)</span>
          {hasVarBinding && (
            <span className="text-[10px] font-mono bg-cyan-100 text-cyan-800 px-1.5 py-0.5 rounded">
              Actif
            </span>
          )}
        </summary>

        <datalist id="wiggle-vars-list">
          {variableNames.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>

        <div className="pt-1.5 space-y-2">
          <div className="grid grid-cols-[1fr_76px] gap-1.5 items-end">
            <div>
              <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                Variable → Amplitude
              </label>
              <input
                type="text"
                list="wiggle-vars-list"
                placeholder="ex: tension"
                value={b.amplitudeVariableName || ''}
                onChange={(e) => update({ amplitudeVariableName: e.target.value.trim() || undefined })}
                className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono text-slate-800"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                Mult.
              </label>
              <input
                type="number"
                step="any"
                value={b.amplitudeVariableMultiplier ?? 0.1}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (Number.isFinite(v)) update({ amplitudeVariableMultiplier: v });
                }}
                className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono text-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-[1fr_76px] gap-1.5 items-end">
            <div>
              <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                Variable → Cadence (FPS)
              </label>
              <input
                type="text"
                list="wiggle-vars-list"
                placeholder="ex: vitesse"
                value={b.fpsVariableName || ''}
                onChange={(e) => update({ fpsVariableName: e.target.value.trim() || undefined })}
                className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono text-slate-800"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                Mult.
              </label>
              <input
                type="number"
                step="any"
                value={b.fpsVariableMultiplier ?? 0.2}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (Number.isFinite(v)) update({ fpsVariableMultiplier: v });
                }}
                className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono text-slate-800"
              />
            </div>
          </div>
          <p className="text-[10px] text-slate-500 leading-tight">
            En Play, s'ajoute à la valeur de base : <code className="font-mono">base + var × mult</code>.
          </p>
        </div>
      </details>

      {/* Options */}
      <div className="flex items-center justify-between p-2 bg-white rounded-xl border border-slate-200">
        <div>
          <div className="font-bold text-slate-700 text-xs">Animer aussi les formes remplies</div>
          <div className="text-[10px] text-slate-400">Désactivez pour ne faire vibrer que les traits</div>
        </div>
        <input
          type="checkbox"
          checked={b.affectFill !== false}
          onChange={(e) => update({ affectFill: e.target.checked })}
          className="w-4 h-4 accent-cyan-600 rounded cursor-pointer"
        />
      </div>

      <div className="flex items-center justify-between p-2 bg-white rounded-xl border border-slate-200">
        <div>
          <div className="font-bold text-slate-700 text-xs">Aperçu en mode Édition</div>
          <div className="text-[10px] text-slate-400">Permet de régler l'effet sans lancer Play</div>
        </div>
        <input
          type="checkbox"
          checked={Boolean(b.previewInEdit)}
          onChange={(e) => update({ previewInEdit: e.target.checked })}
          className="w-4 h-4 accent-cyan-600 rounded cursor-pointer"
        />
      </div>
    </div>
  );
}
