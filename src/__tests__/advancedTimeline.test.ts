import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DrawingLayer,
  Entity,
  StateAdvancedTimeline,
  VectorPath,
} from '../types';
import {
  applyAdvancedTimelineRuleControl,
  buildLayerSvgTransform,
  cloneLayerKeyframeForPaste,
  collectDistinctKeyframeTimes,
  createDefaultAdvancedTimeline,
  createDefaultLayerKeyframe,
  createInitialAdvancedTimelineRuntime,
  deleteLayerKeyframe,
  evaluateAdvancedTimelineAtTime,
  evaluateLayerTrackAtTime,
  interpolateCssColor,
  inverseTransformPointByPose,
  inverseTransformVectorPathByPose,
  moveLayerKeyframe,
  reanchorPoseForLayerPivotChange,
  resolveDefaultLayerPivot,
  resolveTimelineActiveRange,
  stepAdvancedTimelinePlayback,
  transformPointByPose,
  transformVectorPathByPose,
  upsertLayerKeyframe,
} from '../utils/physics/advancedTimelineSolver';
import {
  computeResizedBoundsFromHandle,
  scalePathInBounds,
} from '../utils/vectorDrawing';
import {
  controlEntityAnimationRuntime,
  resetMatterPhysicsRuntime,
  stepMatterPhysics,
} from '../utils/matterPhysicsEngine';
import { executeRuleActions } from '../store/ruleExecutionEngine';
import { clearTriggerGateState, resetPlaySessionClock } from '../store/triggerGate';
import { useSceneStore } from '../store/useSceneStore';

function makeLayers(): DrawingLayer[] {
  return [
    { id: 'layer-head', name: 'Tête', visible: true, locked: false, opacity: 1 },
    { id: 'layer-body', name: 'Corps', visible: true, locked: false, opacity: 1 },
  ];
}

function makePaths(): VectorPath[] {
  return [
    {
      id: 'p-body',
      d: 'M 60 80 L 140 80 L 140 160 L 60 160 Z',
      rect: { x: 60, y: 80, width: 80, height: 80 },
      stroke: '#000000',
      strokeWidth: 4,
      fill: '#ff0000',
      layerId: 'layer-body',
    },
    {
      id: 'p-head',
      d: 'M 80 20',
      circle: { cx: 100, cy: 50, r: 20 },
      stroke: '#000000',
      strokeWidth: 4,
      fill: '#00ff00',
      layerId: 'layer-head',
    },
  ];
}

function makeAdvancedTimeline(): StateAdvancedTimeline {
  const k0 = createDefaultLayerKeyframe(0, {
    id: 'kf-0',
    easing: 'linear',
    x: 0,
    y: 0,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    pivot: { x: 0.5, y: 0.25 },
    opacity: 1,
    overrideStrokeColor: true,
    strokeColor: '#ff0000',
    overrideFillColor: true,
    fillColor: '#ff0000',
    strokeWidthScale: 1,
  });
  const k1 = createDefaultLayerKeyframe(2, {
    id: 'kf-1',
    easing: 'linear',
    x: 40,
    y: -20,
    rotation: 90,
    scaleX: 2,
    scaleY: 0.5,
    pivot: { x: 0.5, y: 0.25 },
    opacity: 0.2,
    overrideStrokeColor: true,
    strokeColor: '#0000ff',
    overrideFillColor: true,
    fillColor: '#0000ff',
    strokeWidthScale: 3,
  });
  return {
    durationSec: 2,
    loopMode: 'loop',
    autoPlay: true,
    playbackSpeed: 1,
    tracks: [
      { layerId: 'layer-head', keyframes: [k0, k1] },
      { layerId: 'layer-body', keyframes: [] },
    ],
  };
}

function makeAdvancedEntity(id: string, overrides: Partial<Entity> = {}): Entity {
  const layers = makeLayers();
  const paths = makePaths();
  const tl = makeAdvancedTimeline();
  const stateId = overrides.currentStateId || 'state-default';
  return {
    id,
    name: `Entity ${id}`,
    type: overrides.type || 'custom',
    position: { x: 100, y: 100 },
    size: { width: 80, height: 80 },
    currentStateId: stateId,
    isDraggable: false,
    drawingLayers: layers,
    vectorPaths: paths,
    states: {
      [stateId]: {
        id: stateId,
        name: 'Animé',
        color: '#6366f1',
        scale: 1,
        rotation: 0,
        vectorPaths: paths,
        drawingLayers: layers,
        animationMode: 'advanced',
        advancedTimeline: tl,
        frames: [{ id: 'f-1', vectorPaths: paths, drawingLayers: layers }],
      },
      ...(overrides.states || {}),
    },
    ...overrides,
  };
}

describe('Timeline Avancée (Animation Intra-État par Calques)', () => {
  beforeEach(() => {
    resetMatterPhysicsRuntime();
    clearTriggerGateState();
    resetPlaySessionClock();
    useSceneStore.setState({
      entities: {},
      entityOrder: [],
      rules: [],
      gameVariables: {},
      appMode: 'edit',
    });
  });

  afterEach(() => {
    resetMatterPhysicsRuntime();
    clearTriggerGateState();
    resetPlaySessionClock();
    useSceneStore.setState({
      entities: {},
      entityOrder: [],
      rules: [],
      gameVariables: {},
      appMode: 'edit',
    });
  });

  describe('Solveur pur (advancedTimelineSolver)', () => {
    it('interpole géométrie, opacité, couleurs RGBA/Hex et épaisseur selon easing (linear / ease_in_out / hold)', () => {
      const tl = makeAdvancedTimeline();
      const layers = makeLayers();
      const paths = makePaths();

      // À t = 1s (50%) en linéaire
      const posesMid = evaluateAdvancedTimelineAtTime({
        timeline: tl,
        layers,
        paths,
        timeSec: 1,
      });
      const headMid = posesMid['layer-head'];
      expect(headMid.x).toBeCloseTo(20);
      expect(headMid.y).toBeCloseTo(-10);
      expect(headMid.rotation).toBeCloseTo(45);
      expect(headMid.scaleX).toBeCloseTo(1.5);
      expect(headMid.scaleY).toBeCloseTo(0.75);
      expect(headMid.opacity).toBeCloseTo(0.6);
      expect(headMid.strokeWidthScale).toBeCloseTo(2);
      expect(headMid.overrideStrokeColor).toBe(true);
      expect(headMid.strokeColor?.toLowerCase()).toBe('#800080');
      expect(headMid.fillColor?.toLowerCase()).toBe('#800080');

      // Le calque sans keyframe reste à sa pose neutre avec pivot centré sur sa géométrie
      const bodyMid = posesMid['layer-body'];
      expect(bodyMid.hasKeyframes).toBe(false);
      expect(bodyMid.x).toBe(0);
      expect(bodyMid.rotation).toBe(0);
      // corps rect x=60..140 (center 100 -> 0.5), y=80..160 (center 120 -> 0.6)
      expect(bodyMid.pivot.x).toBeCloseTo(0.5);
      expect(bodyMid.pivot.y).toBeCloseTo(0.6);

      // Easing hold : garde kf0 jusqu'à t < duration
      const holdTrack = {
        layerId: 'layer-head',
        keyframes: [
          createDefaultLayerKeyframe(0, { x: 10, easing: 'hold' }),
          createDefaultLayerKeyframe(2, { x: 90, easing: 'linear' }),
        ],
      };
      expect(evaluateLayerTrackAtTime({ track: holdTrack, timeSec: 1.5 }).x).toBe(10);
      expect(evaluateLayerTrackAtTime({ track: holdTrack, timeSec: 2 }).x).toBe(90);

      // Easing ease_in_out : à 25% du span, plus lent qu'en linéaire (< 25%)
      const easeTrack = {
        layerId: 'layer-head',
        keyframes: [
          createDefaultLayerKeyframe(0, { x: 0, easing: 'ease_in_out' }),
          createDefaultLayerKeyframe(2, { x: 100, easing: 'linear' }),
        ],
      };
      const easeQuarter = evaluateLayerTrackAtTime({ track: easeTrack, timeSec: 0.5 });
      expect(easeQuarter.x).toBeLessThan(25);
      expect(interpolateCssColor('#ff0000', '#0000ff', 0)).toBe('#ff0000');
      expect(interpolateCssColor('#ff0000', '#0000ff', 1)).toBe('#0000ff');
    });

    it('génère la transformation SVG autour du pivot local du calque', () => {
      const svg = buildLayerSvgTransform({
        x: 10,
        y: -5,
        rotation: 45,
        scaleX: 1.5,
        scaleY: 1,
        pivot: { x: 0.5, y: 0.25 },
      });
      // viewBox 200x200 => px=100, py=50
      expect(svg).toBe('translate(110, 45) rotate(45) scale(1.5, 1) translate(-100, -50)');
      expect(
        buildLayerSvgTransform({
          x: 0,
          y: 0,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          pivot: { x: 0.5, y: 0.5 },
        })
      ).toBeUndefined();
    });

    it('gère insertion (auto-ancrage t=0 façon Unity, snap sur tolérance), déplacement et suppression de keyframes', () => {
      let tl = createDefaultAdvancedTimeline(makeLayers());

      // Insertion à 0.5s sur une piste vide crée automatiquement t=0 avec la pose d'origine non modifiée
      const ins1 = upsertLayerKeyframe({
        timeline: tl,
        layerId: 'layer-head',
        timeSec: 0.5,
        patch: { x: 15 },
        originBasePose: {
          x: 0,
          y: 0,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          pivot: { x: 0.5, y: 0.25 },
          overrideStrokeColor: undefined,
          overrideFillColor: undefined,
          strokeWidthScale: 1,
          hasKeyframes: false,
        },
      });
      tl = ins1.nextTimeline;
      expect(tl.tracks[0].keyframes).toHaveLength(2);
      expect(tl.tracks[0].keyframes[0].timeSec).toBe(0);
      expect(tl.tracks[0].keyframes[0].x).toBe(0);
      expect(tl.tracks[0].keyframes[1].timeSec).toBe(0.5);
      expect(tl.tracks[0].keyframes[1].x).toBe(15);

      // Mise à jour à 0.51s (< 0.025s tolérance) => snap sur la même keyframe sans doublon
      const insSnap = upsertLayerKeyframe({
        timeline: tl,
        layerId: 'layer-head',
        timeSec: 0.51,
        patch: { rotation: 30 },
      });
      tl = insSnap.nextTimeline;
      expect(tl.tracks[0].keyframes).toHaveLength(2);
      expect(tl.tracks[0].keyframes[1].x).toBe(15);
      expect(tl.tracks[0].keyframes[1].rotation).toBe(30);

      // Troisième keyframe à 1.5s puis déplacement avant 0.5s => re-tri automatique
      const ins2 = upsertLayerKeyframe({
        timeline: tl,
        layerId: 'layer-head',
        timeSec: 1.5,
        patch: { x: 50 },
      });
      tl = moveLayerKeyframe({
        timeline: ins2.nextTimeline,
        layerId: 'layer-head',
        keyframeId: ins2.keyframeId,
        nextTimeSec: 0.2,
      });
      expect(collectDistinctKeyframeTimes(tl)).toEqual([0, 0.2, 0.5]);

      tl = deleteLayerKeyframe({
        timeline: tl,
        layerId: 'layer-head',
        keyframeId: ins2.keyframeId,
      });
      expect(collectDistinctKeyframeTimes(tl)).toEqual([0, 0.5]);
      expect(resolveDefaultLayerPivot(makePaths(), 'layer-head', makeLayers())).toEqual({
        x: 0.5,
        y: 0.25,
      });

      // Mode opt-out explicite (seedStartKeyframe: false) reste possible pour tests unitaires ciblés
      const noSeed = upsertLayerKeyframe({
        timeline: createDefaultAdvancedTimeline(makeLayers()),
        layerId: 'layer-head',
        timeSec: 0.5,
        patch: { x: 25 },
        seedStartKeyframe: false,
      });
      expect(collectDistinctKeyframeTimes(noSeed.nextTimeline)).toEqual([0.5]);
    });

    it('exécute la lecture loop, ping_pong, once, reset sur changement état et scrubbing piloté', () => {
      const baseTl = makeAdvancedTimeline();

      // Loop : 1.5s + 1.0s = 0.5s (duration 2s)
      let rt = createInitialAdvancedTimelineRuntime('s1', baseTl);
      rt.timeSec = 1.5;
      rt = stepAdvancedTimelinePlayback({
        runtime: rt,
        timeline: { ...baseTl, loopMode: 'loop' },
        currentStateId: 's1',
        dt: 0.1,
      });
      // Avec clamp dt<=0.1 => 1.6s, bouclons en plusieurs pas
      for (let i = 0; i < 6; i++) {
        rt = stepAdvancedTimelinePlayback({
          runtime: rt,
          timeline: { ...baseTl, loopMode: 'loop' },
          currentStateId: 's1',
          dt: 0.1,
        });
      }
      expect(rt.timeSec).toBeCloseTo(0.2);

      // Ping-pong : rebond à 2.0s en sens inverse
      let pp = createInitialAdvancedTimelineRuntime('s1', { ...baseTl, loopMode: 'ping_pong' });
      pp.timeSec = 1.95;
      pp = stepAdvancedTimelinePlayback({
        runtime: pp,
        timeline: { ...baseTl, loopMode: 'ping_pong' },
        currentStateId: 's1',
        dt: 0.1,
      });
      expect(pp.pingPongDir).toBe(-1);
      expect(pp.timeSec).toBeCloseTo(1.95);

      // Once : s'arrête proprement à duration
      let onceRt = createInitialAdvancedTimelineRuntime('s1', { ...baseTl, loopMode: 'once' });
      onceRt.timeSec = 1.95;
      onceRt = stepAdvancedTimelinePlayback({
        runtime: onceRt,
        timeline: { ...baseTl, loopMode: 'once' },
        currentStateId: 's1',
        dt: 0.1,
      });
      expect(onceRt.timeSec).toBeCloseTo(2);
      expect(onceRt.isPlaying).toBe(false);
      expect(onceRt.completedOnce).toBe(true);

      // Scrubbing piloté (0..1) prend la main sans casser le state
      const scrubbed = stepAdvancedTimelinePlayback({
        runtime: onceRt,
        timeline: baseTl,
        currentStateId: 's1',
        dt: 0.016,
        drivenProgress01: 0.35,
      });
      expect(scrubbed.drivenOverrideActive).toBe(true);
      expect(scrubbed.timeSec).toBeCloseTo(0.7);

      // Changement d'état => réinitialisation complète à t = 0
      const switched = stepAdvancedTimelinePlayback({
        runtime: scrubbed,
        timeline: baseTl,
        currentStateId: 's2',
        dt: 0.05,
      });
      expect(switched.lastStateId).toBe('s2');
      expect(switched.timeSec).toBeCloseTo(0.05);

      // Contrôle manuel pause / play / set_speed
      const paused = applyAdvancedTimelineRuleControl({
        runtime: switched,
        timeline: baseTl,
        currentStateId: 's2',
        mode: 'pause',
      });
      expect(paused.isPlaying).toBe(false);
      const sped = applyAdvancedTimelineRuleControl({
        runtime: paused,
        timeline: baseTl,
        currentStateId: 's2',
        mode: 'set_speed',
        speedMultiplier: 2,
      });
      const played = applyAdvancedTimelineRuleControl({
        runtime: sped,
        timeline: baseTl,
        currentStateId: 's2',
        mode: 'play',
      });
      expect(played.isPlaying).toBe(true);
      expect(played.speedMultiplier).toBe(2);
    });

    it('respecte la plage active Début/Fin et le retour doux Boucle fermée vers la 1ère clé', () => {
      const rangeTl: StateAdvancedTimeline = {
        durationSec: 4,
        startTimeSec: 1,
        endTimeSec: 3,
        closeLoopToStart: true,
        loopMode: 'loop',
        autoPlay: true,
        playbackSpeed: 1,
        tracks: [
          {
            layerId: 'layer-head',
            keyframes: [
              createDefaultLayerKeyframe(1, { x: 0, easing: 'linear' }),
              createDefaultLayerKeyframe(2, { x: 100, easing: 'linear' }),
            ],
          },
        ],
      };

      const range = resolveTimelineActiveRange(rangeTl);
      expect(range).toEqual({ duration: 4, startSec: 1, endSec: 3, span: 2 });

      // Boucle fermée : de t=2s (x=100) vers t=3s=activeEndSec (x=0), donc à t=2.5s => x=50
      const posesHalfReturn = evaluateAdvancedTimelineAtTime({
        timeline: rangeTl,
        layers: makeLayers(),
        paths: makePaths(),
        timeSec: 2.5,
      });
      expect(posesHalfReturn['layer-head'].x).toBeCloseTo(50);

      // Lecture loop wrappe strictement entre [1s .. 3s]
      let rt = createInitialAdvancedTimelineRuntime('s1', rangeTl);
      expect(rt.timeSec).toBe(1);
      rt.timeSec = 2.95;
      rt = stepAdvancedTimelinePlayback({
        runtime: rt,
        timeline: rangeTl,
        currentStateId: 's1',
        dt: 0.1,
      });
      expect(rt.timeSec).toBeCloseTo(1.05);

      // Scrubbing piloté 0..1 mappe sur [1s .. 3s] => 0.5 -> 2.0s
      const scrubbed = stepAdvancedTimelinePlayback({
        runtime: rt,
        timeline: rangeTl,
        currentStateId: 's1',
        dt: 0.016,
        drivenProgress01: 0.5,
      });
      expect(scrubbed.timeSec).toBeCloseTo(2);

      // cloneLayerKeyframeForPaste crée une nouvelle clé autonome à l'instant cible
      const cloned = cloneLayerKeyframeForPaste(rangeTl.tracks[0].keyframes[1], 2.75);
      expect(cloned.id).not.toBe(rangeTl.tracks[0].keyframes[1].id);
      expect(cloned.timeSec).toBe(2.75);
      expect(cloned.x).toBe(100);
    });

    it('réancre (x, y) lors du déplacement du pivot pour zéro saut visuel même avec rotation et échelle', () => {
      const initialPose = {
        x: 15,
        y: -8,
        rotation: 37,
        scaleX: 1.6,
        scaleY: 0.75,
        pivot: { x: 0.5, y: 0.5 },
      };
      const testLocalPt = { x: 123, y: 67 };
      const worldBefore = transformPointByPose(testLocalPt, initialPose);

      const newPivot = { x: 0.2, y: 0.85 };
      const reanchored = reanchorPoseForLayerPivotChange(initialPose, newPivot);
      const nextPose = {
        ...initialPose,
        ...reanchored,
      };
      const worldAfter = transformPointByPose(testLocalPt, nextPose);

      expect(worldAfter.x).toBeCloseTo(worldBefore.x, 1);
      expect(worldAfter.y).toBeCloseTo(worldBefore.y, 1);

      const roundTrip = inverseTransformPointByPose(worldAfter, nextPose);
      expect(roundTrip.x).toBeCloseTo(testLocalPt.x, 1);
      expect(roundTrip.y).toBeCloseTo(testLocalPt.y, 1);
    });

    it('transforme les tracés vectoriels sans déformer strokeWidth et permet un aller-retour fidèle', () => {
      const pose = {
        x: 12,
        y: -6,
        rotation: 25,
        scaleX: 2.2,
        scaleY: 0.6,
        pivot: { x: 0.4, y: 0.6 },
      };
      const paths = makePaths();
      const polyline: VectorPath = {
        id: 'p-poly',
        type: 'polyline',
        d: 'M 40 40 L 90 120',
        points: [
          { x: 40, y: 40 },
          { x: 90, y: 120 },
        ],
        stroke: '#000000',
        strokeWidth: 4,
        fill: 'none',
        layerId: 'layer-body',
      };
      const all = [...paths, polyline];
      const transformed = all.map((p) => transformVectorPathByPose(p, pose));

      // L'épaisseur brute du trait reste strictement inchangée (zéro écrasement anisotrope)
      expect(transformed[0].strokeWidth).toBe(4);
      expect(transformed[1].strokeWidth).toBe(4);
      expect(transformed[2].strokeWidth).toBe(4);

      // Aller-retour inverse sur d (rect) et points (circle / polyline)
      const restoredRect = inverseTransformVectorPathByPose(transformed[0], pose);
      const rectNums = restoredRect.d.match(/-?\d*\.?\d+/g)?.map(Number) || [];
      expect(rectNums[0]).toBeCloseTo(60, 0);
      expect(rectNums[1]).toBeCloseTo(80, 0);

      const restoredPoly = inverseTransformVectorPathByPose(transformed[2], pose);
      expect(restoredPoly.points?.[0].x).toBeCloseTo(40, 0);
      expect(restoredPoly.points?.[0].y).toBeCloseTo(40, 0);
      expect(restoredPoly.points?.[1].x).toBeCloseTo(90, 0);
      expect(restoredPoly.points?.[1].y).toBeCloseTo(120, 0);
    });

    it('redimensionne sur 8 poignées avec ancre opposée, Shift proportionnel et Alt centré sans modifier strokeWidth', () => {
      const initialBounds = {
        x: 50,
        y: 60,
        width: 80,
        height: 40,
      };

      // Bord droit 'e' : bord gauche (x=50) ancré, point tiré à x=150 (+20px)
      const east = computeResizedBoundsFromHandle({
        handle: 'e',
        initialBounds,
        point: { x: 150, y: 90 },
        shiftKey: false,
        altKey: false,
      });
      expect(east).toEqual({ x: 50, y: 60, width: 100, height: 40 });

      // Corner 'se' + Shift proportionnel (ratio 2:1)
      const seProp = computeResizedBoundsFromHandle({
        handle: 'se',
        initialBounds,
        point: { x: 170, y: 105 },
        shiftKey: true,
        altKey: false,
      });
      expect(seProp.x).toBe(50);
      expect(seProp.y).toBe(60);
      expect(seProp.width / seProp.height).toBeCloseTo(2, 2);

      // Bord 'n' + Alt centré (centre initial y = 80 conservé, bord haut tiré à y=50 => demi-hauteur=30 => H=60)
      const northCenter = computeResizedBoundsFromHandle({
        handle: 'n',
        initialBounds,
        point: { x: 90, y: 50 },
        shiftKey: false,
        altKey: true,
      });
      expect(northCenter.y + northCenter.height / 2).toBeCloseTo(80, 2);
      expect(northCenter.height).toBe(60);

      // Mise à l'échelle d'un tracé préserve strokeWidth
      const rectPath = makePaths()[0];
      const scaled = scalePathInBounds(rectPath, { x: 60, y: 80, width: 80, height: 80 }, {
        x: 60,
        y: 80,
        width: 160,
        height: 40,
      });
      expect(scaled.strokeWidth).toBe(4);
      expect(scaled.rect).toEqual({ x: 60, y: 80, width: 160, height: 40 });
    });
  });

  describe('Intégration Physique, DrivenAnimation & RuleBook', () => {
    it('fait avancer runtimeAnimTimeSec en mode Play autonome dans stepMatterPhysics', () => {
      const bird = makeAdvancedEntity('bird');

      const t1 = stepMatterPhysics({
        entities: { bird },
        deltaTime: 0.05,
        canvasBounds: { width: 800, height: 600 },
      });
      expect(t1.updatedTransforms.bird?.runtimeAnimTimeSec).toBeCloseTo(0.05, 3);
      expect(t1.updatedTransforms.bird?.runtimeAnimFrameIndex).toBeUndefined();

      const t2 = stepMatterPhysics({
        entities: { bird },
        deltaTime: 0.05,
        canvasBounds: { width: 800, height: 600 },
      });
      expect(t2.updatedTransforms.bird?.runtimeAnimTimeSec).toBeCloseTo(0.1, 3);
    });

    it('permet à driven_animation (variable / proximité) de piloter une Timeline Avancée via runtimeAnimTimeSec', () => {
      const door = makeAdvancedEntity('door', {
        behaviors: [
          {
            id: 'beh-driven',
            type: 'driven_animation',
            enabled: true,
            sourceType: 'variable',
            variableName: 'open_pct',
            variableMin: 0,
            variableMax: 100,
            progressionMode: 'reversible',
            curve: 'linear',
            endBehavior: 'clamp',
            driveFlipbook: true,
          },
        ],
      });

      const tickHalf = stepMatterPhysics({
        entities: { door },
        deltaTime: 0.016,
        canvasBounds: { width: 800, height: 600 },
        gameVariables: { open_pct: 50 },
      });
      // Duration = 2s => 50% => runtimeAnimTimeSec = 1.0s, sans écraser runtimeAnimFrameIndex
      expect(tickHalf.updatedTransforms.door?.runtimeAnimTimeSec).toBeCloseTo(1, 2);
      expect(tickHalf.updatedTransforms.door?.runtimeAnimFrameIndex).toBeUndefined();

      const tickThreeQuarter = stepMatterPhysics({
        entities: { door },
        deltaTime: 0.016,
        canvasBounds: { width: 800, height: 600 },
        gameVariables: { open_pct: 75 },
      });
      expect(tickThreeQuarter.updatedTransforms.door?.runtimeAnimTimeSec).toBeCloseTo(1.5, 2);
    });

    it('exécute control_animation (pause, play, set_speed, set_frame, set_progress, reset) depuis le RuleBook sur Timeline Avancée', () => {
      const hero = makeAdvancedEntity('hero');

      useSceneStore.setState({
        appMode: 'play',
        entities: { hero },
        entityOrder: ['hero'],
      });

      const runControl = (
        animControlMode: 'play' | 'pause' | 'set_speed' | 'set_frame' | 'step_frame' | 'set_progress' | 'reset',
        extra: Record<string, unknown> = {}
      ) => {
        const store = useSceneStore.getState();
        executeRuleActions(
          [
            {
              id: `act-${animControlMode}`,
              type: 'control_animation',
              targetMode: 'instance',
              targetId: 'hero',
              animControlMode,
              ...extra,
            },
          ],
          {
            subject: store.entities.hero,
            allEntities: store.entities,
            updateEntityState: store.updateEntityState,
            updateEntityDetails: store.updateEntityDetails,
            deleteEntity: store.deleteEntity,
            spawnEntity: store.spawnEntity,
          }
        );
      };

      // Mettre à 50% => timeSec = 1.0s et en pause
      runControl('set_progress', { animProgressPercent: 50 });
      expect(useSceneStore.getState().entities.hero.runtimeAnimTimeSec).toBeCloseTo(1, 2);

      // Un tick physique en pause ne doit pas avancer
      stepMatterPhysics({
        entities: useSceneStore.getState().entities,
        deltaTime: 0.05,
        canvasBounds: { width: 800, height: 600 },
      });
      const pausedDirect = controlEntityAnimationRuntime({
        entity: useSceneStore.getState().entities.hero,
        mode: 'pause',
      });
      expect(pausedDirect.timeSec).toBeCloseTo(1, 2);
      expect(pausedDirect.isPlaying).toBe(false);

      // Vitesse x2 + Play => avance de 2 * 0.05 = 0.10s -> 1.10s
      runControl('set_speed', { animSpeedMultiplier: 2 });
      runControl('play');
      const tickFast = stepMatterPhysics({
        entities: useSceneStore.getState().entities,
        deltaTime: 0.05,
        canvasBounds: { width: 800, height: 600 },
      });
      expect(tickFast.updatedTransforms.hero?.runtimeAnimTimeSec).toBeCloseTo(1.1, 2);

      // Saut sur la keyframe #2 (2.0s) puis Reset -> 0s
      runControl('set_frame', { animFrameNumber: 2 });
      expect(useSceneStore.getState().entities.hero.runtimeAnimTimeSec).toBeCloseTo(2, 2);

      runControl('reset');
      expect(useSceneStore.getState().entities.hero.runtimeAnimTimeSec).toBeCloseTo(0, 2);
    });
  });
});
