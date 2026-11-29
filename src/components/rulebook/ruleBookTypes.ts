import {
  TriggerType,
  TriggerPhase,
  ActionType,
  EntityType,
  EntityId,
  SelectionMode,
  ActionTargetMode,
  SoundType,
  ParticleShape,
  ParentOffset,
  CustomParticlePreset,
  CustomParticleUsageMode,
  SceneTransitionType,
  CameraFollowMode,
  CollisionSideFilter,
  ParticleAnchorPreset,
  ParticleColorMode,
  ParticleDirectionMode,
  ParticleEmissionShape,
  Position,
  SetEntityEnabledScope,
  SnapAlignmentMode,
  SnapAnchorPreset,
  SnapAttachBehavior,
  AnchorBoundsSource,
  Entity,
  RuleTrigger,
} from '../../types';

export const SCENE_TRANSITION_OPTIONS: {
  id: SceneTransitionType;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'fade', label: '🌑 Fondu au noir', shortLabel: 'Fondu noir' },
  { id: 'fade_white', label: '⬜ Fondu au blanc', shortLabel: 'Fondu blanc' },
  { id: 'slide_left', label: '⬅️ Glissement gauche', shortLabel: 'Glissé ←' },
  { id: 'slide_right', label: '➡️ Glissement droite', shortLabel: 'Glissé →' },
  { id: 'slide_up', label: '⬆️ Glissement haut', shortLabel: 'Glissé ↑' },
  { id: 'slide_down', label: '⬇️ Glissement bas', shortLabel: 'Glissé ↓' },
  { id: 'push_left', label: '⬅️ Poussée gauche (Push)', shortLabel: 'Push ←' },
  { id: 'push_right', label: '➡️ Poussée droite (Push)', shortLabel: 'Push →' },
  { id: 'push_up', label: '⬆️ Poussée haut (Push)', shortLabel: 'Push ↑' },
  { id: 'push_down', label: '⬇️ Poussée bas (Push)', shortLabel: 'Push ↓' },
  { id: 'iris', label: '🎯 Iris (noir)', shortLabel: 'Iris noir' },
  { id: 'iris_white', label: '⚪ Iris (blanc)', shortLabel: 'Iris blanc' },
  { id: 'wipe_left', label: '🧹 Balayage', shortLabel: 'Balayage' },
  { id: 'curtain', label: '🎭 Rideau théâtre', shortLabel: 'Rideau' },
  { id: 'zoom_fade', label: '🔍 Zoom + fondu', shortLabel: 'Zoom fondu' },
  { id: 'none', label: '⚡ Instantanée', shortLabel: 'Instantané' },
];

export function getSceneTransitionShortLabel(transition?: SceneTransitionType): string {
  const id = transition || 'fade';
  return SCENE_TRANSITION_OPTIONS.find((opt) => opt.id === id)?.shortLabel || 'Fondu noir';
}

export interface RuleEntityHintContext {
  entities?: Record<string, Entity>;
  customArchetypes?: Record<string, Entity>;
  availableEntityOptions?: EntityOption[];
  getEntityObj?: (type?: EntityType) => Entity | undefined;
  fallbackLabel?: string;
}

export function resolveRuleEntityHint(
  params: {
    mode?: SelectionMode | string;
    entityId?: string;
    entityType?: EntityType;
    tag?: string;
  } & RuleEntityHintContext
): string | undefined {
  const {
    mode,
    entityId,
    entityType,
    tag,
    entities,
    customArchetypes,
    availableEntityOptions,
    getEntityObj,
    fallbackLabel,
  } = params;

  if (mode === 'any') return 'Tout objet';
  if (mode === 'tag') {
    const cleanTag = tag?.replace(/^#/, '').trim();
    return cleanTag ? `#${cleanTag}` : '#tag';
  }
  if (mode === 'instance' && entityId && entities?.[entityId]?.name) {
    return entities[entityId].name;
  }
  if (entityType) {
    const byInstance = Object.values(entities || {}).find((e) => e.type === entityType)?.name;
    if (byInstance) return byInstance;
    const byGetter = getEntityObj?.(entityType)?.name;
    if (byGetter) return byGetter;
    const byArchetype = customArchetypes?.[entityType]?.name;
    if (byArchetype) return byArchetype;
    const byOption = availableEntityOptions?.find((o) => o.type === entityType)?.label;
    if (byOption && !byOption.startsWith('custom_')) return byOption;
    if (!entityType.startsWith('custom_')) return entityType;
  }
  if (entityId && entities?.[entityId]?.name) {
    return entities[entityId].name;
  }
  return fallbackLabel;
}

export function resolveTriggerSubjectHint(
  trigger: Pick<RuleTrigger, 'subjectMode' | 'subjectId' | 'subjectType' | 'subjectTag'>,
  ctx: RuleEntityHintContext = {}
): string | undefined {
  const mode =
    trigger.subjectMode ||
    (trigger.subjectId ? 'instance' : trigger.subjectTag ? 'tag' : 'type');
  return resolveRuleEntityHint({
    mode,
    entityId: trigger.subjectId,
    entityType: trigger.subjectType,
    tag: trigger.subjectTag,
    ...ctx,
  });
}

export function resolveTriggerTargetHint(
  trigger: Pick<RuleTrigger, 'type' | 'targetMode' | 'targetId' | 'targetType' | 'targetTag'>,
  ctx: RuleEntityHintContext = {}
): string | undefined {
  const mode =
    trigger.targetMode ||
    (trigger.targetId
      ? 'instance'
      : trigger.targetTag
      ? 'tag'
      : trigger.type === 'target_arrived' || trigger.type === 'snap'
      ? 'any'
      : 'type');
  return resolveRuleEntityHint({
    mode,
    entityId: trigger.targetId,
    entityType: trigger.targetType,
    tag: trigger.targetTag,
    ...ctx,
  });
}

export function resolveWizardSubjectHint(
  wizard: Pick<WizardData, 'subjectMode' | 'subjectId' | 'subjectType' | 'subjectTag'>,
  ctx: RuleEntityHintContext = {}
): string | undefined {
  const mode =
    wizard.subjectMode ||
    (wizard.subjectId ? 'instance' : wizard.subjectTag ? 'tag' : 'type');
  return resolveRuleEntityHint({
    mode,
    entityId: wizard.subjectId,
    entityType: wizard.subjectType,
    tag: wizard.subjectTag,
    ...ctx,
  });
}

export function resolveWizardTargetHint(
  wizard: Pick<WizardData, 'triggerType' | 'targetMode' | 'targetId' | 'targetType' | 'targetTag'>,
  ctx: RuleEntityHintContext = {}
): string | undefined {
  if (
    !wizard.targetMode &&
    !wizard.targetId &&
    !wizard.targetType &&
    !wizard.targetTag &&
    wizard.triggerType !== 'target_arrived' &&
    wizard.triggerType !== 'snap'
  ) {
    return ctx.fallbackLabel;
  }
  const mode =
    wizard.targetMode ||
    (wizard.targetId
      ? 'instance'
      : wizard.targetTag
      ? 'tag'
      : wizard.triggerType === 'target_arrived' || wizard.triggerType === 'snap'
      ? 'any'
      : 'type');
  return resolveRuleEntityHint({
    mode,
    entityId: wizard.targetId,
    entityType: wizard.targetType,
    tag: wizard.targetTag,
    ...ctx,
  });
}

export function formatRoleLabel(roleLabel: string, hint?: string): string {
  const cleanHint = hint?.trim();
  if (!cleanHint) return roleLabel;
  if (cleanHint.toLowerCase() === roleLabel.trim().toLowerCase()) return roleLabel;
  return `${roleLabel} (${cleanHint})`;
}

export type ActiveModal =
  | {
      type: 'subject';
      ruleId: string;
      subStep?: 'choose_object' | 'choose_state';
      selectedEntityType?: EntityType;
      selectionMode?: SelectionMode;
      selectedEntityId?: EntityId;
      tagInput?: string;
    }
  | {
      type: 'target';
      ruleId: string;
      subStep?: 'choose_object' | 'choose_state';
      selectedEntityType?: EntityType;
      selectionMode?: SelectionMode;
      selectedEntityId?: EntityId;
      tagInput?: string;
    }
  | {
      type: 'event';
      ruleId: string;
      subStep?: 'main' | 'key_picker' | 'config_event_params';
      triggerType?: TriggerType;
      triggerPhase?: TriggerPhase;
      timerInterval?: number;
      timerType?: 'once' | 'repeat';
      keyName?: string;
      keyCode?: string;
      proximityDistance?: number;
      boundaryEdge?: 'any' | 'top' | 'bottom' | 'left' | 'right';
      boundarySpace?: 'world' | 'viewport';
      collisionSide?: CollisionSideFilter;
      collisionSideTarget?: 'subject' | 'target';
      collisionRequireDownward?: boolean;
      variableName?: string;
      variableOperator?: '>=' | '==' | '<=' | '>' | '<' | '!=';
      variableValue?: number;
      variableTriggerMode?: 'threshold' | 'on_change';
      autoRevert?: boolean;
      collisionExitMargin?: number;
      collisionTriggerOnce?: boolean;
      triggerMaxCount?: number;
      triggerCooldownSec?: number;
      triggerStartDelaySec?: number;
      triggerRequireReset?: boolean;
    }
  | {
      type: 'action';
      ruleId: string;
      actionIndex?: number;
      actionId?: string;
      subStep?:
        | 'main'
        | 'choose_state'
        | 'choose_third_party_entity'
        | 'choose_third_party_state'
        | 'choose_third_party_destroy'
        | 'choose_toggle_entity'
        | 'choose_toggle_states'
        | 'choose_spawn_entity'
        | 'choose_spawn_state'
        | 'choose_spawn_location'
        | 'choose_sound'
        | 'choose_delay_duration'
        | 'choose_particles'
        | 'choose_attach_parent'
        | 'choose_detach_parent'
        | 'choose_snap_to'
        | 'choose_unsnap'
        | 'choose_move_entity'
        | 'choose_apply_impulse'
        | 'choose_set_entity_enabled'
        | 'choose_variable_action'
        | 'choose_scene_action'
        | 'choose_camera_action'
        | 'choose_control_animation';
      actionType?: ActionType;
      targetMode?: ActionTargetMode;
      targetId?: EntityId;
      selectedTargetType?: EntityType;
      variableName?: string;
      variableOperation?: 'set' | 'add' | 'subtract' | 'multiply';
      variableValue?: number;
      scoreAmount?: number;
      pendingSpawnType?: EntityType;
      pendingSpawnInitialStateId?: string;
      toggleStateA?: string;
      toggleStateB?: string;
      toggleTargetStateId?: string;
      toggleMode?: 'two_states' | 'current_and_target' | 'cycle_all';
      delayDuration?: number;
      spawnOffset?: { x: number; y: number };
      spawnAbsoluteCoords?: { x: number; y: number };
      targetTag?: string;
      // Particles config
      particleOriginMode?:
        | 'subject'
        | 'target'
        | 'entity'
        | 'type'
        | 'tag'
        | 'last_spawned'
        | 'event_point'
        | 'coordinates'
        | 'mouse';
      particleOriginEntityId?: string;
      particleOriginEntityType?: EntityType;
      particleOriginTag?: string;
      particleCoords?: Position;
      particleAnchor?: ParticleAnchorPreset;
      particleAnchorBoundsSource?: AnchorBoundsSource;
      particleOffsetX?: number;
      particleOffsetY?: number;
      particleMatchOriginRotation?: boolean;
      particleCount?: number;
      particleCountMax?: number;
      particleColor?: string;
      particleColor2?: string;
      particleColorMode?: ParticleColorMode;
      particleShape?: ParticleShape;
      customParticleId?: string;
      customParticleIds?: string[];
      customParticleMode?: CustomParticleUsageMode;
      useParticleTint?: boolean;
      particleSpeed?: number;
      particleSpeedMax?: number;
      particleSize?: number;
      particleSizeMax?: number;
      particleEndSizeScale?: number;
      particleLifetime?: number;
      particleLifetimeMax?: number;
      particleGravity?: number;
      particleDrag?: number;
      particleOpacityStart?: number;
      particleOpacityEnd?: number;
      particleSpinSpeed?: number;
      particleSpread?: number;
      particleAngle?: number;
      particleDirectionMode?: ParticleDirectionMode;
      particleDirectionTargetMode?: 'subject' | 'target' | 'entity' | 'type' | 'tag' | 'last_spawned' | 'mouse';
      particleDirectionTargetEntityId?: EntityId;
      particleDirectionTargetEntityType?: EntityType;
      particleDirectionTargetTag?: string;
      particleEmitDuration?: number;
      particleEmitRate?: number;
      particleBurstCount?: number;
      particleBurstInterval?: number;
      particleEmissionShape?: ParticleEmissionShape;
      particleEmissionRadius?: number;
      particleEmissionWidth?: number;
      particleEmissionHeight?: number;
      // Parenting config
      parentChildMode?: ActionTargetMode;
      parentChildId?: string;
      parentChildType?: EntityType;
      parentChildTag?: string;
      parentTargetMode?: 'subject' | 'target' | 'entity' | 'type' | 'tag' | 'last_spawned';
      parentEntityId?: string;
      parentEntityType?: EntityType;
      parentEntityTag?: string;
      parentOffset?: ParentOffset;
      attachKeepCurrentOffset?: boolean;
      attachDisableCollisions?: boolean;
      detachImpulseSpeed?: number;
      detachImpulseAngle?: number;
      // Move Entity config
      moveDistance?: number;
      moveDirectionMode?: 'cardinal' | 'angle' | 'facing' | 'toward_target' | 'away_target';
      moveCardinal?: 'right' | 'left' | 'up' | 'down';
      moveAngle?: number;
      moveApplyMode?: 'instant' | 'impulse';
      moveTargetMode?: 'subject' | 'target' | 'entity' | 'type' | 'tag' | 'last_spawned' | 'mouse';
      moveTargetEntityId?: string;
      moveTargetEntityType?: EntityType;
      moveTargetTag?: string;
      // Apply Impulse config
      impulseStrength?: number;
      impulseDirectionMode?: 'cardinal' | 'angle' | 'facing' | 'toward_target' | 'away_target';
      impulseCardinal?: 'right' | 'left' | 'up' | 'down';
      impulseAngle?: number;
      impulseApplyMode?: 'add' | 'set';
      impulseTargetMode?: 'subject' | 'target' | 'entity' | 'type' | 'tag' | 'last_spawned' | 'mouse';
      impulseTargetEntityId?: string;
      impulseTargetEntityType?: EntityType;
      impulseTargetTag?: string;
      impulseAngular?: number;
      // Set Entity Enabled config
      enabledActionMode?: 'enable' | 'disable' | 'toggle';
      enabledScope?: SetEntityEnabledScope;
      // Scene change config
      targetSceneId?: string;
      sceneTransition?: SceneTransitionType;
      sceneTransitionDuration?: number;
      // Camera action config
      cameraCommand?: 'shake' | 'zoom' | 'follow' | 'move_to' | 'reset';
      cameraShakeIntensity?: number;
      cameraShakeDuration?: number;
      cameraZoom?: number;
      cameraDuration?: number;
      cameraFollowMode?: CameraFollowMode;
      cameraTargetMode?: 'subject' | 'target' | 'entity' | 'type' | 'tag' | 'last_spawned';
      cameraTargetId?: string;
      cameraTargetType?: EntityType;
      cameraTargetTag?: string;
      cameraPosition?: { x: number; y: number };
      cameraMoveTargetKind?: 'position' | 'entity';
      // Snap / Unsnap config
      snapTargetMode?: 'subject' | 'target' | 'entity' | 'type' | 'tag' | 'last_spawned' | 'any';
      snapTargetEntityId?: EntityId;
      snapTargetEntityType?: EntityType;
      snapTargetTag?: string;
      snapAlignment?: SnapAlignmentMode;
      snapSourceAnchor?: SnapAnchorPreset;
      snapTargetAnchor?: SnapAnchorPreset;
      snapSourceAnchorBounds?: AnchorBoundsSource;
      snapTargetAnchorBounds?: AnchorBoundsSource;
      snapCustomSourceAnchor?: Position;
      snapCustomTargetAnchor?: Position;
      snapOffsetX?: number;
      snapOffsetY?: number;
      snapMatchRotation?: boolean;
      snapRotationOffset?: number;
      snapAttachBehavior?: SnapAttachBehavior;
      snapJointConfig?: Partial<ParentOffset>;
      unsnapImpulseSpeed?: number;
      unsnapImpulseAngle?: number;
      unsnapCooldownSec?: number;
      // Control Animation config
      animControlMode?: 'set_frame' | 'step_frame' | 'set_progress' | 'reset' | 'play' | 'pause' | 'set_speed';
      animFrameNumber?: number;
      animStepDelta?: number;
      animProgressPercent?: number;
      animLoopOnStep?: boolean;
      animSpeedMultiplier?: number;
    }
  | null;

export type ActionModalSubStep = Extract<NonNullable<ActiveModal>, { type: 'action' }>['subStep'];

export interface WizardData {
  step: 1 | 2 | 3; // 1: Condition, 2: Objets (Sujet / Cible), 3: Action
  objectPhase?: 'subject' | 'target';
  subjectSubStep?: 'choose_object' | 'choose_state';
  targetSubStep?: 'choose_object' | 'choose_state';
  actionSubStep?:
    | 'main'
    | 'config_event_params'
    | 'state_picker'
    | 'third_party_entity_picker'
    | 'third_party_state_picker'
    | 'third_party_destroy_picker'
    | 'toggle_entity_picker'
    | 'toggle_states_picker'
    | 'spawn_entity_picker'
    | 'spawn_state_picker'
    | 'spawn_location_picker'
    | 'sound_picker'
    | 'key_picker'
    | 'delay_duration_picker'
    | 'particle_picker'
    | 'attach_parent_picker'
    | 'detach_parent_picker'
    | 'snap_to_picker'
    | 'unsnap_picker'
    | 'move_entity_picker'
    | 'apply_impulse_picker'
    | 'set_entity_enabled_picker'
    | 'variable_action_picker'
    | 'scene_action_picker'
    | 'camera_action_picker'
    | 'control_animation_picker';
  delayDuration?: number;
  variableOperation?: 'set' | 'add' | 'subtract' | 'multiply';
  scoreAmount?: number;
  name: string;
  subjectMode?: SelectionMode;
  subjectId?: EntityId;
  subjectType?: EntityType;
  subjectTag?: string;
  subjectStateId?: string;
  triggerType: TriggerType;
  triggerPhase?: TriggerPhase;
  targetMode?: SelectionMode;
  targetId?: EntityId;
  targetType?: EntityType;
  targetTag?: string;
  targetStateId?: string;
  actionType?: ActionType;
  actionTargetMode?: ActionTargetMode;
  actionTargetId?: EntityId;
  actionTargetType?: EntityType;
  actionTargetStateId?: string;
  pendingSpawnType?: EntityType;
  actionSpawnEntityType?: EntityType;
  actionSpawnInitialStateId?: string;
  actionSpawnLocationMode?:
    | 'at_subject'
    | 'at_target'
    | 'at_entity'
    | 'at_event_point'
    | 'offset_subject'
    | 'offset_target'
    | 'offset_entity'
    | 'offset_event_point'
    | 'random'
    | 'absolute';
  actionSoundType?: SoundType;
  toggleStateA?: string;
  toggleStateB?: string;
  toggleTargetStateId?: string;
  toggleMode?: 'two_states' | 'current_and_target' | 'cycle_all';
  actionTargetTag?: string;

  // Particles config
  particleOriginMode?:
    | 'subject'
    | 'target'
    | 'entity'
    | 'type'
    | 'tag'
    | 'last_spawned'
    | 'event_point'
    | 'coordinates'
    | 'mouse';
  particleOriginEntityId?: string;
  particleOriginEntityType?: EntityType;
  particleOriginTag?: string;
  particleCoords?: Position;
  particleAnchor?: ParticleAnchorPreset;
  particleAnchorBoundsSource?: AnchorBoundsSource;
  particleOffsetX?: number;
  particleOffsetY?: number;
  particleMatchOriginRotation?: boolean;
  particleCount?: number;
  particleCountMax?: number;
  particleColor?: string;
  particleColor2?: string;
  particleColorMode?: ParticleColorMode;
  particleShape?: ParticleShape;
  customParticleId?: string;
  customParticleIds?: string[];
  customParticleMode?: CustomParticleUsageMode;
  useParticleTint?: boolean;
  particleSpeed?: number;
  particleSpeedMax?: number;
  particleSize?: number;
  particleSizeMax?: number;
  particleEndSizeScale?: number;
  particleLifetime?: number;
  particleLifetimeMax?: number;
  particleGravity?: number;
  particleDrag?: number;
  particleOpacityStart?: number;
  particleOpacityEnd?: number;
  particleSpinSpeed?: number;
  particleSpread?: number;
  particleAngle?: number;
  particleDirectionMode?: ParticleDirectionMode;
  particleDirectionTargetMode?: 'subject' | 'target' | 'entity' | 'type' | 'tag' | 'last_spawned' | 'mouse';
  particleDirectionTargetEntityId?: EntityId;
  particleDirectionTargetEntityType?: EntityType;
  particleDirectionTargetTag?: string;
  particleEmitDuration?: number;
  particleEmitRate?: number;
  particleBurstCount?: number;
  particleBurstInterval?: number;
  particleEmissionShape?: ParticleEmissionShape;
  particleEmissionRadius?: number;
  particleEmissionWidth?: number;
  particleEmissionHeight?: number;

  // Parenting config
  parentChildMode?: ActionTargetMode;
  parentChildId?: string;
  parentChildType?: EntityType;
  parentChildTag?: string;
  parentTargetMode?: 'subject' | 'target' | 'entity' | 'type' | 'tag' | 'last_spawned';
  parentEntityId?: string;
  parentEntityType?: EntityType;
  parentEntityTag?: string;
  parentOffset?: ParentOffset;
  attachKeepCurrentOffset?: boolean;
  attachDisableCollisions?: boolean;
  detachImpulseSpeed?: number;
  detachImpulseAngle?: number;

  // Move Entity config
  moveDistance?: number;
  moveDirectionMode?: 'cardinal' | 'angle' | 'facing' | 'toward_target' | 'away_target';
  moveCardinal?: 'right' | 'left' | 'up' | 'down';
  moveAngle?: number;
  moveApplyMode?: 'instant' | 'impulse';
  moveTargetMode?: 'subject' | 'target' | 'entity' | 'type' | 'tag' | 'last_spawned' | 'mouse';
  moveTargetEntityId?: string;
  moveTargetEntityType?: EntityType;
  moveTargetTag?: string;

  // Apply Impulse config
  impulseStrength?: number;
  impulseDirectionMode?: 'cardinal' | 'angle' | 'facing' | 'toward_target' | 'away_target';
  impulseCardinal?: 'right' | 'left' | 'up' | 'down';
  impulseAngle?: number;
  impulseApplyMode?: 'add' | 'set';
  impulseTargetMode?: 'subject' | 'target' | 'entity' | 'type' | 'tag' | 'last_spawned' | 'mouse';
  impulseTargetEntityId?: string;
  impulseTargetEntityType?: EntityType;
  impulseTargetTag?: string;
  impulseAngular?: number;

  // Set Entity Enabled config
  enabledActionMode?: 'enable' | 'disable' | 'toggle';
  enabledScope?: SetEntityEnabledScope;

  // Configuration Minuteurs, Clavier, Proximité, Bords, Score
  timerInterval?: number;
  timerType?: 'once' | 'repeat';
  keyName?: string;
  keyCode?: string;
  proximityDistance?: number;
  boundaryEdge?: 'any' | 'top' | 'bottom' | 'left' | 'right';
  boundarySpace?: 'world' | 'viewport';
  collisionSide?: CollisionSideFilter;
  collisionSideTarget?: 'subject' | 'target';
  collisionRequireDownward?: boolean;
  variableName?: string;
  variableOperator?: '>=' | '==' | '<=' | '>' | '<' | '!=';
  variableValue?: number;
  variableTriggerMode?: 'threshold' | 'on_change';
  autoRevert?: boolean;
  collisionExitMargin?: number;
  collisionTriggerOnce?: boolean;
  triggerMaxCount?: number;
  triggerCooldownSec?: number;
  triggerStartDelaySec?: number;
  triggerRequireReset?: boolean;
  targetSceneId?: string;
  sceneTransition?: SceneTransitionType;
  sceneTransitionDuration?: number;
  // Camera action config
  cameraCommand?: 'shake' | 'zoom' | 'follow' | 'move_to' | 'reset';
  cameraShakeIntensity?: number;
  cameraShakeDuration?: number;
  cameraZoom?: number;
  cameraDuration?: number;
  cameraFollowMode?: CameraFollowMode;
  cameraTargetMode?: 'subject' | 'target' | 'entity' | 'type' | 'tag' | 'last_spawned';
  cameraTargetId?: string;
  cameraTargetType?: EntityType;
  cameraTargetTag?: string;
  cameraPosition?: { x: number; y: number };
  cameraMoveTargetKind?: 'position' | 'entity';
  // Snap / Unsnap config
  snapTargetMode?: 'subject' | 'target' | 'entity' | 'type' | 'tag' | 'last_spawned' | 'any';
  snapTargetEntityId?: EntityId;
  snapTargetEntityType?: EntityType;
  snapTargetTag?: string;
  snapAlignment?: SnapAlignmentMode;
  snapSourceAnchor?: SnapAnchorPreset;
  snapTargetAnchor?: SnapAnchorPreset;
  snapSourceAnchorBounds?: AnchorBoundsSource;
  snapTargetAnchorBounds?: AnchorBoundsSource;
  snapCustomSourceAnchor?: Position;
  snapCustomTargetAnchor?: Position;
  snapOffsetX?: number;
  snapOffsetY?: number;
  snapMatchRotation?: boolean;
  snapRotationOffset?: number;
  snapAttachBehavior?: SnapAttachBehavior;
  snapJointConfig?: Partial<ParentOffset>;
  unsnapImpulseSpeed?: number;
  unsnapImpulseAngle?: number;
  unsnapCooldownSec?: number;
  // Control Animation config
  animControlMode?: 'set_frame' | 'step_frame' | 'set_progress' | 'reset' | 'play' | 'pause' | 'set_speed';
  animFrameNumber?: number;
  animStepDelta?: number;
  animProgressPercent?: number;
  animLoopOnStep?: boolean;
  animSpeedMultiplier?: number;
}

export interface EntityOption {
  type: EntityType;
  label: string;
}

export type ParticleDrawingTarget = {
  context: 'wizard' | 'modal';
  editingPreset?: CustomParticlePreset;
} | null;
