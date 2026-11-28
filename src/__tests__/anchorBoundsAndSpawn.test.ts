import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Entity } from '../types';
import {
  getEntityNormalizedBoundsBox,
  getEntityReferenceAnchorWorldPoint,
} from '../utils/anchorBounds';
import { computeRelativeParticleOrigin } from '../utils/particleSystem';
import { clearPlayRuntimeState, executeAction } from '../store/ruleExecutionEngine';
import { useSceneStore } from '../store/useSceneStore';

function makeColliderEntity(overrides: Partial<Entity> = {}): Entity {
  const baseStateId = overrides.currentStateId || 'state-1';
  return {
    id: overrides.id || 'hero',
    name: 'Hero',
    type: 'custom',
    position: { x: 100, y: 100 },
    size: { width: 100, height: 100 },
    currentStateId: baseStateId,
    isDraggable: false,
    states: {
      [baseStateId]: {
        id: baseStateId,
        name: 'Normal',
        color: '#3b82f6',
        scale: 1,
        rotation: 0,
        colliderBounds: {
          mode: 'manual',
          shape: 'box',
          // Espace local 0..200 : carré décalé vers le bas-droite [60..140, 80..180]
          x: 60,
          y: 80,
          width: 80,
          height: 100,
        },
      },
      ...(overrides.states || {}),
    },
    ...overrides,
  };
}

describe('Repères basés sur la boîte dessin vs limites du collider', () => {
  beforeEach(() => {
    clearPlayRuntimeState();
    useSceneStore.getState().clearProject();
  });

  afterEach(() => {
    clearPlayRuntimeState();
    useSceneStore.getState().clearProject();
  });

  it('calcule les bornes normalisées exactes sur le collider avec scale et flipX', () => {
    const ent = makeColliderEntity();
    const visualBox = getEntityNormalizedBoundsBox(ent, 'visual');
    expect(visualBox).toEqual({
      minX: 0,
      maxX: 1,
      minY: 0,
      maxY: 1,
      centerX: 0.5,
      centerY: 0.5,
    });

    // Collider x:60..140 (0.3..0.7), y:80..180 (0.4..0.9)
    const colliderBox = getEntityNormalizedBoundsBox(ent, 'collider');
    expect(colliderBox.minX).toBeCloseTo(0.3, 5);
    expect(colliderBox.maxX).toBeCloseTo(0.7, 5);
    expect(colliderBox.minY).toBeCloseTo(0.4, 5);
    expect(colliderBox.maxY).toBeCloseTo(0.9, 5);
    expect(colliderBox.centerX).toBeCloseTo(0.5, 5);
    expect(colliderBox.centerY).toBeCloseTo(0.65, 5);

    // Avec flipX : [60..140] reste symétrique à [60..140] ; testons avec un collider asymétrique x=20, width=40 -> 0.1..0.3 devient 0.7..0.9
    const asym = makeColliderEntity({
      flipX: true,
      states: {
        'state-1': {
          id: 'state-1',
          name: 'Normal',
          color: '#3b82f6',
          scale: 1,
          rotation: 0,
          colliderBounds: {
            mode: 'manual',
            shape: 'box',
            x: 20,
            y: 40,
            width: 40,
            height: 60,
          },
        },
      },
    });
    const asymFlippedBox = getEntityNormalizedBoundsBox(asym, 'collider');
    expect(asymFlippedBox.minX).toBeCloseTo(0.7, 5);
    expect(asymFlippedBox.maxX).toBeCloseTo(0.9, 5);
  });

  it('calcule les coordonnées monde des ancres sur les limites du collider et respecte la rotation', () => {
    const ent = makeColliderEntity();
    // position=(100,100), size=100x100 => top du dessin = (150, 100), top du collider = (150, 140)
    const visualTop = getEntityReferenceAnchorWorldPoint({
      entity: ent,
      anchor: 'top',
      boundsSource: 'visual',
    });
    const colliderTop = getEntityReferenceAnchorWorldPoint({
      entity: ent,
      anchor: 'top',
      boundsSource: 'collider',
    });
    expect(visualTop).toEqual({ x: 150, y: 100 });
    expect(colliderTop.x).toBeCloseTo(150, 5);
    expect(colliderTop.y).toBeCloseTo(140, 5);

    // Avec rotation 90° autour du centre (150, 150) : dy = -10 devient dx = +10 -> (160, 150)
    const rotatedColliderTop = getEntityReferenceAnchorWorldPoint({
      entity: ent,
      anchor: 'top',
      boundsSource: 'collider',
      rotationOverrideDeg: 90,
    });
    expect(rotatedColliderTop.x).toBeCloseTo(160, 4);
    expect(rotatedColliderTop.y).toBeCloseTo(150, 4);
  });

  it('calcule computeRelativeParticleOrigin sur les limites du collider pour un coin ou un bord', () => {
    const ent = makeColliderEntity();
    const visualTopLeft = computeRelativeParticleOrigin({
      entity: ent,
      anchor: 'top_left',
      boundsSource: 'visual',
      followRotation: true,
    });
    const colliderTopLeft = computeRelativeParticleOrigin({
      entity: ent,
      anchor: 'top_left',
      boundsSource: 'collider',
      followRotation: true,
    });

    expect(visualTopLeft.x).toBeCloseTo(100, 5);
    expect(visualTopLeft.y).toBeCloseTo(100, 5);
    // minX=0.3 -> 130, minY=0.4 -> 140
    expect(colliderTopLeft.x).toBeCloseTo(130, 5);
    expect(colliderTopLeft.y).toBeCloseTo(140, 5);
  });

  it('fait apparaître spawn_entity sur le repère du collider lorsque spawnReferenceAnchorBounds === collider', () => {
    const emitter = makeColliderEntity();
    let spawnedAt: { x: number; y: number } | null = null;

    executeAction(
      {
        id: 'act-spawn-collider',
        type: 'spawn_entity',
        targetMode: 'subject',
        spawnEntityType: 'spark',
        spawnLocationMode: 'at_subject',
        spawnReferenceAnchor: 'top',
        spawnReferenceAnchorBounds: 'collider',
        spawnSizeMode: 'custom',
        spawnCustomSize: { width: 20, height: 20 },
      },
      {
        subject: emitter,
        allEntities: { [emitter.id]: emitter },
        updateEntityState: () => {},
        updateEntityDetails: () => {},
        deleteEntity: () => {},
        spawnEntity: ({ position }) => {
          spawnedAt = position;
          return 'spawned-1';
        },
      }
    );

    // Top du collider = (150, 140), spawn size 20x20 => position haut-gauche = (140, 130)
    expect(spawnedAt).toEqual({ x: 140, y: 130 });
  });
});
