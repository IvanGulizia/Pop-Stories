import React from 'react';
import { ArrowRight, ChevronRight } from 'lucide-react';
import {
  WizardData,
  formatRoleLabel,
  resolveWizardSubjectHint,
  resolveWizardTargetHint,
} from './ruleBookTypes';
import { useSceneStore, EMPTY_RECORD } from '../../store/useSceneStore';
import { TriggerLimitsSection } from './TriggerLimitsSection';
import { KeyboardKeySelector } from './KeyboardKeySelector';

interface WizardStep1ConditionProps {
  activeWizard: WizardData;
  setActiveWizard: React.Dispatch<React.SetStateAction<WizardData | null>>;
  isWizardGlobal: boolean;
  isWizardRelational: boolean;
}

export function WizardStep1Condition({
  activeWizard,
  setActiveWizard,
  isWizardGlobal,
  isWizardRelational,
}: WizardStep1ConditionProps) {
  const initialGameVariables = useSceneStore((s) => s.initialGameVariables || EMPTY_RECORD);
  const entities = useSceneStore((s) => s.entities || EMPTY_RECORD);
  const customArchetypes = useSceneStore((s) => s.customArchetypes || EMPTY_RECORD);
  const variableNames = Array.from(new Set(['score', ...Object.keys(initialGameVariables)])).sort();
  const subjectHint = resolveWizardSubjectHint(activeWizard, {
    entities,
    customArchetypes,
  });
  const targetHint = resolveWizardTargetHint(activeWizard, {
    entities,
    customArchetypes,
  });

  if (activeWizard.actionSubStep === 'key_picker') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="text-xs font-bold text-slate-600">
            Choisissez la touche du clavier qui déclenche cette règle :
          </div>
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setActiveWizard({ ...activeWizard, triggerPhase: 'down' })}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                activeWizard.triggerPhase !== 'up' && activeWizard.triggerPhase !== 'key_up'
                  ? 'bg-white text-purple-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              👇 Appui (Down)
            </button>
            <button
              type="button"
              onClick={() => setActiveWizard({ ...activeWizard, triggerPhase: 'up' })}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                activeWizard.triggerPhase === 'up' || activeWizard.triggerPhase === 'key_up'
                  ? 'bg-white text-purple-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              🖐️ Relâchement (Up)
            </button>
          </div>
        </div>
        <KeyboardKeySelector
          keyName={activeWizard.keyName || 'Space'}
          keyCode={activeWizard.keyCode}
          onSelect={(kName, kCode) =>
            setActiveWizard({
              ...activeWizard,
              triggerType: 'keyboard',
              keyName: kName,
              keyCode: kCode,
              triggerPhase:
                activeWizard.triggerPhase === 'up' || activeWizard.triggerPhase === 'key_up'
                  ? 'up'
                  : 'down',
              step: 3,
              actionSubStep: 'main',
            })
          }
        />
      </div>
    );
  }

  if (activeWizard.actionSubStep === 'config_event_params') {
    return (
      <div className="bg-slate-50/90 p-6 rounded-3xl border border-slate-200/90 space-y-6 max-w-xl mx-auto shadow-xs animate-in fade-in zoom-in-95">
        <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
          <div className="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center text-2xl font-black shadow-inner">
            ⚙️
          </div>
          <div>
            <h4 className="text-base font-black text-slate-900">
              Réglage des paramètres de la condition
            </h4>
            <p className="text-xs text-slate-500">
              Définissez la valeur exacte pour cette condition avant de continuer.
            </p>
          </div>
        </div>

        {/* 1. Minuteur / Timer */}
        {activeWizard.triggerType === 'timer' && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Intervalle de temps (secondes) :</label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  step="any"
                  value={activeWizard.timerInterval ?? 2}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) setActiveWizard({ ...activeWizard, timerInterval: v });
                  }}
                  className="w-28 text-center text-sm font-bold bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-400"
                />
                <span className="text-xs text-slate-500 font-bold">secondes</span>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Fréquence de déclenchement :</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setActiveWizard({ ...activeWizard, timerType: 'repeat' })}
                  className={`p-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    activeWizard.timerType !== 'once' ? 'bg-indigo-50 border-indigo-500 text-indigo-700 shadow-2xs' : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  🔁 Répéter (Toutes les X sec)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWizard({ ...activeWizard, timerType: 'once' })}
                  className={`p-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    activeWizard.timerType === 'once' ? 'bg-indigo-50 border-indigo-500 text-indigo-700 shadow-2xs' : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  1️⃣ Une seule fois (Après X sec)
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 2. Touche de Clavier */}
        {activeWizard.triggerType === 'keyboard' && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1.5">
                Touche à détecter (saisie directe ou liste complète) :
              </label>
              <KeyboardKeySelector
                compact
                keyName={activeWizard.keyName || 'Space'}
                keyCode={activeWizard.keyCode}
                onSelect={(kName, kCode) =>
                  setActiveWizard({ ...activeWizard, keyName: kName, keyCode: kCode })
                }
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Phase de la touche (Key Down / Key Up) :</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setActiveWizard({ ...activeWizard, triggerPhase: 'down' })}
                  className={`p-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    activeWizard.triggerPhase !== 'up' && activeWizard.triggerPhase !== 'key_up'
                      ? 'bg-purple-50 border-purple-500 text-purple-700 shadow-2xs'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  👇 Appui (Key Down)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWizard({ ...activeWizard, triggerPhase: 'up' })}
                  className={`p-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    activeWizard.triggerPhase === 'up' || activeWizard.triggerPhase === 'key_up'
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
        {activeWizard.triggerType === 'proximity' && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Rayon de proximité (pixels) :</label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  step="any"
                  value={activeWizard.proximityDistance ?? 80}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) setActiveWizard({ ...activeWizard, proximityDistance: v });
                  }}
                  className="w-32 text-center text-sm font-bold bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2 outline-none"
                />
                <span className="text-xs text-slate-500 font-bold">pixels</span>
              </div>
            </div>
          </div>
        )}

        {/* 4. Variable / Score */}
        {activeWizard.triggerType === 'variable' && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Nom de la variable :</label>
              <input
                type="text"
                list="wizard-var-names"
                value={activeWizard.variableName ?? 'score'}
                onChange={(e) => setActiveWizard({ ...activeWizard, variableName: e.target.value })}
                placeholder="score, slider_x..."
                className="w-full text-sm font-bold bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-amber-400"
              />
              <datalist id="wizard-var-names">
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
                  onClick={() => setActiveWizard({ ...activeWizard, variableTriggerMode: 'threshold' })}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    (activeWizard.variableTriggerMode || 'threshold') !== 'on_change'
                      ? 'bg-amber-50 border-amber-500 text-amber-800 shadow-2xs'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  🎯 Seuil / Comparaison
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWizard({ ...activeWizard, variableTriggerMode: 'on_change' })}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    activeWizard.variableTriggerMode === 'on_change'
                      ? 'bg-sky-50 border-sky-500 text-sky-800 shadow-2xs'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  ⚡ À chaque changement
                </button>
              </div>
            </div>

            {(activeWizard.variableTriggerMode || 'threshold') !== 'on_change' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Comparaison :</label>
                  <select
                    value={activeWizard.variableOperator || '>='}
                    onChange={(e) => setActiveWizard({ ...activeWizard, variableOperator: e.target.value as any })}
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
                    value={activeWizard.variableValue ?? 5}
                    onChange={(e) => {
                      const parsed = parseFloat(e.target.value);
                      setActiveWizard({ ...activeWizard, variableValue: Number.isNaN(parsed) ? 0 : parsed });
                    }}
                    className="w-full text-center text-sm font-bold bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* 5. Bord de Scène / Cadre Caméra */}
        {activeWizard.triggerType === 'boundary' && (
          <div className="space-y-3">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1.5">
                Référentiel des bords :
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveWizard({ ...activeWizard, boundarySpace: 'world' })}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    (activeWizard.boundarySpace || 'world') === 'world'
                      ? 'bg-rose-50 border-rose-500 text-rose-800 shadow-2xs'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  🌍 Bords du Monde (Scène entière)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWizard({ ...activeWizard, boundarySpace: 'viewport' })}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    activeWizard.boundarySpace === 'viewport'
                      ? 'bg-rose-50 border-rose-500 text-rose-800 shadow-2xs'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  🖼️ Bords du Cadre (Caméra visible)
                </button>
              </div>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Bord à contacter :</label>
              <select
                value={activeWizard.boundaryEdge || 'any'}
                onChange={(e) => setActiveWizard({ ...activeWizard, boundaryEdge: e.target.value as any })}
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

        {/* 6. Collision directionnelle & anti-boucle */}
        {activeWizard.triggerType === 'collision' && (
          <div className="space-y-3 bg-indigo-50/60 p-4 rounded-2xl border border-indigo-200/80">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-indigo-900 block mb-1">
                  Côté de contact :
                </label>
                <select
                  value={activeWizard.collisionSide || 'any'}
                  onChange={(e) =>
                    setActiveWizard({ ...activeWizard, collisionSide: e.target.value as any })
                  }
                  className="w-full text-xs font-bold bg-white text-slate-900 border border-indigo-200 rounded-xl px-2.5 py-2 outline-none cursor-pointer"
                >
                  <option value="any">Tous les côtés</option>
                  <option value="top">↑ Par le Haut</option>
                  <option value="bottom">↓ Par le Bas</option>
                  <option value="left">← Par la Gauche</option>
                  <option value="right">→ Par la Droite</option>
                  <option value="horizontal">↔ Horizontal (Gauche/Droite)</option>
                  <option value="vertical">↕ Vertical (Haut/Bas)</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-indigo-900 block mb-1">
                  Face mesurée sur :
                </label>
                <select
                  value={activeWizard.collisionSideTarget || 'subject'}
                  onChange={(e) =>
                    setActiveWizard({ ...activeWizard, collisionSideTarget: e.target.value as any })
                  }
                  className="w-full text-xs font-bold bg-white text-slate-900 border border-indigo-200 rounded-xl px-2.5 py-2 outline-none cursor-pointer"
                >
                  <option value="subject">{formatRoleLabel('Le Sujet', subjectHint)}</option>
                  <option value="target">{formatRoleLabel('La Cible', targetHint)}</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-bold text-indigo-900 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(activeWizard.collisionRequireDownward)}
                onChange={(e) =>
                  setActiveWizard({ ...activeWizard, collisionRequireDownward: e.target.checked })
                }
                className="rounded border-indigo-300 text-indigo-600"
              />
              <span>Exiger un mouvement descendant (écrasement par le haut)</span>
            </label>

            <label className="flex items-center justify-between gap-2 text-xs font-bold text-indigo-900">
              <span>Marge anti-rebond de sortie (px) :</span>
              <input
                type="number"
                step="any"
                value={activeWizard.collisionExitMargin ?? 10}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (Number.isFinite(v)) {
                    setActiveWizard({ ...activeWizard, collisionExitMargin: v });
                  }
                }}
                className="w-20 px-2.5 py-1.5 text-center text-xs font-bold bg-white border border-indigo-200 rounded-xl outline-none"
              />
            </label>
            <button
              type="button"
              onClick={() =>
                setActiveWizard({
                  ...activeWizard,
                  collisionTriggerOnce: !activeWizard.collisionTriggerOnce,
                })
              }
              className={`w-full px-3 py-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                activeWizard.collisionTriggerOnce
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-100/60'
              }`}
            >
              {activeWizard.collisionTriggerOnce ? '✓ 1 seule fois par paire' : '1× par paire (Optionnel)'}
            </button>
          </div>
        )}

        {/* 6.5. Limites de déclenchement, Cooldown, Délai & Front montant */}
        <TriggerLimitsSection
          triggerType={activeWizard.triggerType}
          variableTriggerMode={activeWizard.variableTriggerMode}
          triggerMaxCount={activeWizard.triggerMaxCount}
          triggerCooldownSec={activeWizard.triggerCooldownSec}
          triggerStartDelaySec={activeWizard.triggerStartDelaySec}
          triggerRequireReset={activeWizard.triggerRequireReset}
          onChange={(patch) => setActiveWizard({ ...activeWizard, ...patch })}
        />

        {/* 7. Option d'Auto-remise dédiée */}
        {['click', 'hover', 'keyboard', 'collision', 'proximity'].includes(activeWizard.triggerType) && (
          <div className="pt-2 border-t border-slate-200/80 space-y-2">
            <label className="text-xs font-bold text-slate-800 block flex items-center gap-1.5">
              <span>🔄 Option d'Auto-remise (Restaurer l'état initial au relâchement/sortie) :</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setActiveWizard({ ...activeWizard, autoRevert: true })}
                className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                  activeWizard.autoRevert
                    ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-300/60 text-emerald-950 shadow-2xs'
                    : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 font-black text-xs text-emerald-800">
                  <span>↩️ Activer l'Auto-remise</span>
                </div>
                <span className="text-[10px] text-slate-500 font-medium mt-1 leading-tight">
                  Restaure l'état initial au relâchement (clic/touche) ou à la fin du survol/contact.
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveWizard({ ...activeWizard, autoRevert: false })}
                className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                  !activeWizard.autoRevert
                    ? 'bg-slate-100 border-slate-400 ring-2 ring-slate-300/60 text-slate-900 shadow-2xs'
                    : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 font-black text-xs text-slate-700">
                  <span>➡️ Pas d'Auto-remise</span>
                </div>
                <span className="text-[10px] text-slate-500 font-medium mt-1 leading-tight">
                  Conserve le nouvel état définitivement après l'événement.
                </span>
              </button>
            </div>
          </div>
        )}

        <div className="pt-2">
          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                step: isWizardGlobal ? 3 : 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                targetSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
          >
            <span>
              {isWizardGlobal
                ? "Continuer vers l'Action (Étape 3)"
                : isWizardRelational
                ? `Continuer vers les Objets ${formatRoleLabel('Sujet', subjectHint)} & ${formatRoleLabel('Cible', targetHint)} (Étape 2)`
                : `Continuer vers l'Objet ${formatRoleLabel('Sujet', subjectHint)} (Étape 2)`}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
      {/* LIGNE 1 : COLLISIONS & CONTACTS (12 col) */}
      <div className="lg:col-span-12 bg-indigo-50/50 p-3.5 rounded-3xl border border-indigo-200/80 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] font-black uppercase text-indigo-800 tracking-wider">
            💥 Collisions &amp; Contacts entre Objets
          </span>
          {(subjectHint || targetHint) && (
            <span className="text-[10px] font-bold text-indigo-600 bg-indigo-100 px-2 py-0.5 rounded-full">
              {formatRoleLabel('Sujet', subjectHint)} ↔ {formatRoleLabel('Cible', targetHint)}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'collision',
                triggerPhase: 'enter',
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                targetSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="p-3 bg-white hover:bg-indigo-100/60 border-2 border-indigo-100 hover:border-indigo-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
          >
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center text-xl shrink-0 shadow-2xs group-hover:scale-110 transition-transform">
              💥
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-slate-900 group-hover:text-indigo-800">
                Collision Entrée
              </div>
              <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                Premier contact entre sujet et cible
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'collision',
                triggerPhase: 'exit',
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                targetSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="p-3 bg-white hover:bg-indigo-100/60 border-2 border-indigo-100 hover:border-indigo-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
          >
            <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center text-xl shrink-0 shadow-2xs group-hover:scale-110 transition-transform">
              💨
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-slate-900 group-hover:text-indigo-800">
                Collision Sortie
              </div>
              <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                Séparation quand le contact cesse
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'collision',
                triggerPhase: 'stay',
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                targetSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="p-3 bg-white hover:bg-indigo-100/60 border-2 border-indigo-100 hover:border-indigo-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center text-xl shrink-0 shadow-2xs group-hover:scale-110 transition-transform">
              ⏳
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-slate-900 group-hover:text-indigo-800">
                Contact Continu
              </div>
              <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                Maintenu tant que les objets se touchent
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'collision',
                triggerPhase: 'collision_release',
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                targetSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="p-3 bg-white hover:bg-indigo-100/60 border-2 border-indigo-100 hover:border-indigo-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
          >
            <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center text-xl shrink-0 shadow-2xs group-hover:scale-110 transition-transform">
              🎯
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-slate-900 group-hover:text-indigo-800">
                {formatRoleLabel('Lâché sur Cible', targetHint)}
              </div>
              <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                Relâcher pendant la collision
              </div>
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
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'snap',
                triggerPhase: 'enter',
                targetMode: 'any',
                targetType: undefined,
                targetId: undefined,
                targetTag: undefined,
                targetStateId: undefined,
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                targetSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="p-3 bg-white hover:bg-cyan-100/70 border-2 border-cyan-200 hover:border-cyan-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
          >
            <div className="w-10 h-10 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center text-xl shrink-0 group-hover:scale-110 transition-transform">
              🧲
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-slate-900">Quand il s&apos;aimante (Snap)</div>
              <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                Verrouillage sur un socle aimanté
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'snap',
                triggerPhase: 'exit',
                targetMode: 'any',
                targetType: undefined,
                targetId: undefined,
                targetTag: undefined,
                targetStateId: undefined,
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                targetSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="p-3 bg-white hover:bg-cyan-100/70 border-2 border-cyan-200 hover:border-cyan-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
          >
            <div className="w-10 h-10 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center text-xl shrink-0 group-hover:scale-110 transition-transform">
              🔓
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-slate-900">Quand il se détache (Unsnap)</div>
              <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                Retrait ou arrachement d&apos;un snap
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
          onClick={() => {
            setActiveWizard({
              ...activeWizard,
              triggerType: 'target_arrived',
              triggerPhase: 'target_arrived',
              targetMode: 'any',
              targetType: undefined,
              targetId: undefined,
              targetTag: undefined,
              targetStateId: undefined,
              step: 2,
              objectPhase: 'subject',
              subjectSubStep: 'choose_object',
              targetSubStep: 'choose_object',
              actionSubStep: 'main',
            });
          }}
          className="flex-1 p-3 bg-white hover:bg-lime-100/70 border-2 border-lime-200 hover:border-lime-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
        >
          <div className="w-10 h-10 rounded-xl bg-lime-100 text-lime-700 flex items-center justify-center text-xl shrink-0 group-hover:scale-110 transition-transform">
            🏁
          </div>
          <div className="min-w-0">
            <div className="text-xs font-black text-slate-900">Quand une entité arrive sur sa cible</div>
            <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
              Cible, souris ou coordonnée atteinte
            </div>
          </div>
        </button>
      </div>

      {/* LIGNE 3 : CLICS (5 col) + SURVOL (4 col) + GLISSER-DÉPOSER (3 col) */}
      <div className="lg:col-span-5 bg-purple-50/50 p-3.5 rounded-3xl border border-purple-200/80 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black uppercase text-purple-800 tracking-wider">
            👆 Clics &amp; Pointeur
          </span>
          {subjectHint && (
            <span className="text-[10px] font-bold text-purple-600 bg-purple-100 px-2 py-0.5 rounded-full">
              {subjectHint}
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2 flex-1">
          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'click',
                triggerPhase: 'click',
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="p-2.5 bg-white hover:bg-purple-100/60 border-2 border-purple-100 hover:border-purple-500 rounded-2xl flex flex-col justify-between gap-1.5 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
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
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'click',
                triggerPhase: 'down',
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="p-2.5 bg-white hover:bg-purple-100/60 border-2 border-purple-100 hover:border-purple-500 rounded-2xl flex flex-col justify-between gap-1.5 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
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
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'click',
                triggerPhase: 'up',
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="p-2.5 bg-white hover:bg-purple-100/60 border-2 border-purple-100 hover:border-purple-500 rounded-2xl flex flex-col justify-between gap-1.5 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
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
        <span className="text-[11px] font-black uppercase text-amber-800 tracking-wider">
          👀 Survol Souris (Hover)
        </span>
        <div className="grid grid-cols-2 gap-2 flex-1">
          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'hover',
                triggerPhase: 'hover_enter',
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="p-2.5 bg-white hover:bg-amber-100/60 border-2 border-amber-100 hover:border-amber-500 rounded-2xl flex flex-col justify-between gap-1.5 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
          >
            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center text-lg group-hover:scale-110 transition-transform">
              👀
            </div>
            <div>
              <div className="text-xs font-black text-slate-900 group-hover:text-amber-800">
                Survol Entrée
              </div>
              <div className="text-[9px] text-slate-500 mt-0.5">Hover Enter</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'hover',
                triggerPhase: 'hover_exit',
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="p-2.5 bg-white hover:bg-amber-100/60 border-2 border-amber-100 hover:border-amber-500 rounded-2xl flex flex-col justify-between gap-1.5 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
          >
            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center text-lg group-hover:scale-110 transition-transform">
              🏃
            </div>
            <div>
              <div className="text-xs font-black text-slate-900 group-hover:text-amber-800">
                Survol Sortie
              </div>
              <div className="text-[9px] text-slate-500 mt-0.5">Hover Exit</div>
            </div>
          </button>
        </div>
      </div>

      <div className="lg:col-span-3 bg-emerald-50/50 p-3.5 rounded-3xl border border-emerald-200/80 flex flex-col gap-2.5">
        <span className="text-[11px] font-black uppercase text-emerald-800 tracking-wider">
          🫳 Glisser-Déposer
        </span>
        <button
          type="button"
          onClick={() => {
            setActiveWizard({
              ...activeWizard,
              triggerType: 'drag',
              triggerPhase: 'drag_release',
              step: 2,
              objectPhase: 'subject',
              subjectSubStep: 'choose_object',
              actionSubStep: 'main',
            });
          }}
          className="flex-1 p-3 bg-white hover:bg-emerald-100/60 border-2 border-emerald-100 hover:border-emerald-500 rounded-2xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
        >
          <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-xl shrink-0 group-hover:scale-110 transition-transform">
            🫳
          </div>
          <div className="min-w-0">
            <div className="text-xs font-black text-slate-900 group-hover:text-emerald-800 leading-tight">
              Relâcher libre
            </div>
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
        <div className="grid grid-cols-3 gap-2 flex-1">
          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'timer',
                timerInterval: 3,
                timerType: 'once',
                step: 3,
                actionSubStep: 'main',
              });
            }}
            className="p-2.5 bg-white hover:bg-cyan-100/60 border-2 border-cyan-100 hover:border-cyan-500 rounded-2xl flex flex-col justify-between text-left cursor-pointer transition-all shadow-2xs group"
          >
            <div className="text-lg">⏱️</div>
            <div>
              <div className="text-xs font-black text-slate-900 group-hover:text-cyan-800">
                Après 3s
              </div>
              <div className="text-[10px] text-slate-500">Timer unique</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'timer',
                timerInterval: 2,
                timerType: 'repeat',
                step: 3,
                actionSubStep: 'main',
              });
            }}
            className="p-2.5 bg-white hover:bg-cyan-100/60 border-2 border-cyan-100 hover:border-cyan-500 rounded-2xl flex flex-col justify-between text-left cursor-pointer transition-all shadow-2xs group"
          >
            <div className="text-lg">🔄</div>
            <div>
              <div className="text-xs font-black text-slate-900 group-hover:text-cyan-800">
                Toutes les 2s
              </div>
              <div className="text-[10px] text-slate-500">Récurrent</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'timer',
                timerInterval: activeWizard.timerInterval ?? 2,
                timerType: activeWizard.timerType ?? 'repeat',
                actionSubStep: 'config_event_params',
              });
            }}
            className="p-2.5 bg-white hover:bg-cyan-100/60 border-2 border-cyan-100 hover:border-cyan-500 rounded-2xl flex flex-col justify-between text-left cursor-pointer transition-all shadow-2xs group"
          >
            <div className="text-lg">⚙️</div>
            <div>
              <div className="text-xs font-black text-slate-900 group-hover:text-cyan-800">
                Personnaliser
              </div>
              <div className="text-[10px] text-slate-500">Durée exacte →</div>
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
          onClick={() => {
            setActiveWizard({
              ...activeWizard,
              triggerType: 'keyboard',
              triggerPhase:
                activeWizard.triggerPhase === 'up' || activeWizard.triggerPhase === 'key_up'
                  ? 'up'
                  : 'down',
              actionSubStep: 'key_picker',
            });
          }}
          className="flex-1 p-3 bg-white hover:bg-slate-200/80 border-2 border-slate-300 hover:border-indigo-500 rounded-2xl flex items-center gap-3 text-left cursor-pointer transition-all shadow-2xs group active:scale-[0.98]"
        >
          <div className="w-10 h-10 rounded-xl bg-slate-200 text-slate-800 flex items-center justify-center text-xl shrink-0 group-hover:scale-110 transition-transform">
            ⌨️
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-black text-slate-900 group-hover:text-indigo-800">
              Touche de Clavier
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              Espace, Flèches, Z/Q/S/D, Entrée… →
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 shrink-0" />
        </button>
      </div>

      {/* LIGNE 5 : ÉTATS, PROXIMITÉ, BORDS, SCORE, JOINT & CAMÉRA (3×2 symétrique) */}
      <div className="lg:col-span-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-violet-50/50 p-3.5 rounded-2xl border border-violet-200 flex flex-col gap-2">
          <div className="text-[11px] font-black uppercase text-violet-800 tracking-wider">
            🔄 Changement d&apos;État
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'state_change',
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="flex-1 p-2.5 bg-white hover:bg-violet-100 border border-violet-200 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs group"
          >
            <span className="text-xl shrink-0">✨</span>
            <div className="min-w-0">
              <div className="text-xs font-black text-slate-900">Nouveau statut</div>
              <div className="text-[10px] text-slate-500">L&apos;objet passe à l&apos;état X</div>
            </div>
          </button>
        </div>

        <div className="bg-sky-50/50 p-3.5 rounded-2xl border border-sky-200 flex flex-col gap-2">
          <div className="text-[11px] font-black uppercase text-sky-800 tracking-wider">
            📏 Proximité
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'proximity',
                proximityDistance: 80,
                actionSubStep: 'config_event_params',
              });
            }}
            className="flex-1 p-2.5 bg-white hover:bg-sky-100 border border-sky-200 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs group"
          >
            <span className="text-xl shrink-0">📏</span>
            <div className="min-w-0">
              <div className="text-xs font-black text-slate-900">{formatRoleLabel('Approche Cible', targetHint)}</div>
              <div className="text-[10px] text-slate-500">Définir le rayon en px →</div>
            </div>
          </button>
        </div>

        <div className="bg-rose-50/50 p-3.5 rounded-2xl border border-rose-200 flex flex-col gap-2">
          <div className="text-[11px] font-black uppercase text-rose-800 tracking-wider">
            🖼️ Bords (Monde / Cadre)
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'boundary',
                boundaryEdge: 'any',
                boundarySpace: activeWizard.boundarySpace || 'world',
                actionSubStep: 'config_event_params',
              });
            }}
            className="flex-1 p-2.5 bg-white hover:bg-rose-100 border border-rose-200 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs group"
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
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'variable',
                variableName: activeWizard.variableName || 'score',
                variableOperator: activeWizard.variableOperator || '>=',
                variableValue: activeWizard.variableValue ?? 5,
                variableTriggerMode: activeWizard.variableTriggerMode || 'threshold',
                actionSubStep: 'config_event_params',
              });
            }}
            className="flex-1 p-2.5 bg-white hover:bg-amber-100 border border-amber-200 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs group"
          >
            <span className="text-xl shrink-0">📊</span>
            <div className="min-w-0">
              <div className="text-xs font-black text-slate-900">Variable &amp; Score</div>
              <div className="text-[10px] text-slate-500">Seuil ou changement (Global) →</div>
            </div>
          </button>
        </div>

        <div className="bg-red-50/50 p-3.5 rounded-2xl border border-red-200 flex flex-col gap-2">
          <div className="text-[11px] font-black uppercase text-red-800 tracking-wider">
            ⛓️‍💥 Rupture de Joint
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'joint_break',
                triggerPhase: 'joint_break',
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="flex-1 p-2.5 bg-white hover:bg-red-100/70 border border-red-200 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs group"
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
            onClick={() => {
              setActiveWizard({
                ...activeWizard,
                triggerType: 'camera_follow',
                triggerPhase: 'camera_follow',
                step: 2,
                objectPhase: 'subject',
                subjectSubStep: 'choose_object',
                actionSubStep: 'main',
              });
            }}
            className="flex-1 p-2.5 bg-white hover:bg-teal-100/70 border border-teal-200 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-all shadow-2xs group"
          >
            <span className="text-xl shrink-0">🎥</span>
            <div className="min-w-0">
              <div className="text-xs font-black text-slate-900">Caméra suit une entité</div>
              <div className="text-[10px] text-slate-500">
                Déclenché quand la cible suivie change
              </div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
