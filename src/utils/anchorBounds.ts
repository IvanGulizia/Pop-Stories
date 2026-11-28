import {
  AnchorBoundsSource,
  Entity,
  EntityState,
  Position,
  SnapAnchorPreset,
} from '../types';
import { getEntityColliderBounds, resolveColliderState } from './collider';
import {
  getPivotWorldPosition,
  resolveEffectivePivot,
  rotateVector,
} from './physics/pivotHelpers';

export interface NormalizedBoundsBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  centerX: number;
  centerY: number;
}

export const ANCHOR_PRESET_LABELS: Record<SnapAnchorPreset, string> = {
  center: 'Centre',
  top: 'Haut',
  bottom: 'Bas',
  left: 'Gauche',
  right: 'Droite',
  top_left: 'Haut-Gauche',
  top_right: 'Haut-Droite',
  bottom_left: 'Bas-Gauche',
  bottom_right: 'Bas-Droite',
  pivot: 'Point de Pivot',
  custom_canvas: 'Repère personnalisé',
};

/**
 * Calcule la boîte englobante normalisée (0..1) d'une entité, soit sur son dessin
 * complet ('visual'), soit sur les limites exactes de son collider ('collider').
 */
export function getEntityNormalizedBoundsBox(
  entity: Pick<Entity, 'states' | 'currentStateId' | 'flipX'> & Partial<Entity>,
  boundsSource: AnchorBoundsSource = 'visual',
  overrideFlipX?: boolean,
  currentState?: EntityState
): NormalizedBoundsBox {
  const flipX = overrideFlipX !== undefined ? overrideFlipX : Boolean(entity.flipX);
  const activeState = currentState ?? entity.states?.[entity.currentStateId];

  if (boundsSource === 'collider' && entity.states && entity.size) {
    const fullEnt = entity as Entity;
    const effState = resolveColliderState(fullEnt, activeState);
    const s = effState?.scale ?? 1;
    const geom = getEntityColliderBounds(fullEnt, activeState, flipX);
    const minX = 0.5 + (geom.x / 200 - 0.5) * s;
    const maxX = 0.5 + ((geom.x + geom.width) / 200 - 0.5) * s;
    const minY = 0.5 + (geom.y / 200 - 0.5) * s;
    const maxY = 0.5 + ((geom.y + geom.height) / 200 - 0.5) * s;
    const centerX = 0.5 + (geom.centerX / 200 - 0.5) * s;
    const centerY = 0.5 + (geom.centerY / 200 - 0.5) * s;
    return { minX, maxX, minY, maxY, centerX, centerY };
  }

  return {
    minX: 0,
    maxX: 1,
    minY: 0,
    maxY: 1,
    centerX: 0.5,
    centerY: 0.5,
  };
}

/**
 * Retourne les coordonnées normalisées (0..1 dans l'entité) d'un point d'ancre
 * en tenant compte des limites du dessin ou du collider.
 */
export function getEntityReferenceAnchorNormalized(
  entity: Pick<
    Entity,
    | 'position'
    | 'size'
    | 'states'
    | 'currentStateId'
    | 'pivot'
    | 'runtimePivot'
    | 'flipX'
    | 'parentId'
    | 'parentOffset'
  > &
    Partial<Entity>,
  anchor: SnapAnchorPreset = 'center',
  boundsSource: AnchorBoundsSource = 'visual',
  customNorm?: Position,
  overrideFlipX?: boolean
): Position {
  const flipX = overrideFlipX !== undefined ? overrideFlipX : Boolean(entity.flipX);
  const st = entity.states?.[entity.currentStateId];

  if (anchor === 'pivot') {
    return resolveEffectivePivot(entity, st, undefined, flipX);
  }
  if (anchor === 'custom_canvas') {
    const raw = customNorm || { x: 0.5, y: 0.5 };
    return {
      x: flipX ? 1 - raw.x : raw.x,
      y: raw.y,
    };
  }

  const box = getEntityNormalizedBoundsBox(entity, boundsSource, flipX, st);
  switch (anchor) {
    case 'top':
      return { x: box.centerX, y: box.minY };
    case 'bottom':
      return { x: box.centerX, y: box.maxY };
    case 'left':
      return { x: box.minX, y: box.centerY };
    case 'right':
      return { x: box.maxX, y: box.centerY };
    case 'top_left':
      return { x: box.minX, y: box.minY };
    case 'top_right':
      return { x: box.maxX, y: box.minY };
    case 'bottom_left':
      return { x: box.minX, y: box.maxY };
    case 'bottom_right':
      return { x: box.maxX, y: box.maxY };
    case 'center':
    default:
      return { x: box.centerX, y: box.centerY };
  }
}

/**
 * Calcule la position exacte en coordonnées monde (px) d'une ancre sur une entité
 * (boîte dessin OU limites du collider) en tenant compte du pivot, du flipX et de la rotation.
 */
export function getEntityReferenceAnchorWorldPoint(params: {
  entity: Pick<
    Entity,
    | 'position'
    | 'size'
    | 'states'
    | 'currentStateId'
    | 'pivot'
    | 'runtimePivot'
    | 'flipX'
    | 'parentId'
    | 'parentOffset'
  > &
    Partial<Entity>;
  anchor?: SnapAnchorPreset;
  boundsSource?: AnchorBoundsSource;
  customNorm?: Position;
  rotationOverrideDeg?: number;
  overridePosition?: Position;
  overrideFlipX?: boolean;
}): Position {
  const {
    entity,
    anchor = 'center',
    boundsSource = 'visual',
    customNorm,
    rotationOverrideDeg,
    overridePosition,
    overrideFlipX,
  } = params;

  const pos = overridePosition ?? entity.position;
  const st = entity.states?.[entity.currentStateId];
  const flipX = overrideFlipX !== undefined ? overrideFlipX : Boolean(entity.flipX);
  const effPivot = resolveEffectivePivot(entity, st, undefined, flipX);
  const pivotWorld = getPivotWorldPosition(pos, entity.size, effPivot);
  const norm = getEntityReferenceAnchorNormalized(
    entity,
    anchor,
    boundsSource,
    customNorm,
    flipX
  );
  const dx = (norm.x - effPivot.x) * entity.size.width;
  const dy = (norm.y - effPivot.y) * entity.size.height;
  const rotDeg = rotationOverrideDeg ?? st?.rotation ?? 0;

  if (Math.abs(rotDeg) < 0.0001) {
    return {
      x: pivotWorld.x + dx,
      y: pivotWorld.y + dy,
    };
  }

  const rotated = rotateVector(dx, dy, (rotDeg * Math.PI) / 180);
  return {
    x: pivotWorld.x + rotated.x,
    y: pivotWorld.y + rotated.y,
  };
}
