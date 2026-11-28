import React from 'react';
import { DynamicRule, RuleTrigger } from '../../types';
import { ChevronLeft, ChevronRight, X, Check } from 'lucide-react';
import {
  ActiveModal,
  EntityOption,
  formatRoleLabel,
  resolveTriggerSubjectHint,
  resolveTriggerTargetHint,
} from './ruleBookTypes';
import { useSceneStore, EMPTY_RECORD } from '../../store/useSceneStore';
import { TriggerLimitsSection } from './TriggerLimitsSection';
import { KeyboardKeySelector } from './KeyboardKeySelector';

interface RuleEventModalProps {
  activeModal: Extract<NonNullable<ActiveModal>, { type: 'event' }>;
  setActiveModal: React.Dispatch<React.SetStateAction<ActiveModal>>;
  rule: DynamicRule;
  updateRule: (id: string, updates: Partial<DynamicRule>) => void;
  availableEntityOptions: EntityOption[];
}

export const RuleEventModal: React.FC<RuleEventModalProps> = ({
  activeModal,
  setActiveModal,
  rule,
  updateRule,
  availableEntityOptions,
}) => {
  const initialGameVariables = useSceneStore((s) => s.initialGameVariables || EMPTY_RECORD);
  const entities = useSceneStore((s) => s.entities || EMPTY_RECORD);
  const customArchetypes = useSceneStore((s) => s.customArchetypes || EMPTY_RECORD);
  const variableNames = Array.from(new Set(['score', ...Object.keys(initialGameVariables)])).sort();
  const subjectHint = resolveTriggerSubjectHint(rule.trigger, {
    entities,
    customArchetypes,
    availableEntityOptions,
  });
  const targetHint = resolveTriggerTargetHint(rule.trigger, {
    entities,
    customArchetypes,
    availableEntityOptions,
  });
  const modalTriggerType = activeModal.triggerType || rule.trigger.type;
  const modalSubStep = activeModal.subStep || 'main';
  const modalTriggerPhase = activeModal.triggerPhase ?? rule.trigger.phase;
  const modalAutoRevert = activeModal.autoRevert ?? rule.trigger.autoRevert ?? false;

  const applyEventTrigger = (patch: Partial<RuleTrigger>, closeAfter = true) => {
    const nextType = patch.type ?? modalTriggerType;
    const needsTarget =
      nextType === 'collision' ||
      nextType === 'proximity' ||
      nextType === 'target_arrived' ||
      nextType === 'snap';
    updateRule(rule.id, {
      trigger: {
        ...rule.trigger,
        ...patch,
        ...((nextType === 'target_arrived' || nextType === 'snap') &&
        !rule.trigger.targetMode &&
        !patch.targetMode
          ? { targetMode: 'any' }
          : needsTarget && !rule.trigger.targetType && !patch.targetType && rule.trigger.targetMode !== 'any'
          ? { targetType: availableEntityOptions[1]?.type || availableEntityOptions[0]?.type || 'plant' }
          : {}),
      },
    });
    if (closeAfter) {
      setActiveModal(null);
    }
  };

  return (
    <div className="space-y-4 flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3 shrink-0">
        <div className="flex items-center gap-2">
          {modalSubStep !== 'main' && (
            <button
              type="button"
              onClick={() => setActiveModal({ ...activeModal, subStep: 'main' })}
              className="p-1.5 text-slate-500 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer transition-colors"
              title="Retour à la liste des événements"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
          <h3 className="text-base font-black text-slate-900">
            {modalSubStep === 'key_picker'
              ? 'Choisir la touche de Clavier'
              : modalSubStep === 'config_event_params'
              ? "Paramètres de l'Événement"
              : "Type d'Événement"}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {modalSubStep === 'main' && (
            <button
              type="button"
              onClick={() =>
                setActiveModal({
                  ...activeModal,
                  subStep: 'config_event_params',
                  triggerType: rule.trigger.type,
                })
              }
              className="px-2.5 py-1 bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 rounded-xl text-[11px] font-bold cursor-pointer transition-colors"
              title="Régler les limites, délais, paramètres détaillés et l'auto-remise"
            >
              ⚙️ Limites &amp; Paramètres
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="space-y-4 overflow-y-auto pr-1 flex-1 py-1">
        {modalSubStep === 'key_picker' ? (
          <div className="space-y-4">
            <div className="text-xs font-bold text-slate-600">
              Choisissez ou capturez directement la touche du clavier qui déclenche cette règle :
            </div>
            <KeyboardKeySelector
              keyName={activeModal.keyName || rule.trigger.keyName || 'Space'}
              keyCode={activeModal.keyCode ?? rule.trigger.keyCode}
              onSelect={(kName, kCode) =>
                setActiveModal({
                  ...activeModal,
                  triggerType: 'keyboard',
                  keyName: kName,
                  keyCode: kCode,
                  triggerPhase:
                    modalTriggerPhase === 'up' || modalTriggerPhase === 'key_up' ? 'up' : 'down',
                  subStep: 'config_event_params',
                })
              }
            />
          </div>
        ) : modalSubStep === 'config_event_params' ? (
          <div className="bg-slate-50/90 p-5 rounded-3xl border border-slate-200/90 space-y-5 max-w-xl mx-auto shadow-xs">
            {['click', 'hover', 'drag', 'state_change', 'joint_break', 'camera_follow', 'target_arrived', 'snap'].includes(modalTriggerType) && (
              <div className="bg-white border border-slate-200 rounded-2xl p-3 text-xs text-slate-600 font-medium">
                Configurez la fréquence, les délais d&apos;activation ou l&apos;auto-remise pour cet événement ({modalTriggerType}).
              </div>
            )}
            {modalTriggerType === 'snap' && (
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 block">
                  Moment de l&apos;aimantation (Snap) :
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveModal({ ...activeModal, triggerPhase: 'enter' })}
                    className={`p-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      modalTriggerPhase !== 'exit'
                        ? 'bg-cyan-50 border-cyan-500 text-cyan-800 shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    🧲 Quand il s&apos;aimante (Entrée)
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveModal({ ...activeModal, triggerPhase: 'exit' })}
                    className={`p-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      modalTriggerPhase === 'exit'
                        ? 'bg-cyan-50 border-cyan-500 text-cyan-800 shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    🔓 Quand il se détache (Sortie)
                  </button>
                </div>
              </div>
            )}
            {/* 1. Minuteur / Timer */}
            {modalTriggerType === 'timer' && (
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Intervalle de temps (secondes) :
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      step="any"
                      value={activeModal.timerInterval ?? 2}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (Number.isFinite(v)) {
                          setActiveModal({ ...activeModal, timerInterval: v });
                        }
                      }}
                      className="w-28 text-center text-sm font-bold bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-400"
                    />
                    <span className="text-xs text-slate-500 font-bold">secondes</span>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Fréquence de déclenchement :
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveModal({ ...activeModal, timerType: 'repeat' })}
                      className={`p-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        activeModal.timerType !== 'once'
                          ? 'bg-indigo-50 border-indigo-500 text-indigo-700 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      🔁 Répéter (Toutes les X sec)
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveModal({ ...activeModal, timerType: 'once' })}
                      className={`p-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        activeModal.timerType === 'once'
                          ? 'bg-indigo-50 border-indigo-500 text-indigo-700 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      1️⃣ Une seule fois (Après X sec)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 2. Touche de Clavier */}
            {modalTriggerType === 'keyboard' && (
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">
                    Touche à détecter (saisie directe ou liste complète) :
                  </label>
                  <KeyboardKeySelector
                    compact
                    keyName={activeModal.keyName || 'Space'}
                    keyCode={activeModal.keyCode}
                    onSelect={(kName, kCode) =>
                      setActiveModal({ ...activeModal, keyName: kName, keyCode: kCode })
                    }
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Phase de la touche (Key Down / Key Up) :
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveModal({ ...activeModal, triggerPhase: 'down' })}
                      className={`p-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        modalTriggerPhase !== 'up' && modalTriggerPhase !== 'key_up'
                          ? 'bg-purple-50 border-purple-500 text-purple-700 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      👇 Appui (Key Down)
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveModal({ ...activeModal, triggerPhase: 'up' })}
                      className={`p-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        modalTriggerPhase === 'up' || modalTriggerPhase === 'key_up'
                          ? 'bg-purple-50 border-purple-500 text-purple-700 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      🖐️ Relâchement (Key Up)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 3. Proximité */}
            {modalTriggerType === 'proximity' && (
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Rayon de proximité (pixels) :
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      step="any"
                      value={activeModal.proximityDistance ?? 80}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (Number.isFinite(v)) {
                          setActiveModal({ ...activeModal, proximityDistance: v });
                        }
                      }}
                      className="w-32 text-center text-sm font-bold bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2 outline-none"
                    />
                    <span className="text-xs text-slate-500 font-bold">pixels</span>
                  </div>
                </div>
              </div>
            )}

            {/* 4. Variable / Score */}
            {modalTriggerType === 'variable' && (
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Nom de la variable :</label>
                  <input
                    type="text"
                    list="modal-var-names"
                    value={activeModal.variableName ?? 'score'}
                    onChange={(e) => setActiveModal({ ...activeModal, variableName: e.target.value })}
                    placeholder="score, slider_x..."
                    className="w-full text-sm font-bold bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-amber-400"
                  />
                  <datalist id="modal-var-names">
                    {variableNames.map((vn) => (
                      <option key={vn} value={vn} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Mode de déclenchement :</label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveModal({ ...activeModal, variableTriggerMode: 'threshold' })}
                      className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        (activeModal.variableTriggerMode || 'threshold') !== 'on_change'
                          ? 'bg-amber-50 border-amber-500 text-amber-800 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      🎯 Seuil / Comparaison
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveModal({ ...activeModal, variableTriggerMode: 'on_change' })}
                      className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        activeModal.variableTriggerMode === 'on_change'
                          ? 'bg-sky-50 border-sky-500 text-sky-800 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      ⚡ À chaque changement
                    </button>
                  </div>
                </div>

                {(activeModal.variableTriggerMode || 'threshold') !== 'on_change' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">Comparaison :</label>
                      <select
                        value={activeModal.variableOperator || '>='}
                        onChange={(e) =>
                          setActiveModal({ ...activeModal, variableOperator: e.target.value as any })
                        }
                        className="w-full text-sm font-bold bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 outline-none cursor-pointer"
                      >
                        <option value=">=">Supérieur ou Égal (&gt;=)</option>
                        <option value=">">Strictement Supérieur (&gt;)</option>
                        <option value="==">Exactement Égal (==)</option>
                        <option value="!=">Différent de (!=)</option>
                        <option value="<=">Inférieur ou Égal (&lt;=)</option>
                        <option value="<">Strictement Inférieur (&lt;)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">Valeur cible :</label>
                      <input
                        type="number"
                        step="any"
                        value={activeModal.variableValue ?? 5}
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value);
                          setActiveModal({
                            ...activeModal,
                            variableValue: Number.isNaN(parsed) ? 0 : parsed,
                          });
                        }}
                        className="w-full text-center text-sm font-bold bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2 outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 5. Bord de Scène / Cadre Caméra */}
            {modalTriggerType === 'boundary' && (
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">
                    Référentiel des bords :
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveModal({ ...activeModal, boundarySpace: 'world' })}
                      className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        (activeModal.boundarySpace || 'world') === 'world'
                          ? 'bg-rose-50 border-rose-500 text-rose-800 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      🌍 Bords du Monde (Scène entière)
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveModal({ ...activeModal, boundarySpace: 'viewport' })}
                      className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        activeModal.boundarySpace === 'viewport'
                          ? 'bg-rose-50 border-rose-500 text-rose-800 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      🖼️ Bords du Cadre (Caméra visible)
                    </button>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Bord à contacter :
                  </label>
                  <select
                    value={activeModal.boundaryEdge || 'any'}
                    onChange={(e) => setActiveModal({ ...activeModal, boundaryEdge: e.target.value as any })}
                    className="w-full text-sm font-bold bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 outline-none cursor-pointer"
                  >
                    <option value="any">N&apos;importe quel bord</option>
                    <option value="top">Bord Haut</option>
                    <option value="bottom">Bord Bas</option>
                    <option value="left">Bord Gauche</option>
                    <option value="right">Bord Droit</option>
                  </select>
                </div>
              </div>
            )}

            {/* 5b. Détection directionnelle & anti-rebond de Collision */}
            {modalTriggerType === 'collision' && (
              <div className="space-y-3 bg-indigo-50/70 p-3.5 rounded-2xl border border-indigo-200">
                <div className="text-xs font-black text-indigo-900">
                  🧭 Direction &amp; Stabilité de Collision
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-indigo-900 block mb-1">
                      Côté de contact :
                    </label>
                    <select
                      value={activeModal.collisionSide || 'any'}
                      onChange={(e) =>
                        setActiveModal({ ...activeModal, collisionSide: e.target.value as any })
                      }
                      className="w-full text-xs font-bold bg-white text-slate-900 border border-indigo-200 rounded-xl px-2.5 py-2 outline-none cursor-pointer"
                    >
                      <option value="any">Tous les côtés</option>
                      <option value="top">↑ Par le Haut</option>
                      <option value="bottom">↓ Par le Bas</option>
                      <option value="left">← Par la Gauche</option>
                      <option value="right">→ Par la Droite</option>
                      <option value="horizontal">↔ Horizontal (Gauche ou Droite)</option>
                      <option value="vertical">↕ Vertical (Haut ou Bas)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-indigo-900 block mb-1">
                      Face mesurée sur :
                    </label>
                    <select
                      value={activeModal.collisionSideTarget || 'subject'}
                      onChange={(e) =>
                        setActiveModal({ ...activeModal, collisionSideTarget: e.target.value as any })
                      }
                      className="w-full text-xs font-bold bg-white text-slate-900 border border-indigo-200 rounded-xl px-2.5 py-2 outline-none cursor-pointer"
                    >
                      <option value="subject">{formatRoleLabel('Le Sujet', subjectHint)} (ex. pied du joueur)</option>
                      <option value="target">{formatRoleLabel('La Cible', targetHint)} (ex. tête du Goomba)</option>
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-indigo-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(activeModal.collisionRequireDownward)}
                    onChange={(e) =>
                      setActiveModal({
                        ...activeModal,
                        collisionRequireDownward: e.target.checked,
                      })
                    }
                    className="rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Exiger un mouvement descendant (écrasement par le haut)</span>
                </label>

                <label className="flex items-center justify-between gap-2 text-xs font-bold text-indigo-900">
                  <span>Marge anti-rebond de sortie (px) :</span>
                  <input
                    type="number"
                    step="any"
                    value={activeModal.collisionExitMargin ?? 10}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (Number.isFinite(v)) {
                        setActiveModal({ ...activeModal, collisionExitMargin: v });
                      }
                    }}
                    className="w-20 px-2.5 py-1.5 text-center text-xs font-bold bg-white border border-indigo-200 rounded-xl outline-none"
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setActiveModal({
                      ...activeModal,
                      collisionTriggerOnce: !activeModal.collisionTriggerOnce,
                    })
                  }
                  className={`w-full px-3 py-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                    activeModal.collisionTriggerOnce
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-100/60'
                  }`}
                >
                  {activeModal.collisionTriggerOnce ? '✓ 1 seule fois par paire' : '1× par paire (Optionnel)'}
                </button>
              </div>
            )}

            {/* 5.5. Limites de déclenchement, Cooldown, Délai & Front montant */}
            <TriggerLimitsSection
              triggerType={modalTriggerType}
              variableTriggerMode={activeModal.variableTriggerMode}
              triggerMaxCount={activeModal.triggerMaxCount}
              triggerCooldownSec={activeModal.triggerCooldownSec}
              triggerStartDelaySec={activeModal.triggerStartDelaySec}
              triggerRequireReset={activeModal.triggerRequireReset}
              onChange={(patch) => setActiveModal({ ...activeModal, ...patch })}
            />

            {/* 6. Option d'Auto-remise */}
            {['click', 'hover', 'keyboard', 'collision', 'proximity'].includes(modalTriggerType) && (
              <div className="pt-2 border-t border-slate-200/80 space-y-2">
                <label className="text-xs font-bold text-slate-800 block">
                  🔄 Option d'Auto-remise (Restaurer l'état initial au relâchement/sortie) :
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveModal({ ...activeModal, autoRevert: true })}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                      modalAutoRevert
                        ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-300/60 text-emerald-950 shadow-2xs'
                        : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    <div className="font-black text-xs text-emerald-800">↩️ Activer l'Auto-remise</div>
                    <span className="text-[10px] text-slate-500 font-medium mt-1 leading-tight">
                      Restaure l'état initial au relâchement (clic/touche) ou fin de contact.
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveModal({ ...activeModal, autoRevert: false })}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                      !modalAutoRevert
                        ? 'bg-slate-100 border-slate-400 ring-2 ring-slate-300/60 text-slate-900 shadow-2xs'
                        : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    <div className="font-black text-xs text-slate-700">➡️ Pas d'Auto-remise</div>
                    <span className="text-[10px] text-slate-500 font-medium mt-1 leading-tight">
                      Conserve le nouvel état définitivement après l'événement.
                    </span>
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                applyEventTrigger({
                  type: modalTriggerType,
                  phase: modalTriggerPhase,
                  timerInterval: activeModal.timerInterval,
                  timerType: activeModal.timerType,
                  keyName: activeModal.keyName,
                  keyCode: activeModal.keyCode,
                  proximityDistance: activeModal.proximityDistance,
                  boundaryEdge: activeModal.boundaryEdge,
                  boundarySpace: activeModal.boundarySpace,
                  collisionSide: activeModal.collisionSide,
                  collisionSideTarget: activeModal.collisionSideTarget,
                  collisionRequireDownward: activeModal.collisionRequireDownward,
                  collisionExitMargin: activeModal.collisionExitMargin,
                  collisionTriggerOnce: activeModal.collisionTriggerOnce,
                  variableName: (activeModal.variableName || 'score').trim() || 'score',
                  variableOperator: activeModal.variableOperator || '>=',
                  variableValue: activeModal.variableValue ?? 5,
                  variableTriggerMode: activeModal.variableTriggerMode || 'threshold',
                  autoRevert: modalAutoRevert,
                  triggerMaxCount: activeModal.triggerMaxCount,
                  triggerCooldownSec: activeModal.triggerCooldownSec,
                  triggerStartDelaySec: activeModal.triggerStartDelaySec,
                  triggerRequireReset: activeModal.triggerRequireReset,
                });
              }}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
            >
              <Check className="w-4 h-4" />
              <span>Appliquer cet événement</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            {/* LIGNE 1 : COLLISIONS & CONTACTS (12 col) */}
            <div className="lg:col-span-12 bg-indigo-50/50 p-3.5 rounded-3xl border border-indigo-200/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-[11px] font-black uppercase text-indigo-800 tracking-wider">
                  💥 Collisions &amp; Contacts entre Objets
                </div>
                {(subjectHint || targetHint) && (
                  <span className="text-[10px] font-bold text-indigo-600 bg-indigo-100 px-2 py-0.5 rounded-full">
                    {formatRoleLabel('Sujet', subjectHint)} ↔ {formatRoleLabel('Cible', targetHint)}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() => applyEventTrigger({ type: 'collision', phase: 'enter' })}
                  className="p-3 bg-white hover:bg-indigo-100/60 border-2 border-indigo-100 hover:border-indigo-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group"
                >
                  <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center text-xl shrink-0 group-hover:scale-110 transition-transform">
                    💥
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 group-hover:text-indigo-800">
                      Collision Entrée
                    </div>
                    <div className="text-[10px] text-slate-500">Premier contact</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => applyEventTrigger({ type: 'collision', phase: 'exit' })}
                  className="p-3 bg-white hover:bg-indigo-100/60 border-2 border-indigo-100 hover:border-indigo-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group"
                >
                  <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center text-xl shrink-0 group-hover:scale-110 transition-transform">
                    💨
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 group-hover:text-indigo-800">
                      Collision Sortie
                    </div>
                    <div className="text-[10px] text-slate-500">Fin de contact</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => applyEventTrigger({ type: 'collision', phase: 'stay' })}
                  className="p-3 bg-white hover:bg-indigo-100/60 border-2 border-indigo-100 hover:border-indigo-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group"
                >
                  <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center text-xl shrink-0 group-hover:scale-110 transition-transform">
                    ⏳
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 group-hover:text-indigo-800">
                      Contact Continu
                    </div>
                    <div className="text-[10px] text-slate-500">Pendant le contact</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => applyEventTrigger({ type: 'collision', phase: 'collision_release' })}
                  className="p-3 bg-white hover:bg-indigo-100/60 border-2 border-indigo-100 hover:border-indigo-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group"
                >
                  <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center text-xl shrink-0 group-hover:scale-110 transition-transform">
                    🎯
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 group-hover:text-indigo-800">
                      {formatRoleLabel('Lâché sur Cible', targetHint)}
                    </div>
                    <div className="text-[10px] text-slate-500">Relâché au-dessus</div>
                  </div>
                </button>
              </div>
            </div>

            {/* LIGNE 2 : AIMANT / SNAP (7 col) + ARRIVÉE SUR CIBLE (5 col) */}
            <div className="lg:col-span-7 bg-cyan-50/60 p-3.5 rounded-3xl border border-cyan-300/80 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase text-cyan-900 tracking-wider">
                  🧲 Aimant / Snap
                </span>
                {(subjectHint || targetHint) && (
                  <span className="text-[10px] font-bold text-cyan-800 bg-cyan-100 px-2 py-0.5 rounded-full">
                    {formatRoleLabel('Sujet', subjectHint)} → {formatRoleLabel('Cible', targetHint)}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
                <button
                  type="button"
                  onClick={() =>
                    applyEventTrigger({
                      type: 'snap',
                      phase: 'enter',
                      targetMode: rule.trigger.targetMode || 'any',
                    })
                  }
                  className="p-3 bg-white hover:bg-cyan-100/70 border-2 border-cyan-200 hover:border-cyan-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group"
                >
                  <div className="w-10 h-10 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center text-xl shrink-0 group-hover:scale-110 transition-transform">
                    🧲
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900">Quand il s&apos;aimante (Snap)</div>
                    <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                      Verrouillage sur une cible aimantée
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    applyEventTrigger({
                      type: 'snap',
                      phase: 'exit',
                      targetMode: rule.trigger.targetMode || 'any',
                    })
                  }
                  className="p-3 bg-white hover:bg-cyan-100/70 border-2 border-cyan-200 hover:border-cyan-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group"
                >
                  <div className="w-10 h-10 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center text-xl shrink-0 group-hover:scale-110 transition-transform">
                    🔓
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900">Quand il se détache (Unsnap)</div>
                    <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                      Retrait ou libération du snap
                    </div>
                  </div>
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 bg-lime-50/60 p-3.5 rounded-3xl border border-lime-300/80 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase text-lime-900 tracking-wider">
                  🏁 {formatRoleLabel('Arrivée sur Cible', targetHint)}
                </span>
                <span className="text-[10px] font-bold text-lime-800 bg-lime-100 px-2 py-0.5 rounded-full">
                  Suivre / Aller vers
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  applyEventTrigger({
                    type: 'target_arrived',
                    phase: 'target_arrived',
                    targetMode: rule.trigger.targetMode || 'any',
                  })
                }
                className="flex-1 p-3 bg-white hover:bg-lime-100/70 border-2 border-lime-200 hover:border-lime-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group"
              >
                <div className="w-10 h-10 rounded-xl bg-lime-100 text-lime-700 flex items-center justify-center text-xl shrink-0 group-hover:scale-110 transition-transform">
                  🏁
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-black text-slate-900">Arrivé sur sa cible</div>
                  <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                    Cible, souris ou coordonnée atteinte
                  </div>
                </div>
              </button>
            </div>

            {/* LIGNE 3 : CLICS (5 col) + SURVOL (4 col) + GLISSER-DÉPOSER (3 col) */}
            <div className="lg:col-span-5 bg-purple-50/50 p-3.5 rounded-3xl border border-purple-200/80 flex flex-col gap-2.5">
              <div className="text-[11px] font-black uppercase text-purple-800 tracking-wider">
                👆 Clics &amp; Pointeur
              </div>
              <div className="grid grid-cols-3 gap-2 flex-1">
                <button
                  type="button"
                  onClick={() => applyEventTrigger({ type: 'click', phase: 'click' })}
                  className="p-2.5 bg-white hover:bg-purple-100/60 border-2 border-purple-100 hover:border-purple-500 rounded-2xl flex flex-col justify-between gap-1.5 text-left cursor-pointer transition-all shadow-2xs group"
                >
                  <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center text-lg group-hover:scale-110 transition-transform">
                    👆
                  </div>
                  <div>
                    <div className="text-xs font-black text-slate-900 group-hover:text-purple-800 leading-tight">
                      Clic Complet
                    </div>
                    <div className="text-[9px] text-slate-500 mt-0.5">Clic complet</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => applyEventTrigger({ type: 'click', phase: 'down' })}
                  className="p-2.5 bg-white hover:bg-purple-100/60 border-2 border-purple-100 hover:border-purple-500 rounded-2xl flex flex-col justify-between gap-1.5 text-left cursor-pointer transition-all shadow-2xs group"
                >
                  <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center text-lg group-hover:scale-110 transition-transform">
                    👇
                  </div>
                  <div>
                    <div className="text-xs font-black text-slate-900 group-hover:text-purple-800 leading-tight">
                      Appui (Down)
                    </div>
                    <div className="text-[9px] text-slate-500 mt-0.5">Pression bouton</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => applyEventTrigger({ type: 'click', phase: 'up' })}
                  className="p-2.5 bg-white hover:bg-purple-100/60 border-2 border-purple-100 hover:border-purple-500 rounded-2xl flex flex-col justify-between gap-1.5 text-left cursor-pointer transition-all shadow-2xs group"
                >
                  <div className="w-8 h-8 rounded-lg bg-violet-100 text-violet-700 flex items-center justify-center text-lg group-hover:scale-110 transition-transform">
                    🖐️
                  </div>
                  <div>
                    <div className="text-xs font-black text-slate-900 group-hover:text-purple-800 leading-tight">
                      Relâché (Up)
                    </div>
                    <div className="text-[9px] text-slate-500 mt-0.5">Relâchement</div>
                  </div>
                </button>
              </div>
            </div>

            <div className="lg:col-span-4 bg-amber-50/50 p-3.5 rounded-3xl border border-amber-200/80 flex flex-col gap-2.5">
              <div className="text-[11px] font-black uppercase text-amber-800 tracking-wider">
                👀 Survol Souris (Hover)
              </div>
              <div className="grid grid-cols-2 gap-2 flex-1">
                <button
                  type="button"
                  onClick={() => applyEventTrigger({ type: 'hover', phase: 'hover_enter' })}
                  className="p-2.5 bg-white hover:bg-amber-100/60 border-2 border-amber-100 hover:border-amber-500 rounded-2xl flex flex-col justify-between gap-1.5 text-left cursor-pointer transition-all shadow-2xs group"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center text-lg group-hover:scale-110 transition-transform">
                    👀
                  </div>
                  <div>
                    <div className="text-xs font-black text-slate-900">Entrée</div>
                    <div className="text-[9px] text-slate-500 mt-0.5">Hover Enter</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => applyEventTrigger({ type: 'hover', phase: 'hover_exit' })}
                  className="p-2.5 bg-white hover:bg-amber-100/60 border-2 border-amber-100 hover:border-amber-500 rounded-2xl flex flex-col justify-between gap-1.5 text-left cursor-pointer transition-all shadow-2xs group"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center text-lg group-hover:scale-110 transition-transform">
                    🏃
                  </div>
                  <div>
                    <div className="text-xs font-black text-slate-900">Sortie</div>
                    <div className="text-[9px] text-slate-500 mt-0.5">Hover Exit</div>
                  </div>
                </button>
              </div>
            </div>

            <div className="lg:col-span-3 bg-emerald-50/50 p-3.5 rounded-3xl border border-emerald-200/80 flex flex-col gap-2.5">
              <div className="text-[11px] font-black uppercase text-emerald-800 tracking-wider">
                🫳 Glisser-Déposer
              </div>
              <button
                type="button"
                onClick={() => applyEventTrigger({ type: 'drag', phase: 'drag_release' })}
                className="flex-1 p-3 bg-white hover:bg-emerald-100/60 border-2 border-emerald-100 hover:border-emerald-500 rounded-2xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs group"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-xl shrink-0 group-hover:scale-110 transition-transform">
                  🫳
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-black text-slate-900 leading-tight">Relâcher libre</div>
                  <div className="text-[9px] text-slate-500 mt-0.5">Drop sur le canvas</div>
                </div>
              </button>
            </div>

            {/* LIGNE 4 : MINUTEURS (7 col) + CLAVIER (5 col) */}
            <div className="lg:col-span-7 bg-cyan-50/50 p-3.5 rounded-3xl border border-cyan-200/80 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase text-cyan-800 tracking-wider">
                  ⏱️ Minuteurs &amp; Chronomètres
                </span>
                <span className="text-[10px] font-bold text-cyan-700 bg-cyan-100 px-2 py-0.5 rounded-full">
                  Global ⚡
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 flex-1">
                <button
                  type="button"
                  onClick={() =>
                    setActiveModal({
                      ...activeModal,
                      triggerType: 'timer',
                      timerInterval: activeModal.timerInterval ?? 3,
                      timerType: 'once',
                      subStep: 'config_event_params',
                    })
                  }
                  className="p-3 bg-white hover:bg-cyan-100/60 border-2 border-cyan-100 hover:border-cyan-500 rounded-2xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs"
                >
                  <div className="w-9 h-9 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center text-lg shrink-0">
                    ⏱️
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900">Après X sec</div>
                    <div className="text-[10px] text-slate-500">Timer unique →</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveModal({
                      ...activeModal,
                      triggerType: 'timer',
                      timerInterval: activeModal.timerInterval ?? 2,
                      timerType: 'repeat',
                      subStep: 'config_event_params',
                    })
                  }
                  className="p-3 bg-white hover:bg-cyan-100/60 border-2 border-cyan-100 hover:border-cyan-500 rounded-2xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs"
                >
                  <div className="w-9 h-9 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center text-lg shrink-0">
                    🔄
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900">Toutes les X sec</div>
                    <div className="text-[10px] text-slate-500">Timer récurrent →</div>
                  </div>
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 bg-slate-100/80 p-3.5 rounded-3xl border border-slate-300 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase text-slate-800 tracking-wider">
                  ⌨️ Touches du Clavier
                </span>
                <span className="text-[10px] font-bold text-slate-700 bg-slate-200 px-2 py-0.5 rounded-full">
                  Global ⚡
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setActiveModal({
                    ...activeModal,
                    triggerType: 'keyboard',
                    triggerPhase:
                      modalTriggerPhase === 'up' || modalTriggerPhase === 'key_up'
                        ? 'up'
                        : 'down',
                    subStep: 'key_picker',
                  })
                }
                className="flex-1 p-3 bg-white hover:bg-indigo-50 border-2 border-slate-300 hover:border-indigo-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-200 text-slate-800 flex items-center justify-center text-xl shrink-0">
                  ⌨️
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-black text-slate-900 group-hover:text-indigo-800">
                    Touche de Clavier
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Espace, Flèches, Z/Q/S/D, Entrée… →
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 shrink-0" />
              </button>
            </div>

            {/* LIGNE 5 : ÉTAT, PROXIMITÉ, BORDS, SCORE, JOINT & CAMÉRA (3×2 symétrique) */}
            <div className="lg:col-span-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="bg-violet-50/50 p-3.5 rounded-2xl border border-violet-200 flex flex-col gap-2">
                <div className="text-[11px] font-black uppercase text-violet-800 tracking-wider">
                  🔄 Changement d&apos;État
                </div>
                <button
                  type="button"
                  onClick={() => applyEventTrigger({ type: 'state_change' })}
                  className="flex-1 p-2.5 bg-white hover:bg-violet-100 border border-violet-200 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs"
                >
                  <span className="text-xl shrink-0">✨</span>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900">Nouveau statut</div>
                    <div className="text-[10px] text-slate-500">Passe à l&apos;état X</div>
                  </div>
                </button>
              </div>

              <div className="bg-sky-50/50 p-3.5 rounded-2xl border border-sky-200 flex flex-col gap-2">
                <div className="text-[11px] font-black uppercase text-sky-800 tracking-wider">
                  📏 Proximité
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setActiveModal({
                      ...activeModal,
                      triggerType: 'proximity',
                      proximityDistance: activeModal.proximityDistance ?? 80,
                      subStep: 'config_event_params',
                    })
                  }
                  className="flex-1 p-2.5 bg-white hover:bg-sky-100 border border-sky-200 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs"
                >
                  <span className="text-xl shrink-0">📏</span>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900">
                      {formatRoleLabel('Approche Cible', targetHint)}
                    </div>
                    <div className="text-[10px] text-slate-500">Rayon en px →</div>
                  </div>
                </button>
              </div>

              <div className="bg-rose-50/50 p-3.5 rounded-2xl border border-rose-200 flex flex-col gap-2">
                <div className="text-[11px] font-black uppercase text-rose-800 tracking-wider">
                  🖼️ Bords (Monde / Cadre)
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setActiveModal({
                      ...activeModal,
                      triggerType: 'boundary',
                      boundaryEdge: activeModal.boundaryEdge ?? 'any',
                      boundarySpace: activeModal.boundarySpace ?? 'world',
                      subStep: 'config_event_params',
                    })
                  }
                  className="flex-1 p-2.5 bg-white hover:bg-rose-100 border border-rose-200 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs"
                >
                  <span className="text-xl shrink-0">🖼️</span>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900">Touche le Bord</div>
                    <div className="text-[10px] text-slate-500">Monde ou Cadre visible →</div>
                  </div>
                </button>
              </div>

              <div className="bg-amber-50/50 p-3.5 rounded-2xl border border-amber-200 flex flex-col gap-2">
                <div className="text-[11px] font-black uppercase text-amber-800 tracking-wider">
                  📊 Score &amp; Variables
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setActiveModal({
                      ...activeModal,
                      triggerType: 'variable',
                      variableName: activeModal.variableName ?? 'score',
                      variableOperator: activeModal.variableOperator ?? '>=',
                      variableValue: activeModal.variableValue ?? 5,
                      variableTriggerMode: activeModal.variableTriggerMode ?? 'threshold',
                      subStep: 'config_event_params',
                    })
                  }
                  className="flex-1 p-2.5 bg-white hover:bg-amber-100 border border-amber-200 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs"
                >
                  <span className="text-xl shrink-0">📊</span>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900">Variable &amp; Score</div>
                    <div className="text-[10px] text-slate-500">Seuil ou changement →</div>
                  </div>
                </button>
              </div>

              <div className="bg-red-50/50 p-3.5 rounded-2xl border border-red-200 flex flex-col gap-2">
                <div className="text-[11px] font-black uppercase text-red-800 tracking-wider">
                  ⛓️‍💥 Rupture de Joint
                </div>
                <button
                  type="button"
                  onClick={() => applyEventTrigger({ type: 'joint_break', phase: 'joint_break' })}
                  className="flex-1 p-2.5 bg-white hover:bg-red-100/70 border border-red-200 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs"
                >
                  <span className="text-xl shrink-0">⛓️‍💥</span>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900">Quand le joint casse</div>
                    <div className="text-[10px] text-slate-500">Traction excessive ou secousses</div>
                  </div>
                </button>
              </div>

              <div className="bg-teal-50/50 p-3.5 rounded-2xl border border-teal-200 flex flex-col gap-2">
                <div className="text-[11px] font-black uppercase text-teal-800 tracking-wider">
                  🎥 Caméra
                </div>
                <button
                  type="button"
                  onClick={() => applyEventTrigger({ type: 'camera_follow', phase: 'camera_follow' })}
                  className="flex-1 p-2.5 bg-white hover:bg-teal-100/70 border border-teal-200 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs"
                >
                  <span className="text-xl shrink-0">🎥</span>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900">Caméra suit une entité</div>
                    <div className="text-[10px] text-slate-500">Déclenché quand la cible suivie change</div>
                  </div>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
