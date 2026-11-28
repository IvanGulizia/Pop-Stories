import React from 'react';
import { ChevronLeft, X, Zap } from 'lucide-react';
import {
  CustomParticlePreset,
  CustomSound,
  Entity,
  RuleAction,
} from '../../types';
import {
  EntityOption,
  WizardData,
  resolveWizardSubjectHint,
  resolveWizardTargetHint,
} from './ruleBookTypes';
import { WizardStep1Condition } from './WizardStep1Condition';
import { WizardStep2Objects } from './WizardStep2Objects';
import { WizardStep3Actions } from './WizardStep3Actions';
import { useSceneStore, EMPTY_RECORD } from '../../store/useSceneStore';

interface RuleCreationWizardModalProps {
  activeWizard: WizardData;
  setActiveWizard: React.Dispatch<React.SetStateAction<WizardData | null>>;
  entities: Record<string, Entity>;
  entityList: Entity[];
  availableEntityOptions: EntityOption[];
  allProjectTags: string[];
  customSounds: CustomSound[];
  customParticles: CustomParticlePreset[];
  setIsSoundModalOpen: (open: boolean) => void;
  setParticleEditorContext: React.Dispatch<
    React.SetStateAction<{ target: 'wizard' | 'modal'; initialView?: 'studio' | 'draw_custom' } | null>
  >;
  getEntityObj: (type?: string) => Entity | undefined;
  completeWizardWithAction: (action?: Omit<RuleAction, 'id'>) => void;
}

export function RuleCreationWizardModal({
  activeWizard,
  setActiveWizard,
  entities,
  entityList,
  availableEntityOptions,
  allProjectTags,
  customSounds,
  customParticles,
  setIsSoundModalOpen,
  setParticleEditorContext,
  getEntityObj,
  completeWizardWithAction,
}: RuleCreationWizardModalProps) {
  const isWizardGlobal = ['timer', 'keyboard', 'variable'].includes(activeWizard.triggerType);
  const isWizardRelational =
    activeWizard.triggerType === 'collision' ||
    activeWizard.triggerType === 'proximity' ||
    activeWizard.triggerType === 'target_arrived' ||
    activeWizard.triggerType === 'snap';
  const wizardObjectPhase = activeWizard.objectPhase || 'subject';
  const hasWizardParams = true;

  const customArchetypes = useSceneStore((s) => s.customArchetypes || EMPTY_RECORD);
  const isPickingSpawnOnCanvas = useSceneStore((s) => Boolean(s.spawnCanvasPick || s.snapPinCanvasPick));
  const wizardSubjectHint = resolveWizardSubjectHint(activeWizard, {
    entities,
    customArchetypes,
    availableEntityOptions,
    getEntityObj,
  });
  const wizardTargetHint = resolveWizardTargetHint(activeWizard, {
    entities,
    customArchetypes,
    availableEntityOptions,
    getEntityObj,
  });

  const isStep1Main = activeWizard.step === 1 && (!activeWizard.actionSubStep || activeWizard.actionSubStep === 'main');
  const isStep1Params =
    activeWizard.step === 1 &&
    (activeWizard.actionSubStep === 'config_event_params' || activeWizard.actionSubStep === 'key_picker');
  const subjectHasMultiStates =
    (activeWizard.subjectMode === 'type' || activeWizard.subjectMode === 'instance') &&
    Object.keys(getEntityObj(activeWizard.subjectType)?.states || {}).length > 1;
  const targetHasMultiStates =
    (activeWizard.targetMode === 'type' || activeWizard.targetMode === 'instance') &&
    Object.keys(getEntityObj(activeWizard.targetType)?.states || {}).length > 1;

  return (
    <div
      data-modal-open={isPickingSpawnOnCanvas ? undefined : 'true'}
      className={`fixed inset-x-0 top-16 bottom-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center px-3 sm:px-6 pb-4 ${
        isPickingSpawnOnCanvas ? 'hidden' : ''
      }`}
    >
      <div
        className="bg-white rounded-3xl border border-slate-200 p-5 w-full max-w-6xl h-full shadow-2xl space-y-3 animate-in fade-in zoom-in-95 duration-150 flex flex-col overflow-hidden"
      >
        {/* Header with Back Button */}
        <div className="border-b border-slate-100 pb-3 shrink-0 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {(activeWizard.step > 1 || (activeWizard.step === 1 && activeWizard.actionSubStep && activeWizard.actionSubStep !== 'main')) && (
              <button
                type="button"
                onClick={() => {
                  if (activeWizard.step === 3) {
                    if (activeWizard.actionSubStep === 'toggle_states_picker') {
                      setActiveWizard({ ...activeWizard, actionSubStep: 'toggle_entity_picker' });
                    } else if (activeWizard.actionSubStep === 'spawn_location_picker') {
                      const spEnt = getEntityObj(activeWizard.pendingSpawnType);
                      const hasMultiStates = Object.keys(spEnt?.states || {}).length > 1;
                      setActiveWizard({
                        ...activeWizard,
                        actionSubStep: hasMultiStates ? 'spawn_state_picker' : 'spawn_entity_picker',
                      });
                    } else if (activeWizard.actionSubStep === 'spawn_state_picker') {
                      setActiveWizard({ ...activeWizard, actionSubStep: 'spawn_entity_picker' });
                    } else if (activeWizard.actionSubStep === 'third_party_state_picker') {
                      setActiveWizard({ ...activeWizard, actionSubStep: 'third_party_entity_picker' });
                    } else if (activeWizard.actionSubStep && activeWizard.actionSubStep !== 'main') {
                      setActiveWizard({ ...activeWizard, actionSubStep: 'main' });
                    } else if (isWizardGlobal) {
                      setActiveWizard({
                        ...activeWizard,
                        step: 1,
                        actionSubStep: 'main',
                      });
                    } else {
                      setActiveWizard({
                        ...activeWizard,
                        step: 2,
                        objectPhase: isWizardRelational ? 'target' : 'subject',
                        subjectSubStep: 'choose_object',
                        targetSubStep: 'choose_object',
                        actionSubStep: 'main',
                      });
                    }
                  } else if (activeWizard.step === 2) {
                    if (wizardObjectPhase === 'target') {
                      if (activeWizard.targetSubStep === 'choose_state') {
                        setActiveWizard({ ...activeWizard, targetSubStep: 'choose_object' });
                      } else {
                        setActiveWizard({
                          ...activeWizard,
                          objectPhase: 'subject',
                          subjectSubStep: 'choose_object',
                        });
                      }
                    } else if (activeWizard.subjectSubStep === 'choose_state') {
                      setActiveWizard({ ...activeWizard, subjectSubStep: 'choose_object' });
                    } else {
                      setActiveWizard({
                        ...activeWizard,
                        step: 1,
                        actionSubStep: 'main',
                      });
                    }
                  } else {
                    setActiveWizard({ ...activeWizard, actionSubStep: 'main' });
                  }
                }}
                className="p-2 text-slate-500 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer transition-colors"
                title="Revenir à l'étape précédente"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <div>
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-500 shrink-0" />
                <span>
                  {activeWizard.step === 1 &&
                    (activeWizard.actionSubStep === 'key_picker'
                      ? '1. Condition — Choisir une touche'
                      : activeWizard.actionSubStep === 'config_event_params'
                      ? '1. Condition — Paramètres'
                      : '1. Quand la règle se déclenche-t-elle ?')}
                  {activeWizard.step === 2 &&
                    (isWizardGlobal
                      ? '2. Portée globale'
                      : wizardObjectPhase === 'target'
                      ? activeWizard.targetSubStep === 'choose_state'
                        ? `2. État requis${wizardTargetHint ? ` (${wizardTargetHint})` : ''}`
                        : '2. Quel objet Cible ?'
                      : activeWizard.subjectSubStep === 'choose_state'
                      ? `2. État requis${wizardSubjectHint ? ` (${wizardSubjectHint})` : ''}`
                      : '2. Quel objet Sujet ?')}
                  {activeWizard.step === 3 && '3. Que doit-il se passer ? (Action)'}
                </span>
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveWizard(null)}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barre de navigation unifiée sur 1 ligne */}
        <div className="flex items-center gap-1.5 flex-wrap bg-slate-50 px-3 py-2 rounded-2xl border border-slate-200/90 text-[11px] shrink-0">
          <button
            type="button"
            onClick={() => setActiveWizard({ ...activeWizard, step: 1, actionSubStep: 'main' })}
            className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
              isStep1Main
                ? 'bg-slate-900 text-white shadow-2xs'
                : activeWizard.step > 1
                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/80'
                : 'text-slate-700 hover:bg-white hover:text-indigo-700'
            }`}
          >
            1. Condition
          </button>

          {hasWizardParams && (
            <button
              type="button"
              onClick={() =>
                setActiveWizard({
                  ...activeWizard,
                  step: 1,
                  actionSubStep: activeWizard.triggerType === 'keyboard' ? 'key_picker' : 'config_event_params',
                })
              }
              className={`px-2 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                isStep1Params
                  ? 'bg-amber-500 text-white shadow-2xs'
                  : 'text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200/80'
              }`}
            >
              {activeWizard.triggerType === 'keyboard' ? '⌨️ Touche' : '⚙️ Paramètres'}
            </button>
          )}

          <span className="text-slate-300">›</span>

          {!isWizardGlobal ? (
            <>
              <button
                type="button"
                onClick={() =>
                  setActiveWizard({
                    ...activeWizard,
                    step: 2,
                    objectPhase: 'subject',
                    subjectSubStep: 'choose_object',
                    actionSubStep: 'main',
                  })
                }
                className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                  activeWizard.step === 2 && wizardObjectPhase === 'subject' && activeWizard.subjectSubStep !== 'choose_state'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : activeWizard.step > 2 && wizardSubjectHint
                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/80'
                    : 'text-slate-700 hover:bg-white hover:text-indigo-700'
                }`}
              >
                2. Sujet{wizardSubjectHint ? ` (${wizardSubjectHint})` : ''}
              </button>

              {subjectHasMultiStates && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveWizard({
                      ...activeWizard,
                      step: 2,
                      objectPhase: 'subject',
                      subjectSubStep: 'choose_state',
                      actionSubStep: 'main',
                    })
                  }
                  title={wizardSubjectHint ? `État de ${wizardSubjectHint}` : 'État du Sujet'}
                  className={`px-2 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                    activeWizard.step === 2 && wizardObjectPhase === 'subject' && activeWizard.subjectSubStep === 'choose_state'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-indigo-700 bg-indigo-50 hover:bg-indigo-100'
                  }`}
                >
                  🎭 État
                </button>
              )}

              {isWizardRelational && (
                <>
                  <span className="text-slate-300">›</span>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveWizard({
                        ...activeWizard,
                        step: 2,
                        objectPhase: 'target',
                        targetSubStep: 'choose_object',
                        actionSubStep: 'main',
                      })
                    }
                    className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                      activeWizard.step === 2 && wizardObjectPhase === 'target' && activeWizard.targetSubStep !== 'choose_state'
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : activeWizard.step > 2 && wizardTargetHint
                        ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/80'
                        : 'text-slate-700 hover:bg-white hover:text-emerald-700'
                    }`}
                  >
                    🎯 Cible{wizardTargetHint ? ` (${wizardTargetHint})` : ''}
                  </button>

                  {targetHasMultiStates && (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveWizard({
                          ...activeWizard,
                          step: 2,
                          objectPhase: 'target',
                          targetSubStep: 'choose_state',
                          actionSubStep: 'main',
                        })
                      }
                      title={wizardTargetHint ? `État de ${wizardTargetHint}` : 'État de la Cible'}
                      className={`px-2 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                        activeWizard.step === 2 && wizardObjectPhase === 'target' && activeWizard.targetSubStep === 'choose_state'
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                      }`}
                    >
                      🎭 État
                    </button>
                  )}
                </>
              )}
            </>
          ) : (
            <span className="px-2 py-1 rounded-lg bg-slate-200/70 text-slate-500 font-bold">
              🌐 Global
            </span>
          )}

          <span className="text-slate-300">›</span>
          <button
            type="button"
            onClick={() => setActiveWizard({ ...activeWizard, step: 3, actionSubStep: 'main' })}
            className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
              activeWizard.step === 3
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'text-slate-700 hover:bg-white hover:text-indigo-700'
            }`}
          >
            3. Action
          </button>
        </div>

        {/* --- BODY (Large Cards Grid) --- */}
        <div className="overflow-y-auto flex-1 pr-1 py-1">
          {activeWizard.step === 1 && (
            <WizardStep1Condition
              activeWizard={activeWizard}
              setActiveWizard={setActiveWizard}
              isWizardGlobal={isWizardGlobal}
              isWizardRelational={isWizardRelational}
            />
          )}

          {activeWizard.step === 2 && (
            <WizardStep2Objects
              activeWizard={activeWizard}
              setActiveWizard={setActiveWizard}
              isWizardGlobal={isWizardGlobal}
              isWizardRelational={isWizardRelational}
              wizardObjectPhase={wizardObjectPhase}
              entities={entities}
              entityList={entityList}
              availableEntityOptions={availableEntityOptions}
              allProjectTags={allProjectTags}
              getEntityObj={getEntityObj}
            />
          )}

          {activeWizard.step === 3 && (
            <WizardStep3Actions
              activeWizard={activeWizard}
              setActiveWizard={setActiveWizard}
              isWizardGlobal={isWizardGlobal}
              isWizardRelational={isWizardRelational}
              entities={entities}
              availableEntityOptions={availableEntityOptions}
              allProjectTags={allProjectTags}
              customSounds={customSounds}
              customParticles={customParticles}
              setIsSoundModalOpen={setIsSoundModalOpen}
              setParticleEditorContext={setParticleEditorContext}
              getEntityObj={getEntityObj}
              completeWizardWithAction={completeWizardWithAction}
            />
          )}
        </div>
      </div>
    </div>
  );
}
