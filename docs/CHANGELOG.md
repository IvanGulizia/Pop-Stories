## [Phase 10.56 — Mode Statique, `1 tracé` & `0 Hz` sur Wiggle des Traits] - 2026-12-04
### Ajouté & Amélioré
- **Mode Statique sur `stroke_wiggle` (`types/index.ts`, `strokeWiggle.ts`, `CustomShape.tsx`, `VisualAndSurvivalBehaviorControls.tsx`)** :
  - Prise en charge de `frameCount = 1` (`1..6` dans `buildWiggledPathVariants`) et `fps = 0` Hz (`0..24` Hz dans `CustomShape.tsx`), appliquant une déformation crayon déterministe et fixe (sans boucle `setInterval` ni recalcul superflu).
  - Ajout d'un sélecteur **Animé / Statique** dans `StrokeWiggleBehaviorControls`, élargissement des bornes des curseurs et saisies (`0 Hz` / `1 tracé`) et prise en charge dynamique si une variable `fpsVariableName` fait varier la fréquence depuis ou vers `0 Hz`.
  - Test unitaire dédié ajouté dans `src/__tests__/strokeWiggleAndTouch.test.ts`.

## [Phase 10.55 — Correctif Définitif Morphing d'Angles (Détection Arc-Length, DP Élastique & Résolution Adaptative)] - 2026-12-03
### Corrigé & Amélioré
- **Détection géométrique de coins invariante à la densité (`strokeMorphSolver.ts`)** :
  - Suppression du plafond `maxSteps = 10` dans `detectLocalizedFreehandCorners` au profit d'une évaluation curviligne directe (`samplePointAtArcDistance`, `measureTurnAngleAtArc`) et d'une ligne de base mesurée sur la géométrie réelle (`±2.15 R`), combinées à des subdivisions paires `Q` (`2/4/6/8`) pour capturer avec précision les sommets `~38°–135°` sur les tracés denses `Lasso` / `Crayon` / `Pot`.
- **Appariement élastique des coins (`buildCornerAlignedMorphPair`)** :
  - Remplacement de l'appariement strict `cornersA.length === cornersB.length` par une programmation dynamique ordonnée gérant les différences de nombre de coins, les contours à 1 coin et les transitions mixtes (`Cercle ↔ Carré`) sans relâchement des coins correspondants.
- **Échantillonnage adaptatif haute fidélité (`computeAdaptiveMorphSampleCount`, `48 -> 64..192 pts`)** :
  - Élimination du saut visuel juste avant les keyframes (`t → 0+` et `t → 1-`) grâce à une densité adaptative jusqu'à 192 sommets (~2,4 px d'espacement) tout en conservant 60 FPS via une signature d'alignement 48 points et le cache `WeakMap`.
  - Validé sur la suite complète `src/__tests__/strokeMorphing.test.ts` (incluant régression réelle sur `test-morph_283b553a.json`, 229 tests au vert).

## [Phase 10.54 — Préservation d'Angles en Morphing, Auto-Clé de Forme en Timeline Avancée & Raccourci `V`] - 2026-12-02
### Ajouté & Corrigé
- **Préservation continue des angles pendant le morphing de traits (`vectorDrawing.ts`, `strokeMorphSolver.ts`, `strokeMorphing.test.ts`)** :
  - Détection structurelle des sommets d'angle (`L`, rectangles à `cornerRadius = 0`, polygones `fill_bucket`, rebroussements localisés en tracé libre) lors de `flattenVectorPathWithCorners` et passage à `DEFAULT_MORPH_SAMPLE_COUNT = 64`.
  - Épinglage des sommets d'angle et appariement par sous-segments entre coins correspondants (`tryBuildCornerMatchedResampling`) pour ne plus chanfreiner ni couper les sommets, combiné au constructeur hybride `pointsToHybridMorphPath` qui garde les coins nets (`L`) tout en interpolant en douceur les transitions mixtes angle ↔ courbe sans aucun saut à `t = 0` ou `t = 1`.
- **Auto-« Redessiner cette clé » en Timeline Avancée (`advancedTimelineSolver.ts`, `DrawingCanvas.tsx`)** :
  - Ajout de `resolveDrawingMorphContext` : dès qu'un outil de dessin, remplissage ou gomme est utilisé en mode Timeline Avancée (`Auto-Key` actif) à `t > 0` ou sur un calque possédant déjà des clés de forme, la modification s'enregistre directement sur la clé de forme courante sans nécessiter le bouton manuel *Redessiner cette clé* (tout en conservant l'édition directe du dessin de base à `t = 0` sans morphing).
  - Suppression de la disparition prématurée du dessin à la simple sélection d'un outil : le calque reste visible normalement jusqu'au tracé effectif (atténuation à 25 % uniquement pendant le glisser d'un remplacement).
- **Raccourci `V` en mode Dessin (`DrawingCanvas.tsx`, `DrawingToolGrid.tsx`)** :
  - Appuyer sur `V` (hors saisie texte) active immédiatement l'outil `Sélect` et annule toute polyligne en cours.

## [Phase 10.53 — Correctif Définitif SVG iPad / Safari / WebKit (`sanitizeSvgPathForWebKit`)] - 2026-12-02
### Corrigé
- **Assainissement des tracés SVG pour CoreGraphics / WebKit (`vectorDrawing.ts`, `LayeredSvgPaths.tsx`, `EntityMiniPreview.tsx`, `FlipbookPreviewModal.tsx`, `DrawingCanvas.tsx`, `Scene.tsx`, `ParticleEditorModal.tsx`, `ParticleInspectorSummary.tsx`, `CustomShape.tsx`)** :
  - Correction de la cause racine des fentes/coupures blanches horizontales et verticales sur Safari et Chrome pour iPadOS : remplacement des segments quadratiques (`Q`/`T`) colinéaires ou à tangente nulle (fréquents sur les traits horizontaux/verticaux tracés au doigt ou au stylet) par des segments `L` géométriquement équivalents (avec préservation d'extremum sur rebroussements à 180°) et fusion des `L` colinéaires consécutifs, à la fois à la génération (`pointsToSmoothPath`) et au rendu sur tout projet existant via un cache `sanitizeSvgPathForWebKit`.
  - Suppression des attributs problématiques ajoutés précédemment (`vectorEffect="non-scaling-stroke"` qui cassait la proportionnalité de l'épaisseur des traits sur les miniatures et objets redimensionnés, et `transform: translateZ(0)` imbriqué sur `<svg>` qui forçait un re-rastering flou/découpé sous `motion.div`).

## [Phase 10.52 — Correctif Capteurs `trigger_only`, Zones Décalées Hors Collider & Morphing Formes Fermées / Courbe & Longueur] - 2026-12-01
### Ajouté & Corrigé
- **Correctif `driven_animation` sur cibles `trigger_only` (« Capteur ») (`matterPhysicsEngine.ts`, `drivenAnimationSolver.ts`, `DrivenAnimationBehaviorControls.tsx`, `HitboxColliderCard.tsx`)** :
  - Séparation explicite en 3 passes dans `stepMatterPhysics` garantissant que `driven_animation` lit les positions post-step de toutes les cibles quel que soit l'ordre d'itération ; collecte de tous les candidats en contact (priorité aux capteurs `trigger_only` et nouvelles entrées `touchedTargetIds` / `hasNewTargetEntry` même si le sujet repose sur un sol) ; nettoyage de `targetType: 'mouse'` à la bascule vers les modes collision ; alerte dans `HitboxColliderCard` si un capteur utilise une physique dynamique.
- **Zones visuelles hors collider + Décalage 2D (`Scene.tsx`, `SceneGizmoOverlay.tsx`, `DrivenAnimationBehaviorControls.tsx`)** :
  - Déblocage `-400..500%` + décalage perpendiculaire (`traverseSelfCrossOffsetPct` / `traverseTargetCrossOffsetPct`) sur les 4 modes collision (`collision_traverse`, `collision_step`, `collision_hold`, `collision_travel`), poignée centrale 2D de déplacement libre sur la scène, fil de liaison vers le collider d'origine, badge temps réel au glisser et double-clic pour réinitialiser.
- **Morphing Formes Fermées, Pot de Peinture & Option 1 `Courbe & Longueur` (`vectorDrawing.ts`, `strokeMorphSolver.ts`, `advancedTimelineSolver.ts`, `DrawingCanvas.tsx`, `DrawingLayerPoseInspector.tsx`)** :
  - Spline périodique C1 sur contours fermés, protection des tracés ouverts sous l'outil Pot de peinture, pénalité de rôle `isFillOnly` pour apparier proprement `fill_bucket` vs contours, et nouveau sélecteur `Interpolation : Linéaire | Courbe & Longueur` préservant la courbure et la longueur d'arc pendant le morphing.

## [Phase 10.51 — Ancrage Unity `t=0`, Sous-zones `%` Traversée, Retour Pull Sans Rupture & Raccourcis RuleBook] - 2026-11-29
### Ajouté & Amélioré
- **Auto-Key / Keyframe `t = 0` automatique façon Unity (`advancedTimelineSolver.ts`, `FullScreenDrawingModal.tsx`)** :
  - L'ajout d'une première keyframe à `t > 0` sur une piste vide (gizmo, Auto-Key, `+ Keyframe`, collage, morph redraw) crée automatiquement en une action atomique une clé d'origine à `t = 0` préservant les paramètres de base non modifiés du calque (`originBasePose`).
- **Sous-zones `%` sur colliders Sujet & Cible en mode `collision_traverse` (`drivenAnimationSolver.ts`, `matterPhysicsEngine.ts`, `DrivenAnimationBehaviorControls.tsx`, `SceneGizmoOverlay.tsx`, `Scene.tsx`)** :
  - Ajout de `traverseSelfStartPct/EndPct` et `traverseTargetStartPct/EndPct` (`0..100 %`) avec curseurs, saisies numériques, présets rapides, aperçu SVG émeraude/ambre et poignées de bord draggables directement sur la scène en Mode Édition.
- **État explicite « Retour à la normale (relâché) » (`snapSolver.ts`, `matterPhysicsEngine.ts`, `SnapBehaviorControls.tsx`, `PhysicsAndCoreBehaviorControls.tsx`, `behaviorClipboardHelpers.ts`)** :
  - Ajout de `pullReturnStateId` (Objet aimanté & Réceptacle) et `worldPinReturnStateId` (Épingle au monde) avec maintien coordonné vis-à-vis de `InteractivePuppet` et `Locomotion` lors d'un relâchement sans rupture.
- **Raccourcis RuleBook étendus à tous les composants pertinents (`ruleLinkHelpers.ts`, `RuleBook.tsx`, `BehaviorRuleShortcutButton.tsx`, `HitboxColliderCard.tsx` & panneaux comportements)** :
  - Couverture complète sur `KeyboardControl`, `Draggable`, `Slider`, `RotateDrag`, `Flee`, `DrivenAnimation`, `AutoDestroy`, `Health` et `HitboxColliderCard`, avec reconnaissance des règles globales (`keyboard`, `timer`, `variable`) ciblant l'entité via leurs actions.

## [Phase 10.50 — Morphing Vectoriel de Traits sur Timeline Avancée (façon Prosopopus)] - 2026-11-29
### Ajouté
- **Moteur d'interpolation vectorielle (`strokeMorphSolver.ts`, `types/index.ts`, `advancedTimelineSolver.ts`, `LayeredSvgPaths.tsx`)** :
  - Ajout de `LayerKeyframe.morphPaths?: VectorPath[]` pour redessiner la forme d'un calque sur n'importe quelle keyframe de Timeline Avancée et l'interpoler en douceur (géométrie, couleurs trait/remplissage et épaisseur), en composition directe avec les transformations du calque (`x`, `y`, `rotation`, `scale`, `pivot`).
  - Rééchantillonnage curviligne uniforme (48 points), alignement anti-torsion sur formes ouvertes/fermées, appariement ID/centroïde multi-traits avec fondu des traits orphelins, cache `WeakMap` 60 FPS et ancrage automatique d'une clé à `t = 0` lors d'un premier redessin à `t > 0`.
- **Atelier Redessiner & Timeline (`DrawingLayerPoseInspector.tsx`, `DrawingCanvas.tsx`, `AdvancedTimelineDock.tsx`, `FullScreenDrawingModal.tsx`)** :
  - Bouton **Redessiner cette clé** dans l'inspecteur de pose et actions dédiées au clic droit sur la timeline (`Redessiner la forme ici`, `Retirer la forme (garder pose)`), repère fantôme de la pose de référence (`resolveMorphReferencePaths`), bascule **Remplacer au tracé** / **Ajouter des traits**, losanges cyan distinctifs et suite Vitest (`src/__tests__/strokeMorphing.test.ts`).

## [Phase 10.49 — Finitions UX & Géométriques Timeline Avancée / Atelier Vectoriel] - 2026-11-29
### Ajouté & Corrigé (`#1` à `#10`)
- **Plage active Début/Fin & Boucle fermée (`types/index.ts`, `advancedTimelineSolver.ts`, `AdvancedTimelineDock.tsx`, `FullScreenDrawingModal.tsx`)** :
  - Ajout de `startTimeSec`, `endTimeSec` (barre visuelle à poignées glissables + champs numériques) et `closeLoopToStart` (retour lissé de la dernière clé vers la 1ère clé à la fin de la plage, compatible boucle/1×/driven_animation).
- **Undo/Redo Chronologique Unifié (`DrawingCanvas.tsx`, `FullScreenDrawingModal.tsx`)** :
  - Synchronisation chronologique des piles Canvas et Keyframes pour `Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`, `Cmd/Ctrl+Y` et les boutons supérieurs `Annuler / Rétablir`.
- **Menu Clic Droit, Copier/Coller & Courbes d'Easing Inline (`AdvancedTimelineDock.tsx`)** :
  - Menu contextuel clic droit sur piste et losange (créer, copier, dupliquer, coller, changer l'easing, supprimer), boutons `Copier / Coller` en barre d'outils et connecteurs SVG cliquables entre clés avec sélecteur de courbe.
- **Échelle 8 Poignées, Zéro Déformation d'Épaisseur & Zéro Saut (`vectorDrawing.ts`, `advancedTimelineSolver.ts`, `LayeredSvgPaths.tsx`, `DrawingCanvasLayerAnimGizmo.tsx`, `DrawingCanvas.tsx`)** :
  - 8 poignées (4 coins + 4 bords) avec ancre opposée, `Shift` proportionnel et `Alt` centré/pivot sur le gizmo et la sélection vectorielle ; transformation géométrique préservant strictement `strokeWidth` et taille constante des ancres ; réancrage anti-saut du pivot d'animation et projection inverse à la création de tracés sur un calque déjà posé.
- **Ergonomie Atelier & Édition du Calque de Base (`DrawingCanvas.tsx`, `DrawingLayerPoseInspector.tsx`, `DrawingCanvasLayerAnimGizmo.tsx`)** :
  - Collider masqué en mode Timeline Avancée, pivot d'animation ambre masqué par défaut avec bouton dédié, outil `Sélection` activé par défaut (et ancres masquées avec les outils de dessin), bascule `Animer le calque (Clés)` vs `Éditer les tracés`, sélection `Tout le calque` et action **Appliquer au dessin du calque**.

## [Phase 10.48 — Timeline Avancée Intra-État par Calques] - 2026-11-28
### Ajouté & Amélioré (Coexistence Easy/Avancée, Gizmo Direct, Auto-Key, Couleur/Trait & Pilotage Play/RuleBook)
- **Coexistence par État (`types/index.ts`, `FlipbookTimelineDock.tsx`, `AdvancedTimelineDock.tsx`, `FullScreenDrawingModal.tsx`, `useSceneStore.ts`)** :
  - Ajout de `EntityState.animationMode` (`'easy' | 'advanced'`) et `EntityState.advancedTimeline` (`StateAdvancedTimeline`), conservant `frames` intacts sans perte lors du basculement.
- **Solveur & Rendu Vectoriel par Calques (`advancedTimelineSolver.ts`, `LayeredSvgPaths.tsx`, `CustomShape.tsx`, `Inspector.tsx`, `CreateEntityModal.tsx`)** :
  - Animation temporelle par calque de `x`, `y`, `rotation`, `scaleX`, `scaleY`, `pivot` local, `opacity`, couleurs (`overrideStrokeColor`, `overrideFillColor` interpolés Hex/RGBA) et épaisseur (`strokeWidthScale`), avec courbes `linear`, `ease_in`, `ease_out`, `ease_in_out` et `hold`.
  - Rendu unifié en Édition (`t=0`), vignettes Inspecteur et Play (`runtimeAnimTimeSec`), compatible `StrokeWiggle`.
- **Atelier Direct Canvas & Auto-Key (`DrawingCanvasLayerAnimGizmo.tsx`, `DrawingLayerPoseInspector.tsx`, `DrawingSelectionInspector.tsx`, `DrawingCanvas.tsx`, `FullScreenDrawingModal.tsx`)** :
  - Gizmo SVG direct sur canvas (translation poignée centrale, rotation `Shift` 15°, échelle `Shift` proportionnelle, pivot local déplaçable), inspecteur numérique tabulaire, mode `Auto-Key` + prévisualisation `requestAnimationFrame` sur canvas, Undo/Redo dédié aux keyframes, glisser-déposer / double-clic de keyframes sur la timeline et bouton **Isoler vers un nouveau calque**.
- **Runtime Play, DrivenAnimation & RuleBook (`matterPhysicsEngine.ts`, `ControlAnimationConfigEditor.tsx`, `ruleExecutionEngine.ts`, `RuleActionSummaryBadge.tsx`, `RuleBook.tsx`)** :
  - Lecture autonome (`loop`, `ping_pong`, `once`, `autoPlay`, `playbackSpeed`), scrubbing continu `driven_animation` sur Timeline Avancée et extension de `control_animation` (`play`, `pause`, `set_speed` ×0.1..5).
- **Tests Vitest (`src/__tests__/advancedTimeline.test.ts`)** : Couverture complète du solveur pur, du gizmo/keyframes, du rendu temporel, du scrubbing `driven_animation` et de `control_animation`.

## [Phase 10.47 — Animation Pilotée façon Kitty / Draco] - 2026-11-23
### Ajouté & Amélioré (Comportement `driven_animation`, Gizmos Causaux & Action RuleBook `control_animation`)
- **Comportement `driven_animation` (`drivenAnimationSolver.ts`, `matterPhysicsEngine.ts`, `DrivenAnimationBehaviorControls.tsx`, `CustomShape.tsx`, `Apple.tsx`, `Plant.tsx`)** :
  - Liaison directe entre une source d'entrée (`proximity`, `variable`, `collision_step`, `collision_hold`, `speed`, `health`) et les frames d'un état (`EntityState.frames`) et/ou des transformations visuelles (`scale`, `rotation`, `opacity` même sur un dessin à 1 frame).
  - Modes `reversible` (scrubbing fluide avec lissage `smoothing`) et `irreversible` (cliquet conservant l'état avancé, idéal pour objets transformés par passages successifs dans un capteur `trigger_only`, même sans composant `Physics`).
  - Courbes (`linear`, `ease_in`, `ease_out`, `ease_in_out`), comportements en bout de course (`clamp`, `loop`, `ping_pong`), export vers `gameVariables` (`outputVariableName`, `outputFrameVariableName`), et déclenchement en fin (`triggerStateOnCompleteId`, `destroyOnComplete`).
- **Liens Causaux Kitty (`SceneGizmoOverlay.tsx`, `gizmoHelpers.ts`)** : Catégorie dédiée `drivenAnim` dessinant arcs de causalité, cercles de portée `proximity` et pastilles `F# / % / Cliquet`.
- **Compagnon RuleBook `control_animation` (`ControlAnimationConfigEditor.tsx`, `ruleExecutionEngine.ts`, `RuleActionModal.tsx`, `WizardStep3Actions.tsx`, `RuleActionSummaryBadge.tsx`, `RuleBook.tsx`)** : Action directe `set_frame`, `step_frame` (+ boucle), `set_progress` et `reset` applicable aussi bien aux entités `driven_animation` qu'aux flipbooks classiques.
- **Tests Vitest (`src/__tests__/drivenAnimation.test.ts`)** : 9 nouveaux tests unitaires et d'intégration couvrant solveur pur, physique sans corps (Draggable sur capteur), variables, gizmos et `control_animation` (161 tests au total).

## [Phase 10.46 — Étape Intermédiaire 4] - 2026-11-22
### Ajouté & Amélioré (Ergonomie Sauvegarde/Overrides, Nouveau Projet, Épingle au monde cassable & Info Jiggle)
- **Ergonomie Sauvegarde & Nouveau Projet (`#1`, `#4`)** :
  - `ProjectSlotsModal.tsx` : L'action **Écraser** met désormais à jour le slot sélectionné en un seul clic sans étape de confirmation intermédiaire (confirmation maintenue sur **Supprimer**).
  - `useSceneStore.ts` : `clearProject()` initialise `selectedLayerId: null` pour quitter automatiquement le mode dessin sur calque lors de la création d'un nouveau projet.
- **UX Override Parenting & Terminologie (`#2`, `#3`)** :
  - `Inspector.tsx` : Alignement visuel et fonctionnel de l'override `parentOffsetOverride` sur le modèle exact des composants (`BehaviorManager.tsx`) avec bannière *Valeur partagée (tous les états)* / *Override actif pour l'état*, encadrement ambre et formulaire unique partagé/overridé.
  - `Inspector.tsx`, `DrawingColliderSection.tsx`, `DrawingPivotSection.tsx`, `HitboxColliderCard.tsx` : Remplacement de « Surcharge / Surcharger / Surchargé » par « Override / Créer un override / Overridé ».
- **Épingle au monde cassable (`worldPin`) — Piste B (`#5`)** :
  - `types/index.ts`, `PhysicsAndCoreBehaviorControls.tsx`, `matterPhysicsEngine.ts`, `useEntityPointerInteraction.ts`, `Scene.tsx`, `SceneGizmoOverlay.tsx` : Ajout sur `PhysicsBehaviorConfig` des paramètres `worldPinEnabled`, `worldPinStiffness`, `worldPinDamping`, `worldPinBreakable`, `worldPinBreakDistance` et `worldPinBrokenStateId`.
  - Maintien souple à l'ancre du pivot monde (compatible parent racine & overrides d'état), activation automatique du grab physique Matter.js (`hasActiveWorldPin`) lors du drag, gizmos de contrainte/tension en Édition & Play, arrachement déclenchant `joint_break` (sans détacher le parent) + changement d'état optionnel, et ré-épinglage propre au retour dans un état épinglé.
- **Compatibilité `Jiggle` + `Joint Physique` (`#6`)** :
  - `BehaviorManager.tsx`, `JiggleBehaviorControls.tsx` : Affichage d'un message contextuel dès qu'une entité parentée en `physics_joint` utilise `Jiggle`.
- **Tests Vitest (`src/__tests__/intermediateStep4.test.ts`)** : Couverture `clearProject`, `parentOffsetOverride` et cycle complet du `worldPin` (résistance, rupture, transition, ré-épinglage).

## [Phase 10.45 — Vague Intermédiaire 3] - 2026-11-22
### Ajouté & Corrigé (UX, Particules directionnelles/temporisées, Collision Patrouille & Snap 2.0)
- **Correctifs & UX (3A : `#1, #2, #3, #4, #7`)** :
  - `Patrol` (`patrolSolver.ts`, `flipHelpers.ts`) : Application immédiate du `flipX` sur le tick exact de fin de délai demi-tour (fin de la latence visuelle sans flip).
  - Hiérarchie (`parentingHelpers.ts`, `SceneHierarchyList.tsx`, `Inspector.tsx`, `SetEntityEnabledConfigEditor.tsx`, `ruleExecutionEngine.ts`) : Désactivation en cascade dans Scène (`with_children` par défaut) et choix complet de portée (`self`, `with_children`, `with_parent`, `entire_hierarchy`) dans l'action RuleBook `set_entity_enabled`.
  - Atelier de dessin (`DrawingCanvas.tsx`, `ParticleEditorModal.tsx`) : Collider et pivot rendus au-dessus des tracés lorsqu'ils sont visibles ; correction de la fermeture prématurée au tracé d'une particule personnalisée.
  - Persistance d'affichage (`useSceneStore.ts`, `BehaviorManager.tsx`) : Sauvegarde persistante `expandedBehaviorCards` de l'état plié/déplié des comportements entre changements d'entités, fenêtres et transitions Édition/Play.
- **Particules 2.0 & Collision Patrouille (3B : `#5, #6, #11`)** :
  - `resolveParticleDirectionAngle` (`particleSystem.ts`, `ParticleActionEmissionExtrasSection.tsx`, `ParticleEditorModal.tsx`, `VisualAndSurvivalBehaviorControls.tsx`) : Choix de direction d'émission (`angle`, `facing`, `toward_target`, `away_target`, `mouse`) avec sélecteur de cible dynamique.
  - Émission temporisée dans le `RuleBook` (`startTimedRuleParticleEmitter`, `stepTimedRuleEmitters`) : Durée finie (`particleEmitDuration`), débit continu (`particleEmitRate`), intervalle et volume de salves (`particleBurstInterval`, `particleBurstCount`).
  - `Patrol` (`patrolSolver.ts`, `matterPhysicsEngine.ts`, `MovementAndAIBehaviorControls.tsx`) : Option `turnOnCollision` avec filtres (`any | entity | type | tag`), `collisionIgnoreSensors` et `collisionTurnCooldownSec`.
- **Snap 2.0 (3C : `#8, #9, #10, #12`)** :
  - Ancres `pivot` et `custom_canvas` (`snapSolver.ts`, `useSceneStore.ts`, `Scene.tsx`, `SceneGizmoOverlay.tsx`) : Support complet `flipX` / rotation, visée directe sur scène (`snapPinCanvasPick`) et poignées déplaçables en Mode Édition.
  - Mode Réceptacle intégré (`snapRole: 'receptacle'`, `maxCapacity`) & champ magnétique progressif (`magnetEnabled`, `magnetRadius`, `magnetForce`, `approachingStateId`) avec aura violette et jauge capacité dans les gizmos.
  - Attachement `parent_physics_joint` (`SnapJointConfigFields.tsx`, `SnapBehaviorControls.tsx`, `SnapActionConfigEditor.tsx`, `matterPhysicsEngine.ts`) : Ressorts, butées angulaires et rupture (`Break Joint`) avec dé-snap propre vers `unsnappedStateId` + suite Vitest (`src/__tests__/wave3_features.test.ts`).

## [Phase 10.44 — Sous-phase D] - 2026-11-22
### Ajouté & Amélioré (Ratio Caméra Play, Drag & Drop RuleBook & Comportement Snap)
- **Ratio Caméra dédié au Mode Play (`cameraSolver.ts`, `SceneCameraModal.tsx`, `Scene.tsx`, `types/index.ts`)** :
  - Ajout de `playAspectRatio` (`'inherit' | '16:9' | '4:3' | '1:1' | '9:16' | 'free'`) sur `SceneCameraConfig` : en Mode Play, le conteneur du canvas adopte exactement les dimensions ajustées sans bandes noires, tandis qu'en Mode Édition un cadre pointillé d'aperçu matérialise le cadrage Play (`computeEditPlayCameraPreviewSize`).
- **Drag & Drop des cartes d'actions dans le RuleBook (`RuleBook.tsx`, `useSceneStore.ts`)** :
  - Réorganisation directe par glisser-déposer des cartes d'actions au sein d'une règle (`reorderRuleActions` / `reorderRuleActionsInList`) avec poignée dédiée, effet de décalage visuel (`translate-x-1.5 opacity-60`) et repère d'insertion haut/bas.
- **Comportement `snap` (Aimant / Magnétisme) & Événements/Actions RuleBook (`snapSolver.ts`, `matterPhysicsEngine.ts`, `ruleExecutionEngine.ts`, `useSceneStore.ts`, `SnapBehaviorControls.tsx`, `SnapActionConfigEditor.tsx`, `SceneGizmoOverlay.tsx`, `components/rulebook/*`)** :
  - Solveur dédié (`computeSnapGoalForTarget`, `stepSnapSolver`) gérant les modes `always_when_near` et `on_release`, l'approche `instant` ou `magnetic_smooth`, 3 alignements (`center`, `anchor_offset`, `edge_closest`), 9 ancres (dont coins) partagées avec `ParticleAnchorPreset`, alignement de rotation optionnel, attachement (`position_only`, `freeze_physics`, `parent_rigid`, `parent_spring`), arrachement par traction (`unsnapDistance`), délai anti-recollage (`reSnapCooldownSec`) et états visuels `snappedStateId`/`unsnappedStateId`.
  - Événement RuleBook `snap` (`enter` / `exit` via `triggerSnapEvent`) et actions `snap_to` / `unsnap` configurables dans les modales et l'assistant RuleBook + gizmos d'aimantation et suite Vitest complète (`src/__tests__/subphaseD_features.test.ts`).

## [Phase 10.43 — Sous-phase C] - 2026-11-21
### Ajouté & Amélioré (Studio Particules Avancé, Collection & Spawn Relatif)
- **Studio Particules Avancé (`ParticleEditorModal.tsx`, `particleSystem.ts`, `matterPhysicsEngine.ts`, `types/index.ts`)** :
  - Plages aléatoires Min/Max (`speedMax`, `sizeMax`, `lifetimeMax`, `rateMax`, `countMax`), mode couleur (`single`, `two_colors`, `gradient_lifetime` interpolé sur la vie), `endSizeScale`, friction `drag`, courbe d'opacité (`opacityStart` → `opacityEnd`) et rotation `spinSpeed`.
  - Formes d'émission (`point`, `circle` avec rayon, `box` avec largeur/hauteur), durée d'émetteur finie (`emitterDuration` + `emitterLoop`), salve initiale (`initialBurstCount`) et salves périodiques (`burstInterval` / `burstCount`), avec aperçu temps réel et bouton *Cycle*.
- **Collection de particules Projet & Globale (`ParticlePresetLibrary.tsx`, `localStorageDB.ts`, `useSceneStore.ts`, `App.tsx`)** :
  - Sauvegarde, application, mise à jour, copie Projet ↔ Collection globale (IndexedDB) et suppression de recettes `ParticleEffectPreset` ; embarquement et déduplication/remapping automatique des sprites vectoriels personnalisés (`importEmbeddedParticleSprites`) + export/import JSON de `particlePresets`.
- **Spawn relatif, ancres & souris live (`computeRelativeParticleOrigin`, `ParticleActionOriginSection.tsx`, `RuleActionModal.tsx`, `WizardStep3Actions.tsx`, `VisualAndSurvivalBehaviorControls.tsx`, `Scene.tsx`, `SceneGizmoOverlay.tsx`, `ruleExecutionEngine.ts`)** :
  - Ancres sur entité (`center`, `top`, `bottom`, `left`, `right`, `pivot`), `offsetX`/`offsetY`, suivi optionnel rotation & `flipX`, modes `'coordinates'` et `'mouse'` (position monde live synchronisée en Play), chargement rapide depuis la collection dans le RuleBook et l'émetteur, gizmos d'émission (`circle`/`box`) et suite Vitest dédiée (`src/__tests__/subphaseC_particles.test.ts`).

## [Phase 10.42 — Sous-phase B] - 2026-11-21
### Ajouté & Amélioré (Saisie Numérique Libre, Impulsion, Désactivation Complète & Parenting/État)
- **Saisie numérique libre sans garde-fou (`EditableNumericValue.tsx`, `BehaviorControls`, `RuleBook`, `SpawnLocationPicker.tsx`)** : Remplacement des lectures statiques et inputs bornés par une édition directe au clic acceptant `0`, les décimales fines (`step="any"`, `Number.isFinite`) et les valeurs élevées (dont le ressort angulaire > 400), avec curseurs `<input type="range">` uniquement bornés visuellement pour ne jamais tronquer la valeur saisie.
- **Laisse `0 px` stricte vs `Libre` (`ParentOffsetFieldsEditor.tsx`, `springJiggleSolver.ts`)** : Ajout de `limitMaxDistance` sur le parenting élastique/joint pour distinguer un verrouillage strict à `0 px` d'une laisse libre, tout en conservant l'affichage *Libre* à `0` sur `Follow`.
- **Désactivation complète d'entité (`Entity.disabled`, `SceneHierarchyList.tsx`, `Inspector.tsx`, `matterPhysicsEngine.ts`, `collisionHelpers.ts`, `lookAtSolver.ts`, `cameraSolver.ts`, `ruleExecutionEngine.ts`, `SetEntityEnabledConfigEditor.tsx`)** : Bouton *Désactiver / Activer* dédié (distinct de *Masquer / Afficher*), exclusion totale en mode Play (rendu, physique, collisions, pointeur, IA, règles standard) et nouvelle action RuleBook `set_entity_enabled` (`enable | disable | toggle`) incluant le réveil d'entités déjà désactivées.
- **Action RuleBook `apply_impulse` (*Force / Impulsion Physique*) (`ApplyImpulseConfigEditor.tsx`, `matterPhysicsEngine.ts`, `ruleExecutionEngine.ts`, `RuleActionModal.tsx`, `WizardStep3Actions.tsx`, `RuleActionSummaryBadge.tsx`, `RuleBook.tsx`)** : Force linéaire (`add | set`, cardinal/angle/facing/cible/souris) et impulsion angulaire (`deg/s`) réveillant les corps dynamiques non-verrouillés tout en protégeant `physics.isStatic === true`.
- **Parentage configurable & `parentOffsetOverride` par État (`AttachParentConfigEditor.tsx`, `parentingHelpers.ts`, `behaviorResolution.ts`, `useSceneStore.ts`, `Inspector.tsx`, `SceneGizmoOverlay.tsx`, `useEntityPointerInteraction.ts`)** : Paramétrage complet du mode (`rigid`, `spring`, `physics_joint`), ressorts, butées/freinage et rupture directement dans l'action RuleBook *Parenter* ; surcharge dynamique par état (`parentOffsetOverride`) via `resolveEffectiveParentOffset` sans modifier `entity.parentOffset` de base + suite Vitest dédiée (`src/__tests__/subphaseB_features.test.ts`).

## [Phase 10.41 — Sous-phase A] - 2026-11-21
### Ajouté & Amélioré (Quick Wins UI, Ergonomie & Santé)
- **Clignotement dégâts optionnel (`HealthBehaviorConfig.blinkOnDamage`, défaut `false`)** : Désactivation par défaut de l'effet `animate-pulse opacity-65` pendant l'invincibilité (`CustomShape.tsx`, `Apple.tsx`, `Plant.tsx`), réactivable par case à cocher dans `HealthBehaviorControls`.
- **Création & dessin 1-clic des états Santé (`VisualAndSurvivalBehaviorControls.tsx`, `BehaviorManager.tsx`)** : Boutons `+` (création dans le dossier `Santé`) et `Pinceau` pour `hurtStateId`, `recoverStateId` et `deathStateId`.
- **Dessin de calque épuré (`Scene.tsx`, `DrawingToolsPanel.tsx`, `useSceneStore.ts`)** : Suppression de la barre flottante au-dessus du canvas et déplacement du bouton **Valider**, de l'en-tête du calque actif et des actions Polyligne / Sélection dans le panneau droit.
- **Identification des doublons (`SceneHierarchyList.tsx`, `EntitySelectionOverlay.tsx`, `useEntityPointerInteraction.ts`, `useSceneStore.ts`)** : Renommage inline par instance (`instanceOnly: true`) via bouton crayon ou double-clic + halo discret bleu ciel (`EntitySiblingHalo`) reliant visuellement les instances du même modèle en Édition.
- **Duplication d'entité indépendante (`EntityGallery.tsx`, `useSceneStore.ts`)** : Action `duplicateCustomArchetype` créant un nouveau modèle autonome sans lien ultérieur avec l'original (y compris depuis les modèles intégrés) + tests Vitest dédiés (`src/__tests__/subphaseA_quickWins.test.ts`).

## [Phase 10.40] - 2026-11-21
### Ajouté & Amélioré (États IA, Sol/Plateforme, Arrivée sur Cible & Coordination Marionnette)
- **`stateBindings` sur `patrol`, `wandering` et `follow` (`types/index.ts`, `matterPhysicsEngine.ts`, `BehaviorSharedControls.tsx`, `MovementAndAIBehaviorControls.tsx`)** : Liaisons optionnelles d'états visuels (*Repos*, *Marche*, *Demi-tour* + `turnDuration`, *Saut*, *Chute* + `minFallHeight`) avec garde-fou non-écrasant préservant les états externes ou RuleBook.
- **Compatibilité Sol / Gravité / Plateforme (`wanderingAndFollowSolver.ts`, `patrolSolver.ts`, `matterPhysicsEngine.ts`, `BehaviorManager.tsx`, `MovementAndAIBehaviorControls.tsx`)** :
  - `wandering` : Mode `horizontal` (*Au sol / Plateforme*) conservant `vy`, options `turnOnWall` et `detectLedges` (`ledgeCheckDepth`).
  - `patrol` : Option `movementSpace: 'free_2d' | 'grounded'` pour `waypoints` avec `detectLedges`.
  - `follow` : Option `movementSpace: 'free_2d' | 'grounded'` (poursuite X en `constant_speed` et `spring`), `autoJump` paramétrable (`jumpForce`, `jumpCooldown`, `jumpHeightThreshold`, `jumpOnWall`) et assistant 1-clic *Activer Physique au sol (Gravité + Rotation figée)* dans les trois panneaux.
- **Déclencheur `target_arrived` & Finitions `attach_to_parent` / `detach_parent` (`useSceneStore.ts`, `ruleExecutionEngine.ts`, `Scene.tsx`, `RuleBook.tsx`, `components/rulebook/*`)** : Événement sur front montant avec hystérésis pour `follow` et `move_to` ; options `attachKeepCurrentOffset`, `attachDisableCollisions` (`disableCollisionsWhileAttached`) et `detachImpulseSpeed` / `detachImpulseAngle`.
- **Coordination Option A Locomotion ↔ Marionnette (`wanderingAndFollowSolver.ts`, `InteractivePuppetControls.tsx`, `matterPhysicsEngine.ts`)** : Solveur unifié `resolveLocomotionAndPuppetState` avec option `allowInterruptLocomotion` sur *Marionnette Interactive* et suite Vitest dédiée (`src/__tests__/movementStatesAndArrival.test.ts`).

## [Phase 10.39] - 2026-11-20
### Corrigé & Ajouté
- **Événements Clavier RuleBook (`WizardStep1Condition.tsx`, `RuleEventModal.tsx`, `useSceneStore.ts`, `App.tsx`)** : Normalisation de `triggerPhase` sur `'down' | 'up'` lors du choix *Touche de Clavier* (correctif du bug bloquant où `'enter'` restait enregistré), compatibilité ascendante dans `triggerKeyEvent`, distinction lettres AZERTY/QWERTY (`e.key`) vs touches physiques `Digit*`/spéciales (`e.code`), déclenchement fiable de plusieurs règles sur la même touche et exécution des actions globales même sans entité sur la scène.
- **Pelure d'oignon colorée (`types/index.ts`, `useSceneStore.ts`, `SettingsPanel.tsx`, `DrawingGuidesAndOnionSection.tsx`, `DrawingCanvas.tsx`)** : Ajout de `settings.coloredOnionSkin` (activé par défaut) affichant les traits et aplats de la pelure d'oignon avec leurs vraies couleurs au lieu de la silhouette grise pointillée, désactivable dans les Paramètres ou directement via le bouton *Couleurs / Silhouette*.

## [Phase 10.38] - 2026-11-20
### Ajouté & Corrigé (Vague Intermédiaire — 12 Chantiers Ergonomie & Gameplay)
- **HUD Caméra Top-Bar & Auto-Focus Canvas Play (`App.tsx`, `Scene.tsx`)** : Déplacement des contrôles de zoom/pan hors du canvas vers la barre supérieure et focus clavier automatique du canvas au lancement du Mode Play.
- **Monde vs Cadre (`boundarySpace: 'world' | 'viewport'`) (`types/index.ts`, `matterPhysicsEngine.ts`, `ruleExecutionEngine.ts`, `PhysicsAndCoreBehaviorControls.tsx`, `RuleEventModal.tsx`, `WizardStep1Condition.tsx`, `RuleBook.tsx`)** : Distinction entre limites du monde étendu et cadre visible de la caméra sur le comportement `Gestion des Bords` et les déclencheurs `boundary`.
- **Patrol 2.0 (`patrolSolver.ts`, `matterPhysicsEngine.ts`, `MovementAndAIBehaviorControls.tsx`, `SceneGizmoOverlay.tsx`)** : Fix du demi-tour symétrique autour du centre d'origine, mode `one_way_return`, multi-points (`waypoints` coordonnées ou entités, `ping_pong` / `loop`, pauses), `turnOnWall`, `detectLedges` + `ledgeCheckDepth` et gizmos dédiés.
- **Collisions Directionnelles Carrées, Santé Goomba & Plateformes `oneWayPlatform` (`collisionHelpers.ts`, `matterPhysicsEngine.ts`, `useSceneStore.ts`, `VisualAndSurvivalBehaviorControls.tsx`, `PhysicsAndCoreBehaviorControls.tsx`, `RuleBook`)** : Filtres `collisionSide` / `collisionSideTarget` / `collisionRequireDownward`, faces vulnérables `vulnerableTop/Bottom/Left/Right` + `immuneTopWhenFalling`, et traversée par le bas `oneWayPlatform`.
- **Nouveau Comportement `rotate_drag` (`rotateDragSolver.ts`, `RotateDragBehaviorControls.tsx`, `behaviorMetadata.tsx`, `AddBehaviorModal.tsx`, `BehaviorManager.tsx`, `useEntityPointerInteraction.ts`, `matterPhysicsEngine.ts`, `Scene.tsx`, `SceneGizmoOverlay.tsx`)** : Rotation au drag (`circular`, `linear_x`, `linear_y`), drag direct ou ressort virtuel, butées min/max avec rebond, crans stricts/magnétiques, rappel élastique, export vers `gameVariables` et cadran Play/Gizmo.
- **Santé = 0 PV → Scène, Capture Clavier, Calques Pliés/Colorés, Transitions Push, Noms Propres & `camera_follow` (`useSceneStore.ts`, `KeyboardKeySelector.tsx`, `SceneLayerManager.tsx`, `transitionSnapshotCache.ts`, `SceneCameraModal.tsx`, `RuleActionModal.tsx`, `WizardStep3Actions.tsx`)** : `restart_scene`/`change_scene` avec délai Mort ; capture live `e.key` + `e.code` ; groupes de calques fermés et colorés par défaut ; 4 transitions `push_*` ; suppression des `#N` automatiques et noms bruts `custom_*` ; déclencheur `'camera_follow'` et carte d'action *"Caméra : Suivre une entité"*.
- **Tests Vitest (`src/__tests__/intermediateWaveFixes.test.ts`)** : Couverture des solveurs Patrol 2.0, `rotateDragSolver`, collisions directionnelles, `boundarySpace`, `keyCode`, `push_*`, groupes de calques et noms propres.

## [Phase 10.37] - 2026-11-20
### Ajouté & Amélioré (Vague 3 — Caméra 2D, Monde Étendu, Zoom, Screen Shake, Parallaxe & 12 Transitions)
- **12 Transitions de Scènes (`types/index.ts`, `Scene.tsx`, `ruleBookTypes.ts`, `RuleActionModal.tsx`, `WizardStep3Actions.tsx`, `RuleBook.tsx`)** :
  - Ajout de 7 nouvelles transitions : *Fondu au blanc* (`fade_white`), *Glissé haut/bas* (`slide_up`, `slide_down`), *Iris blanc* (`iris_white`), *Balayage* (`wipe_left`), *Rideau cinéma* (`curtain`) et *Zoom + Fondu* (`zoom_fade`), en plus de `none`, `fade`, `slide_left`, `slide_right` et `iris`.
- **Caméra 2D, Monde Étendu & Parallaxe des Calques (`cameraSolver.ts`, `cameraRuntime.ts`, `SceneCameraModal.tsx`, `DrawingToolsPanel.tsx`, `Scene.tsx`, `useSceneStore.ts`, `ParticleCanvasOverlay.tsx`)** :
  - Configuration `SceneCameraConfig` par scène (monde viewport vs dimensions personnalisées `worldWidth × worldHeight`, suivi automatique Entité / Type / `#Tag`, axe `both/horizontal/vertical`, lissage `followSmoothing`, zone morte `deadzoneX/Y`, décalage `offsetX/Y`, bornes `clampToWorld`, zoom `0.25×–3×`, départ `initialX/Y` et affichage des limites en Édition) via la modale dédiée *Caméra & Monde* dans la barre d'en-tête (`App.tsx`).
  - Navigation Éditeur (zoom molette/boutons `0.25×–3×`, déplacement `Espace + glisser` / clic central, recentrage `1:1`) et boucle 60 FPS en Play par refs DOM directes sans re-render React.
  - Activation complète de `SceneLayer.parallaxFactor` (`0` fixé à l'écran à `1.5` premier plan rapide) avec réglages dédiés dans `DrawingToolsPanel.tsx`.
  - Conversion exacte écran ↔ monde dans `useEntityPointerInteraction.ts`, `collider.ts`, `ParticleCanvasOverlay.tsx`, `matterPhysicsEngine.ts` (murs `worldBounds`) et `ruleExecutionEngine.ts` (`boundary` sur `worldBounds`), avec culling d'entités hors champ pour les grands niveaux.
- **Action RuleBook `camera_action` (`CameraActionEditor.tsx`, `RuleActionModal.tsx`, `WizardStep3Actions.tsx`, `RuleActionSummaryBadge.tsx`, `RuleBook.tsx`)** :
  - Nouvelle action *Caméra & Effets* supportant `shake` (*Screen Shake* + présets Léger/Moyen/Fort), `zoom` animé, `follow` dynamique, `move_to` (coordonnées ou centrage sur entité) et `reset`.

## [Phase 10.36] - 2026-11-20
### Ajouté & Amélioré (Limites/Délais Universels & Vague 2B — Multi-Scènes + Transitions)
- **Limites, Cooldown, Délais & Front Montant universels (`types/index.ts`, `store/triggerGate.ts`, `store/ruleExecutionEngine.ts`, `store/useSceneStore.ts`, `components/rulebook/*`)** :
  - Ajout de `triggerMaxCount` (`∞` illimité, `1×` une seule fois, ou `N×`), `triggerCooldownSec` (temps min entre 2 tirs), `triggerStartDelaySec` (attente après lancement Play / entrée de scène) et `triggerRequireReset` (*1× par passage / front montant* sur `variable` seuil, `proximity` et `boundary`).
  - Accès universel au bouton `⚙️` et à `<TriggerLimitsSection />` pour **tous** les types d'événements dans les modales d'édition et l'assistant de création, badges visuels sur les cartes Storyboard, raccourci `1×` sur les règles Variable et prise en charge runtime de l'événement `'state_change'`.
- **Multi-Scènes & Transitions (`types/index.ts`, `store/useSceneStore.ts`, `store/ruleExecutionEngine.ts`, `App.tsx`, `Scene.tsx`, `RuleActionModal.tsx`, `WizardStep3Actions.tsx`, `RuleActionSummaryBadge.tsx`, `RuleBook.tsx`)** :
  - Modèle `ProjectScene[]` (`entities`, `entityOrder`, `rules`, `folders`, `layerGroups`, `backgroundColor`) avec synchronisation rétrocompatible vers l'API du store et import/export JSON supportant multi-scènes et anciens projets mono-scène.
  - Barre de scènes en haut du workspace (`App.tsx`) : bascule rapide, création (`+ Scène`), renommage inline, duplication, suppression et couleur de fond par scène.
  - Action `change_scene` avec choix de la scène cible, 5 transitions (`none`, `fade`, `slide_left`, `slide_right`, `iris`), durée réglable, rideau animé dans `Scene.tsx`, conservation de `gameVariables`/`gameScore` entre scènes et restauration de la scène initiale au Stop (tout en conservant les règles modifiées en Play).
- **Tests Vitest (`src/__tests__/triggerLimitsAndMultiScenes.test.ts`)** : Couverture complète de `triggerMaxCount`, `triggerCooldownSec`, `triggerStartDelaySec`, `triggerRequireReset`, `state_change`, CRUD multi-scènes, import/export et `change_scene` avec transitions.

## [Phase 10.35] - 2026-11-19
### Ajouté & Amélioré (Wiggle++ & Vague 2A — Variables de Jeu + Slider Contraint)
- **Wiggle++ Contrôles Étendus (`types/index.ts`, `utils/strokeWiggle.ts`, `CustomShape.tsx`, `VisualAndSurvivalBehaviorControls.tsx`)** :
  - Ajout des réglages `segmentStep` (6–48 px), `verticalScale` (0–2), `endpointStability` (0–1, conservation des extrémités sur traits ouverts) et `seed` (0–999).
  - Ajout de la modulation temps réel par variable de jeu pour l'amplitude (`amplitudeVariableName`, `amplitudeVariableMultiplier`) et la fréquence (`fpsVariableName`, `fpsVariableMultiplier`).
- **Variables de Jeu & RuleBook (`types/index.ts`, `useSceneStore.ts`, `ruleExecutionEngine.ts`, `components/RuleBook.tsx`, `components/rulebook/*`)** :
  - Ajout de `initialGameVariables` (`{ score: 0 }` par défaut, persistant/exportable/restauré au Stop) et de `gameVariables` runtime bidirectionnellement synchronisé avec `gameScore` sur la clé `'score'`.
  - Nouveau tiroir **Variables** dans le `RuleBook` (création, valeur initiale en Édition, lecture temps réel en Play, protection de `'score'`), déclencheur `'variable'` sur variable libre (`threshold` à 6 opérateurs `>=, >, ==, !=, <=, <` avec décimales ou `'on_change'` avec tolérance `1e-4`), et nouvelle action `'set_variable'` (`set | add | subtract | multiply`).
- **Comportement `slider` Contraint (`types/index.ts`, `utils/physics/sliderSolver.ts`, `utils/physics/behaviorResolution.ts`, `matterPhysicsEngine.ts`, `useEntityPointerInteraction.ts`, `Scene.tsx`, `SceneGizmoOverlay.tsx`, `SliderBehaviorControls.tsx`, `gizmoHelpers.ts`)** :
  - Modes géométriques : Rail linéaire orientable `1D` (`length`, `angle`), Zone `2D` rectangle (`width`, `height`) et Disque (`radius`).
  - Modes `'direct'` vs `'physics_spring'` (ressort virtuel à inertie/rebond, prioritaire sur `draggable` pour éviter tout conflit), crantage `'strict'` ou `'magnetic'` (`stepsX`, `stepsY`, `magneticStrength`), retour `'none'` ou `'spring_return'`, sorties automatiques vers `gameVariables` (`outputVariableX`, `outputVariableY`, `outputStepVariable`, `outputMin`, `outputMax`), rendu rail/zone optionnel en Play (`showTrackInPlay`) et catégorie gizmo `'sliders'`.
- **Tests Vitest (`src/__tests__/sliderAndVariables.test.ts`, `src/__tests__/physicsSolvers.test.ts`)** : 9 nouveaux tests couvrant `sliderSolver`, `Wiggle++`, la priorité `slider > draggable`, `gameVariables` et l'évaluation des règles `variable` / `set_variable` (72 tests au total).

## [Phase 10.34] - 2026-11-19
### Ajouté & Amélioré (Vague 1 — Quick Wins)
- **Wiggle sur les traits / *Boiling Lines* (`types/index.ts`, `utils/strokeWiggle.ts`, `CustomShape.tsx`, `VisualAndSurvivalBehaviorControls.tsx`, `behaviorMetadata.tsx`, `AddBehaviorModal.tsx`, `BehaviorManager.tsx`)** :
  - Nouveau comportement `stroke_wiggle` paramétrable (amplitude, rythme `1–24 Hz`, variantes en boucle `2–6`, finesse `Douce / Normale / Nerveuse`, option sur formes remplies et aperçu en Édition).
  - Pré-calcul déterministe en cache (`buildWiggledPathVariants`) via `useMemo`, réduisant le coût d'animation au simple changement d'index sans recalcul géométrique par frame.
- **Compatibilité iPad / Tablette & Stylet Apple Pencil (`index.css`, `App.tsx`, `useSceneStore.ts`, `EntityGallery.tsx`, `Scene.tsx`, `DrawingCanvas.tsx`, `DrawingCanvasTopBar.tsx`)** :
  - Ajout d'un drag universel par `PointerEvent` depuis la poignée de la galerie vers `#scene-canvas-container` et d'un bouton *Placer* (`MapPin`) avec bannière tactile « Touchez la scène pour placer » (contournant la limitation du Drag & Drop HTML5 sur iPadOS Safari).
  - Ajout du bouton *Stylet seul* (`stylusOnlyDrawing`) dans l'atelier de dessin (rejet paume ignorant `pointerType === 'touch'` tout en conservant `pen` et `mouse`), passage en `h-dvh`, protection `-webkit-touch-callout` et unification du hotspot sur `onPointerDown`.
- **Tests Vitest (`src/__tests__/strokeWiggleAndTouch.test.ts`)** : Couverture du déterminisme/cache `buildWiggledPathVariants` et de `shouldIgnorePointerForStylusOnly`.

## [Phase 10.33] - 2026-11-18
### Corrigé & Ajouté
- **Undo/Redo fiable en Mode Dessin avec Timeline (`utils/drawingHistory.ts`, `DrawingCanvas.tsx`, `FullScreenDrawingModal.tsx`)** :
  - Conservation d'une pile Undo/Redo indépendante par frame via `switchFrameHistoryInStore` (`Map<frameSyncKey, FrameHistoryEntry>`) avec snapshots immuables `{ paths, layers }`.
  - Élimination des closures périmées dans le listener clavier `keydown` et `FullScreenDrawingModal` (`activeFrameIdRef` / `framesRef`) et synchronisation stricte des refs pendant les tracés/gommages rapides et `pointerleave`.
- **Flip horizontal du Character Controller (`utils/physics/flipHelpers.ts`, `matterPhysicsEngine.ts`)** :
  - Ajout de `keyboardHorizIntent` et de `computeMovementFlipX` : le retournement suit l'intention directionnelle clavier active et reste figé à l'arrêt pour éviter tout flip inverse provoqué par un micro-rebond physique ou une collision mur/sol, avec deadzone et protection des pauses IA (`patrol`, `wandering`).
- **Curseur sur objets sans événement Clic (`utils/cursorResolution.ts`, `useEntityPointerInteraction.ts`)** :
  - Détection unifiée via `hasEntityClickRules` (`matchesEntityFilter`), maintien de `cursorState = 'idle'` sur `onPointerDown` et remplacement de `cursor-pointer` par `cursor-default` lorsque l'entité en Mode Play n'est ni déplaçable ni ciblée par une règle `'click'`.
- **Zone personnalisable pour Spawn Aléatoire (`utils/spawnHelpers.ts`, `types/index.ts`, `SpawnLocationPicker.tsx`, `Scene.tsx`, `useSceneStore.ts`, `ruleExecutionEngine.ts`, `RuleActionModal.tsx`, `WizardStep3Actions.tsx`, `RuleActionSummaryBadge.tsx`, `RuleBook.tsx`)** :
  - Ajout de `spawnRandomScope` (`'canvas' | 'zone'`) et `spawnRandomZone` (`{ x, y, width, height }`), éditeur interactif par glisser-déposer dans la miniature et sur le canvas de scène en direct (`random_zone`), presets et inputs numériques.
- **Tests Vitest (`src/__tests__/drawingAndInteractionFixes.test.ts`)** : Couverture des piles multi-frames Undo/Redo, de `computeMovementFlipX`, de `cursorResolution` et de `computeRandomSpawnPosition`.

## [Phase 10.32] - 2026-11-18
### Corrigé
- **Balancement Marionnette autour du point saisi (`swingAroundGrabPoint`) (`matterPhysicsEngine.ts`, `useEntityPointerInteraction.ts`, `SceneGizmoOverlay.tsx`, `springAndJiggle.test.ts`)** :
  - Ajout de `grabHoldActive` (`setPuppetGrabPivot(..., true)` / `releasePuppetGrabHold`) afin que `rt.grabPivot` ne soit plus réinitialisé à `null` entre `onPointerDown` et le déclenchement de `onDragStart` après le seuil de 3 px de Framer Motion, et mise à jour atomique immédiate de `runtimePivot` dans le store dès le clic (sans saut de `transformOrigin`).
  - Garde `getActivePuppetGrabRawPivot` / `puppetOwnsGrabPivot` empêchant `Jiggle` (`useCustomPivot` inclus) d'écraser ou effacer `entity.runtimePivot` une frame sur deux pendant la saisie, avec synchronisation des entités enfants, des corps Matter.js (`bodyPivotMeta` / `syncEntityDragPosition`) et affichage du réticule de point saisi dans `SceneGizmoOverlay.tsx` + 2 tests de non-régression Vitest.

## [Phase 10.31] - 2026-11-18
### Corrigé & Amélioré
- **Alignement Gizmo Collider ↔ Visuel (`SceneGizmoOverlay.tsx`)** : Correction de l'origine de rotation des hitboxes vertes autour du pivot effectif réel (`getPivotWorldPosition`) avec prise en compte de `runtimeJiggleAngle`.
- **Détection de Clic/Survol sur Objets Tournés (`collider.ts`, `useEntityPointerInteraction.ts`)** : Calcul inverse exact dans `isPointInsideEntityCollider` (`EntityHitTestContext` avec `position`, `totalRotationDeg`, `scaleX/Y`, `effPivot`) évitant l'effet AABB décalé sur les objets posés au sol ou inclinés.
- **Suppression de la Téléportation au Relâcher sans `precisePhysicsGrab` (`matterPhysicsEngine.ts`, `useEntityPointerInteraction.ts`)** : Prise en compte du pivot effectif et de `body.angle` dans `syncEntityDragPosition`, re-verrouillage post-sous-pas contre la dérive gravitaire, synchro finale avant `setActiveDragPosition(null)`, gestion des enfants `spring` et prise en charge physique des enfants articulés.
- **Pendule Cinématique au Point Saisi & Angles Limites Amortis en Saisie Précise (`types/index.ts`, `behaviorResolution.ts`, `matterPhysicsEngine.ts`, `GrabPhysicsControls.tsx`, `PhysicsAndCoreBehaviorControls.tsx`, `InteractivePuppetControls.tsx`)** :
  - Ajout du composant UI partagé `GrabPhysicsControls.tsx` (zéro doublon) proposant `Libre 360°` et `Limitée & Amortie (±Angle, zone de frein, rappel ressort, amortissement)` en `precisePhysicsGrab`.
  - Ajout de l'inclinaison gravitaire statique sur `swingAroundGrabPoint` (active même sans composant `Physics`) et réancrage propre à la restauration du pivot sur entités inclinées + 4 nouveaux tests Vitest.

## [Phase 10.30] - 2026-11-18
### Ajouté & Amélioré
- **Saisie physique précise au point cliqué (`precisePhysicsGrab`) (`types/index.ts`, `behaviorResolution.ts`, `matterPhysicsEngine.ts`, `useEntityPointerInteraction.ts`, `PhysicsAndCoreBehaviorControls.tsx`, `InteractivePuppetControls.tsx`, `SceneGizmoOverlay.tsx`)** :
  - Ajout de l'option sur `draggable` et `interactive_puppet` pour piloter les entités dynamiques (`physics`, `physics_joint`, `spring+collideWithWorld`) par contrainte ressort `Matter.Constraint` (`mouseGrabConstraints`) au point exact cliqué, avec couple gravitaire naturel, rotation libre et épingle de saisie gizmo.
- **Swing autour du point saisi (`swingAroundGrabPoint`) (`pivotHelpers.ts`, `matterPhysicsEngine.ts`, `useEntityPointerInteraction.ts`, `InteractivePuppetControls.tsx`)** :
  - Calcul exact du pivot normalisé sous le pointeur (`computeLocalGrabPivotFromClientPoint`) et réancrage anti-saut (`reanchorPositionForPivotChange`), avec couple pendulaire proportionnel au bras de levier `(r_y·v_x − r_x·v_y)` et réinitialisation douce du `runtimePivot` à l'arrêt.
- **Joints cassables & Événement RuleBook `joint_break` (`jointBreakSolver.ts`, `matterPhysicsEngine.ts`, `useSceneStore.ts`, `Scene.tsx`, `Inspector.tsx`, `WizardStep1Condition.tsx`, `RuleEventModal.tsx`, `RuleBook.tsx`, `SceneGizmoOverlay.tsx`, `physicsTestScenes.ts`, `springAndJiggle.test.ts`)** :
  - Ajout de `jointBreakable`, `jointBreakForce`, `jointBreakShakeThreshold` et `jointBreakFallWithGravity` sur `ParentOffset` (`spring` & `physics_joint`), grâce de 80 ms au lancement Play, maintien sans recréation de corps Matter.js (`brokenJointDynamicIds`), coloration de contrainte (`jointStressRatios`) et déclencheur `joint_break` avec `eventPosition` exact au point de rupture + 5 nouveaux tests Vitest.

## [Phase 10.29] - 2026-11-18
### Ajouté & Amélioré
- **7-1 — Contraintes angulaires, 2e angle de freinage, angle de départ & ressort angulaire sur `physics_joint` (`types/index.ts`, `utils/physics/jointAngularSolver.ts`, `matterPhysicsEngine.ts`, `Inspector.tsx`, `SceneGizmoOverlay.tsx`)** :
  - Ajout de `jointEnableAngleLimits`, `jointMinAngle`, `jointMaxAngle`, `jointBrakeAngle` (zone de freinage progressif aux extrémités), `jointBrakeStrength`, `jointInitialAngleOffset`, `jointAngularStiffness` et `jointAngularDamping`.
  - Résolution pré-pas/post-pas par sous-pas dans `matterPhysicsEngine.ts` (rappel ressort, amortissement visqueux, décélération douce en zone ambre et clamp géométrique exact autour du pivot) avec gizmos dédiés (cône bleu, secteurs ambre, axe de repos et tige d'angle de départ).
- **7-2 — Placement direct du point d'attache sur le canvas & chaînes `A → B → C` (`parentingHelpers.ts`, `pivotHelpers.ts`, `useSceneStore.ts`, `Scene.tsx`, `App.tsx`, `Inspector.tsx`, `matterPhysicsEngine.ts`)** :
  - Ajout de `jointChildPivot` sur `ParentOffset` (prioritaire sur `state.pivot` et `entity.pivot`), élargissement de `sanitizePivot` à `[-4, 5]`, fonction `computeParentOffsetFromWorldPin` maintenant parent et enfant immobiles, bouton *« Placer le point d'attache sur la scène »* et poignée cyan glissable en direct en Mode Édition.
  - Liaison dynamique deux-voies `bodyA` ↔ `bodyB` dans `Matter.Constraint` lorsque le parent est dynamique, assurant des chaînes multi-maillons fluides.
- **Scène de test & Tests Vitest (`physicsTestScenes.ts`, `springAndJiggle.test.ts`)** : Enrichissement du preset `physics-joint-pendulum` et ajout des tests pour le solveur angulaire, le placement WYSIWYG du pin et la simulation de chaîne multi-maillons.

## [Phase 10.28] - 2026-11-17
### Ajouté & Corrigé
- **Visibilité d'entités sur scène (`types/index.ts`, `Scene.tsx`, `SceneHierarchyList.tsx`, `Inspector.tsx`, `SceneGizmoOverlay.tsx`)** : Ajout de `Entity.visible?: boolean` avec bascule œil dans l'Inspecteur et la liste Scène (filtrage canvas et gizmos).
- **Pot de peinture sur contours & Sélection discrète (`vectorDrawing.ts`, `DrawingCanvas.tsx`, `Scene.tsx`)** : Détection géométrique précise des bordures (`isPointOnPathStroke` / `findPathStrokeAtPoint`) pour recolorer les contours au clic du pot de peinture, et remplacement du contour bleu épais sur la sélection par un cadre englobant discret respectant la vraie couleur et épaisseur du tracé.
- **Correction définitive du scintillement curseur Chrome (`index.css`, `CursorContext.tsx`, `useEntityPointerInteraction.ts`, `Scene.tsx`, `DrawingCanvas.tsx`)** : Positionnement 60/120 FPS par `translate3d` direct hors React state, classe CSS globale `.atelier-cursor-hidden` à curseur PNG transparent 1×1 matériel et suppression des classes `cursor-pointer`/`cursor-grab` conflictuelles quand le curseur custom est actif.
- **Impulsion au Spawn (`RuleAction`, `matterPhysicsEngine.ts`, `ruleExecutionEngine.ts`, `SpawnLocationPicker.tsx`, `RuleActionModal.tsx`, `WizardStep3Actions.tsx`, `RuleActionSummaryBadge.tsx`)** : Paramètres `spawnImpulseSpeed` (`px/s`) et `spawnImpulseAngle` (`°`) avec boussole interactive et aperçu vectoriel au spawn.
- **Refonte Visualiseur de Spawn (`SpawnLocationPicker.tsx`, `Scene.tsx`, `App.tsx`, `useSceneStore.ts`, `RuleSlotEditModal.tsx`, `RuleCreationWizardModal.tsx`)** : Aperçu proportionnel fidèle avec entités et calques de scène visibles, bouton explicite **Snap Grille (OFF par défaut)**, glisser-déposer fluide et visée directe **« Placer sur la scène »** sur le canvas sans fermer/perdre l'éditeur de règle.
- **Correctif `physics_joint` pendulaire (`matterPhysicsEngine.ts`, `physicsTestScenes.ts`, `springAndJiggle.test.ts`)** : Rotation correcte du bras de levier local `pointB` et synchronisation `angleB` sur `Matter.Constraint`, suppression du double comptage de gravité (`netGRatio`) et calibration de l'amortissement pendulaire + tests de simulation associés.

## [Phase 10.27] - 2026-11-17
### Ajouté & Corrigé
- **Mode Dessin (`DrawingCanvas.tsx`, `DrawingColliderSection.tsx`, `DrawingPivotSection.tsx`, `DrawingCanvasColliderOverlay.tsx`, `DrawingCanvasPivotOverlay.tsx`)** :
  - Déplacement des panneaux *Collider* et *Pivot* sous *Palette du Projet & Épaisseur du Trait*.
  - Pivot masqué par défaut à l'ouverture de l'atelier (`showPivotPreview = false`).
  - Ajout du verrouillage indépendant (`isColliderLocked`, `isPivotLocked`) pour figer les manipulations canvas et saisies du collider/pivot pendant le dessin.
- **Gizmos (`SceneGizmoOverlay.tsx`)** : Retrait du texte `'box'`/`'circle'` sur les badges de hitboxes (conservation uniquement pour `Capteur`, `✕ OFF`, délégation parent et `👻`), synchro temps réel des positions draguées (`getActiveDragPositions()`) et ancrage exact des chaînes sur pivot parent décentré.
- **Rotation directe sur le canvas (`EntitySelectionOverlay.tsx`, `useEntityPointerInteraction.ts`, `CustomShape.tsx`, `Apple.tsx`, `Plant.tsx`, `useSceneStore.ts`)** : Poignée rotative supérieure avec cran `Shift` 15°, Undo snapshot et mise à jour WYSIWYG des enfants en orbite dans `updateStateProperties`.
- **Suivi continu en Drag 60 FPS (`matterPhysicsEngine.ts`, `useEntityPointerInteraction.ts`)** : Injection de `liveEntities` (`activeDragPositions`) dans `stepMatterPhysics` (`follow`, `look_at`, `move_to`, `flee`, `dragOverTargets`, `physics_joint`, `parentId`) et mise à jour continue parent→enfant en Édition pendant le glissement avant relâchement.
- **Chaînes Jiggle, `initialAngleOffset` & Calibration `physics_joint` (`types/index.ts`, `behaviorMetadata.tsx`, `JiggleBehaviorControls.tsx`, `springJiggleSolver.ts`, `matterPhysicsEngine.ts`, `Inspector.tsx`)** : Ancrage exact `getParentAnchorWorldPosition` sur pivot parent en Jiggle (`A→B→C`), paramètre *Angle de départ (hors repos)* permettant une oscillation dès le lancement Play, et application des réglages `springStiffness`, `springDamping` et `springGravity` (défaut `400 px/s²`) sur `physics_joint`.
- **Scènes de Test Jouables (`src/store/physicsTestScenes.ts`, `useSceneStore.ts`, `SettingsPanel.tsx`, `src/__tests__/springAndJiggle.test.ts`)** : 3 scènes chargeables en 1 clic dans les Paramètres (*Chaîne Jiggle 3 maillons*, *Joint Physique + Collisions Décor*, *Suivi Temps Réel Drag + Follow + LookAt*) avec tests unitaires associés.

## [Phase 10.26] - 2026-11-17
### Ajouté
- **Système Multi-Niveaux de Pivot WYSIWYG (`types/index.ts`, `utils/physics/pivotHelpers.ts`, `DrawingCanvasPivotOverlay.tsx`, `DrawingPivotSection.tsx`, `DrawingCanvas.tsx`, `FullScreenDrawingModal.tsx`, `CreateEntityModal.tsx`, `Inspector.tsx`, `CustomShape.tsx`, `parentingHelpers.ts`, `matterPhysicsEngine.ts`)** :
  - Placement visuel du point de pivot directement sur le canvas de l'Atelier de dessin (glisser-déposer du réticule ou clic direct, grille 3×3, X%/Y%, reset) et dans une carte dédiée de l'Inspecteur.
  - Résolution hiérarchique (`Jiggle pivotOverride > state.pivot > entity.pivot > { 0.5, 0.5 }`), support complet de `flipX` (`1 - x`), `transformOrigin` fidèle et recalage automatique des corps physiques Matter.js en rotation autour d'un pivot décentré.
- **Parenting & Follow Élastiques + Collisions Monde optionnelles (`ParentOffset`, `FollowBehaviorConfig`, `springJiggleSolver.ts`, `matterPhysicsEngine.ts`, `Inspector.tsx`, `MovementAndAIBehaviorControls.tsx`)** :
  - Modes d'attache `Rigide`, `Ressort / Damping élastique` (raideur, amortissement, laisse max, pesanteur locale) et `Joint Physique Matter.js` (`Matter.Constraint` à pivot pendulaire).
  - Option **« Collisions avec murs, sols & objets »** (`collideWithWorld`) permettant aux membres/objets attachés de réagir au décor et aux objets tiers tout en conservant le groupe négatif anti-auto-collision parent.
  - Option `Type de suivi : Ressort / Damping élastique` ajoutée sur le comportement `Follow`.
- **Nouveau Composant `Jiggle & Ressort Rotatif` (`JiggleBehaviorConfig`, `JiggleBehaviorControls.tsx`, `behaviorMetadata.tsx`, `AddBehaviorModal.tsx`, `BehaviorManager.tsx`)** :
  - Oscillation angulaire additive autour du pivot effectif réagissant à l'accélération (`inertia`), la gravité (`gravityPull`) et aux impacts (`collideWithWorld`), bornée à `±maxAngle`, avec déformation volumique optionnelle *MudBun* (`squashIntensity`) et surcharge locale de pivot (`pivotOverride`).
- **Gizmos `Ressorts, Pivots & Jiggle` & Tests Vitest (`SceneGizmoOverlay.tsx`, `gizmoHelpers.ts`, `src/__tests__/springAndJiggle.test.ts`)** :
  - Nouvelle catégorie de gizmo `springsAndJiggle` (ressorts zigzag, cercles de laisse, cônes `±maxAngle`, tiges pendulaires, flèches de pesanteur, réticules de pivot et badges Play) + tests unitaires dédiés.

## [Phase 10.25] - 2026-11-16
### Refactorisé
- **Lot E — Modularisation complète de `RuleBook.tsx` (`src/components/rulebook/*`)** :
  - Réduction de `src/components/RuleBook.tsx` de **10 877 lignes à 1 467 lignes (-86 %)** par extraction pure en 10 modules cohésifs :
    - `ruleBookTypes.ts` (254 L) : Contrats TypeScript partagés des modales d'édition et de l'assistant de création.
    - `RuleActionSummaryBadge.tsx` (501 L) : Badges visuels d'actions pour les vues Storyboard repliée et dépliée + utilitaires de résolution d'entité/état.
    - `RuleSlotEditModal.tsx` (297 L), `RuleSubjectTargetModal.tsx` (443 L), `RuleEventModal.tsx` (802 L), `RuleActionModal.tsx` (2 272 L) : Éditeurs directs de Sujet, Cible, Condition/Événement et Action avec fil d'Ariane 1-clic.
    - `RuleCreationWizardModal.tsx` (340 L), `WizardStep1Condition.tsx` (685 L), `WizardStep2Objects.tsx` (520 L), `WizardStep3Actions.tsx` (1 210 L) : Assistant séquentiel de création de règle en 3 étapes avec navigation 1-clic.

## [Phase 10.24] - 2026-11-16
### Refactorisé & Testé
- **Lot D + Vitest — Modularisation Store/Physique (`src/store/*`, `src/utils/physics/*`, `src/__tests__/*`)** :
  - **Lot D1 (`useSceneStore.ts` 4 908 → 3 747 L)** : Extraction vers `storeDefaults.ts` (248 L), `parentingHelpers.ts` (141 L), `collisionHelpers.ts` (142 L) et `ruleExecutionEngine.ts` (766 L) avec pont de store découplé et ré-exports rétrocompatibles complets.
  - **Lot D2 (`matterPhysicsEngine.ts` 3 144 → 2 626 L)** : Extraction vers `utils/physics/behaviorResolution.ts` (84 L), `lookAtSolver.ts` (170 L), `hierarchyPhysicsSync.ts` (54 L) et `colliderLayerPhysics.ts` (352 L) avec ré-exports rétrocompatibles complets.
  - **Tests unitaires Vitest (`npm test`)** : Mise en place de `vitest` et de 15 tests automatisés (`parentingAndRules.test.ts` + `physicsSolvers.test.ts`) validant cinématique parent-enfant, filtres & collisions, `LookAt` + `flipX`, tri topologique et calques colliders.

## [Phase 10.23] - 2026-11-16
### Refactorisé
- **Lot C — Extraction Timeline & Modularisation de `DrawingCanvas.tsx` (`components/timeline/*`, `components/drawing/*`)** :
  - Extraction du dock Flipbook et de la modale d'aperçu hors de `FullScreenDrawingModal.tsx` (936 → 578 lignes) vers `FlipbookTimelineDock.tsx` et `FlipbookPreviewModal.tsx`.
  - Extraction de 8 sous-composants UI et overlays depuis `DrawingCanvas.tsx` (3 457 → 1 996 lignes) vers `src/components/drawing/` (`DrawingCanvasTopBar`, `DrawingCanvasColliderOverlay`, `DrawingToolGrid`, `DrawingLayersSection`, `DrawingColliderSection`, `DrawingSelectionInspector`, `DrawingColorPaletteSection`, `DrawingGuidesAndOnionSection`) avec préservation intégrale des exports, du tracé sub-pixel et des raccourcis clavier.

## [Phase 10.22] - 2026-11-16
### Refactorisé & Ajusté
- **Gizmos désactivés par défaut en Mode Play (`gizmoHelpers.ts`, `useSceneStore.ts`)** : Passage de `DEFAULT_GIZMO_SETTINGS.categories` et du fallback de rétrocompatibilité de `'both'` à `'edit'` (actifs en Mode Édition uniquement par défaut).
- **Lot A — Hook unifié d'interaction pointeur (`hooks/useEntityPointerInteraction.ts`, `CustomShape.tsx`, `Apple.tsx`, `Plant.tsx`)** : Centralisation du drag, lancer physique, resize, délégation parent (`dragDelegationRegistry`), `ignorePointer`, détection pointeur/survol/clic et santé runtime dans un hook partagé ; `Apple.tsx` et `Plant.tsx` restent conservés discrètement pour rétrocompatibilité sans alourdir la maintenance.
- **Lot B — Modularisation de `BehaviorManager.tsx` (`components/behaviors/*`)** : Découpage de l'ancien fichier monolithique (4 030 lignes) en 7 modules dédiés (`behaviorMetadata.tsx`, `BehaviorSharedControls.tsx`, `HitboxColliderCard.tsx`, `AddBehaviorModal.tsx`, `PhysicsAndCoreBehaviorControls.tsx`, `MovementAndAIBehaviorControls.tsx`, `VisualAndSurvivalBehaviorControls.tsx`) à comportement strictement identique.

## [Phase 10.21] - 2026-11-16
### Ajouté & Amélioré
- **Carte Parenting pliable (`Inspector.tsx`)** : Ajout d'un bouton chevron sur la carte *Parenting & Attachement* affichant un résumé compact lorsque repliée.
- **Système unifié de Gizmos de scène & Paramètres dédiés (`types/index.ts`, `gizmoHelpers.ts`, `SettingsPanel.tsx`, `SceneGizmoOverlay.tsx`, `Scene.tsx`, `CustomShape.tsx`, `Apple.tsx`, `Plant.tsx`)** :
  - Ajout de la section accordéon *3. Gizmos & Debug Visuel* dans `SettingsPanel.tsx` avec interrupteur maître, présets rapides, filtre *Objet sélectionné uniquement*, et sélecteur 4 états (`Off | Édit | Play | Les 2`) par catégorie.
  - Centralisation du rendu SVG non-clippé dans `<SceneGizmoOverlay />` (`z-[45]`) pour 7 catégories : *Hitboxes*, *Calques Colliders*, *Hiérarchie & Pivots*, *LookAt / Cône d'angle / Orbite Pupille*, *Zones Marionnette*, *Zones IA* et *Vecteurs & Émetteurs*, avec flux debug temps réel `getGizmoRuntimeDebugData()`.
  - Synchronisation bidirectionnelle avec l'ancien interrupteur `showColliderDebugGizmos`.
- **Hitbox Modulaire : Modes Collider & Délégation Souris Parent (`types/index.ts`, `dragDelegationRegistry.ts`, `BehaviorManager.tsx`, `matterPhysicsEngine.ts`, `useSceneStore.ts`, `CustomShape.tsx`, `Apple.tsx`, `Plant.tsx`)** :
  - Ajout de `colliderMode` (`default` | `trigger_only` | `disabled`) ignoré proprement par Matter.js et les règles de collision lorsque désactivé.
  - Ajout de `pointerDelegation` (`self` | `parent` | `root_parent`) et `ignorePointer` (Mode Play uniquement) pour transférer clic, survol et drag des enfants vers le parent ou le parent final.
- **LookAt Flip Horizontal Contextuel & Cône Visuel (`types/index.ts`, `matterPhysicsEngine.ts`, `BehaviorManager.tsx`, `SceneGizmoOverlay.tsx`)** :
  - Ajout de `flipMode` (`none` | `flipX`), `facingDirection` (`right` | `left`) et `flipDeadzone` (`0..40 px`) avec hystérésis `lookAtFlipStates`, calcul du repos en cône `maxAngle` et support des racines sans collider (`!body`).
- **Temporisations étendues sur `interactive_puppet` (`types/index.ts`, `matterPhysicsEngine.ts`, `InteractivePuppetControls.tsx`, `BehaviorManager.tsx`)** :
  - Ajout de `hoverReturnDelay`, `swingReturnDelay`, `shakeHoldDuration` et `dragOverReturnDelay` dans le runtime Marionnette et ses sliders associés.
- **Documentation d'architecture durable (`docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/TODO.md`, `docs/PROJECT_STATE.md`, `docs/ROADMAP.md`)** : Formalisation des invariants Gizmos (ADR-002) et Hiérarchie/Hitbox (ADR-003).

## [Phase 10.20] - 2026-11-14
### Ajouté & Corrigé
- **Character Controller sur calques colliders & hauteur min. Fall/Land (`types/index.ts`, `matterPhysicsEngine.ts`, `BehaviorManager.tsx`)** : Ajout du suivi `keyboardMoveInput`, grâce de contact sol (`75 ms`) et de maintien marche (`80 ms`), assouplissement des contacts sur segments (`normalY > 0.38`), et curseur `minFallHeight` (`0–160 px`, défaut `20 px`) mesurant le dénivelé depuis `peakAirY` avant de passer en état `fall` ou `land`.
- **Grille & Snap en mode dessin de calque (`Scene.tsx`)** : Extension du snap aux outils `pencil`, `lasso_fill` et au déplacement `select`, visibilité renforcée de la grille avec points d'intersection et réticule magnétique sous le curseur.
- **Protection touche Espace en Mode Play (`App.tsx`)** : Blocage de prise de focus sur les boutons flottants d'en-tête et défocus automatique si `Espace` est pressé en Mode Play.
- **Presets Sound Studio (`types/index.ts`, `audioEditor.ts`, `SoundRecorderModal.tsx`)** : Nouveau filtre `bandpass`, plage delay dès `0,012 s` et 10 presets FX instantanés conservant trim/fade/ADSR.
- **Éditeur d'Événement complet dans le RuleBook (`RuleBook.tsx`)** : Accès aux 10 catégories de déclencheurs, sélecteur de touche clavier et panneau `config_event_params` directement lors du clic sur l'événement d'une règle existante.

## [Phase 10.19] - 2026-11-14
### Ajouté & Corrigé
- **Conservation des règles modifiées/créées en Play (`useSceneStore.ts`)** : Retrait de la capture/restauration `snapshotRules` dans `setAppMode` et `resetScene` pour préserver les créations et modifications de règles effectuées pendant les tests Play.
- **Inspecteur sans préfixe « État » (`Inspector.tsx`, `BehaviorManager.tsx`)** : Affichage direct du nom des états sur les cartes et les listes déroulantes associées.
- **Auto-Save brouillon local Option A (`types/index.ts`, `localStorageDB.ts`, `useSceneStore.ts`, `SettingsPanel.tsx`, `ProjectSlotsModal.tsx`, `App.tsx`)** : Persistance asynchrone dans `kv_store` IndexedDB (`autosave_draft`) après `2,5 s` d'inactivité en mode Édition uniquement, désactivable dans les Paramètres, bandeau de récupération au chargement et restauration/suppression en un clic dans `ProjectSlotsModal`.
- **Poids de chaque projet dans les sauvegardes (`types/index.ts`, `useSceneStore.ts`, `ProjectSlotsModal.tsx`)** : Stockage et affichage mémoïsé (`sizeBytes` en `Ko`/`Mo`) par slot et pour le projet courant.
- **Lancer physique fluide sans freeze de 120 ms (`CustomShape.tsx`, `Apple.tsx`, `Plant.tsx`)** : Découplage strict entre synchronisation visuelle immédiate (`isDraggingRef = false` dans `handleDragEnd`) et protection anti-clic/anti-survol post-drag (`lastDragEndTimeRef`), historique d'échantillonnage porté à 12 points pour écrans haute fréquence et throttling `16 ms` de `evaluateRulesWithTemp` durant le drag.
- **État « Atterrissage (Land) » du Character Controller (`types/index.ts`, `matterPhysicsEngine.ts`, `BehaviorManager.tsx`)** : Nouveaux champs `landStateId` et `landDuration` (`0,05–0,60 s`), suivi `controllerAirStates` avec seuil minimal en vol (`0,04 s`), priorité entre chute et repos/marche et annulation instantanée au resaut.

## [Phase 10.18] - 2026-11-14
### Ajouté & Unifié
- **Moteur Vectoriel & Mode Dessin Unifié (`utils/vectorDrawing.ts`, `utils/floodFill.ts`, `DrawingCanvas.tsx`, `DrawingToolsPanel.tsx`, `Scene.tsx`, `useSceneStore.ts`)** :
  - Extraction des utilitaires géométriques et d'effacement (`erasePathsAtPoint`, `eraseWholeStrokesAtPoint`, `translatePath`, `resizeShapeToRect`) dans un module partagé avec support complet du nouvel outil `circle` et `line` dans les deux ateliers.
  - Paramétrage des bornes du pot de peinture hybride (`applyBucketFill`, `floodFillRegion`) pour fonctionner autant en `200×200` (entités et anciens calques) qu'en espace monde sur les calques de décor/colliders.
  - Harmonisation totale des 10 outils, barre supérieure *Annuler / Rétablir / Vider*, grille/snap, palettes simultanées Contour (`Sans trait`) & Remplissage (`Transparent`), et épaisseurs rapides `[2, 4, 8, 12, 20, 32]` entre états d'entité et calques de scène.
  - Protection du raccourci `Cmd/Ctrl+D` lors de l'édition d'un calque pour dupliquer les tracés sélectionnés plutôt que l'entité parente, et snapshot Undo unique sur les déplacements, redimensionnements et traits de gomme continus.
- **Unification Création / Édition d'Entités (`CreateEntityModal.tsx`, `FullScreenDrawingModal.tsx`, `useSceneStore.ts`)** :
  - `CreateEntityModal` délègue désormais intégralement à `FullScreenDrawingModal` (`mode="create"`), garantissant exactement la même interface, la couleur noire par défaut et la sauvegarde directe des frames/FPS/mode de boucle dès la création.
- **Timeline Easy • Frame par Frame (`FullScreenDrawingModal.tsx`)** :
  - Nouveau dock de timeline ergonomique avec commandes de transport complètes, raccourcis `Alt+←` / `Alt+→`, présélections FPS (`4 / 8 / 12 / 24`), sélecteur segmenté (`Boucle`, `Aller-retour`, `1×`), bascule `Pelure`, actions rapides `Dupliquer` / `Vide` et barre de frames auto-défilante.

## [Phase 10.17] - 2026-11-14
### Ajouté
- **Mini-Timeline Flipbook par État (`types/index.ts`, `DrawingCanvas.tsx`, `FullScreenDrawingModal.tsx`, `Inspector.tsx`, `CustomShape.tsx`)** : Ajout des frames d'animation (`frames`, `frameRate`, `animationLoop`), barre timeline complète dans l'atelier plein écran (*Aperçu Play/Pause*, *FPS*, *Boucle / Aller-retour / Une fois*, *Dupliquer*, *+ Vide*, réordonnancement, pelure d'oignon automatique de la frame précédente), préservation des outils lors du changement de frame via `frameSyncKey`, badge compteur sur les cartes d'états et lecture animée en Mode Play.
- **Character Controller à États Visuels & Garde-fou (`types/index.ts`, `matterPhysicsEngine.ts`, `BehaviorManager.tsx`, `Scene.tsx`)** : Liaison des états *Repos*, *Marche*, *Saut* et *Chute* sur `keyboard_control` avec garde-fou strict empêchant d'écraser tout état externe (ex. *Blessé*, *Mort*).
- **Composant Modulaire `Santé & Dégâts` (`health`) (`types/index.ts`, `matterPhysicsEngine.ts`, `BehaviorManager.tsx`, `CustomShape.tsx`, `Apple.tsx`, `Plant.tsx`)** : Gestion autonome des PV, détection de danger par `#tag` sur entités et calques colliders, invincibilité temporisée avec clignotement, recul physique, état *Blessé* coopératif avec retour automatique, affichage des cœurs/jauge en jeu et action à 0 PV.

## [Phase 10.16] - 2026-11-14
### Ajouté & Corrigé
- **Sous-stepping Matter.js (`matterPhysicsEngine.ts`)** : Découpage automatique des pas physiques dépassant `16.666 ms` pour éliminer l'avertissement `Matter.Engine.update: delta argument is recommended to be less than or equal to 16.667 ms.`
- **Stockage local IndexedDB & Quota extensible (`localStorageDB.ts`, `useSceneStore.ts`, `ProjectSlotsModal.tsx`)** : Remplacement du plafond ~5 Mo de `localStorage` par IndexedDB 100 % local sur la machine de l'utilisateur avec migration automatique, quota configurable (`50 Mo` par défaut, extensible `100 / 250 / 500 Mo / 1 Go / Illimité`), jauge d'utilisation et proposition interactive d'augmentation ou de suppression lors du dépassement.
- **Undo / Redo accessibles en haut de l'Atelier & Raccourcis Studio (`DrawingCanvas.tsx`, `DrawingToolsPanel.tsx`, `useSceneStore.ts`, `App.tsx`)** : Ajout des boutons Annuler / Rétablir en barre supérieure sans scroll, pile Undo/Redo de scène (`35` états), et raccourcis globaux `Cmd/Ctrl+S`, `Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z` / `Cmd+Y`, `Cmd/Ctrl+D`, `Cmd/Ctrl+P` / `Cmd/Ctrl+Entrée` (sans `Espace`), `Suppr` et `Échap`.
- **Sortie auto du mode dessin de calque (`App.tsx`, `useSceneStore.ts`)** : Validation et désélection automatique du calque au clic extérieur, changement d'onglet, passage en Play, sélection d'entité ou perte de focus fenêtre.
- **Sauts limités dans Contrôles Joueur (`types/index.ts`, `matterPhysicsEngine.ts`, `BehaviorManager.tsx`)** : Nouveau paramètre `maxJumps` (défaut `1`) avec détection de contact au sol fiable et déclenchement sur front montant pour double saut / multi-sauts paramétrables.
- **Inspecteur & Poignées de Resize (`Inspector.tsx`, `CustomShape.tsx`, `Apple.tsx`, `Plant.tsx`)** : Suppression du point bleu pulsant sur les cartes d'état sélectionnées et restauration des poignées de redimensionnement sur canvas (`pointer-events-auto` + `touchAction: 'none'`).
- **Particules dessinées multiples & Z-index éditeur (`FullScreenDrawingModal.tsx`, `ParticleEditorModal.tsx`, `particleSystem.ts`, `BehaviorManager.tsx`, `RuleBook.tsx`)** : Élévation du z-index de `FullScreenDrawingModal` (`z-[10050]`) pour qu'il s'ouvre au-dessus de l'éditeur de particules, sélection multiple numérotée (`#1`, `#2`, …) et modes `Aléatoire`, `Séquence` ou `Animation sur durée de vie`.
- **Nouvelle Action Storyboard `Déplacer de X px` (`move_entity`) (`types/index.ts`, `matterPhysicsEngine.ts`, `useSceneStore.ts`, `RuleBook.tsx`)** : Déplacement instantané ou par impulsion physique d'une entité (Sujet, Cible, Dernier créé, `#Tag`, Type) de `X` px selon une direction cardinale, un angle, le sens du regard, ou vers/à l'opposé d'une entité de référence.

## [Phase 10.15] - 2026-11-13
### Corrigé
- **Correction définitive des boucles Collision Enter / Exit & Auto-Remise pendant le Drag (`matterPhysicsEngine.ts` / `useSceneStore.ts` / `CustomShape.tsx` / `Apple.tsx` / `Plant.tsx`)** :
  - **Registre synchrone `activeDragPositions` partagé (Drag vs boucle 60 FPS)** : Enregistrement temps réel de la position courante de tout objet déplacé à la souris (`handleDragStart` / `handleDrag` / `handleDragEnd`), fusionné systématiquement dans `evaluateRulesWithTemp` (collisions Entité↔Entité, Calques Colliders, Proximité, Bords) et respecté dans `stepMatterPhysics` (corps maintenu à la position exacte du curseur sans écrasement par l'ancien transform) avec garde contre les `useEffect` de réalignement Framer Motion pendant le drag.
  - **Protection contre les `collisionEnd` fantômes lors d'un changement de corps Matter.js (`rebuildingBodyIds`)** : Lorsqu'un changement d'état modifie la forme ou la taille du collider, l'ancien corps Matter.js est détruit puis remplacé ; `collisionEnd` ignore désormais les événements provenant d'un corps en reconstruction ou obsolète afin de ne jamais effacer un contact physique actif.
  - **Cooldown anti-rebond sur l'auto-remise (`120 ms`)** : L'action `autoRevert` dans `handleCollisionPair` bénéficie d'un cooldown anti-rebond évitant toute oscillation rapide autour du seuil d'hystérésis.

## [Phase 10.14] - 2026-11-13
### Ajouté & Corrigé
- **Correction des déclenchements multiples au clic & réentrance (`useSceneStore.ts` / `CustomShape.tsx` / `Apple.tsx` / `Plant.tsx`)** :
  - Séparation stricte des phases `click`, `down` (`mouse_down`) et `up` (`mouse_up`) dans `triggerPointerEvent` avec clé de cooldown canonique (`40ms`) empêchant un clic simple de déclencher simultanément les règles `down` et `click` (fin des doubles créations d'objet au clic).
  - Déduplication `pointerup` / `window.pointerup` (`upHandledForPointerRef`) sur les entités interactives et suppression des appels alias redondants.
  - Suppression du repli `'enter'` dans `triggerDragRelease` (limité strictement à `collision_release`) et garde anti-réentrance `isEvaluatingRules` empêchant `spawnEntity` / `duplicateEntity` de ré-évaluer prématurément les règles au milieu d'une boucle d'actions.
- **Collision Entrée / Sortie sans boucle (Option B — Hystérésis & 1× par paire) (`useSceneStore.ts` / `matterPhysicsEngine.ts` / `RuleBook.tsx`)** :
  - Hystérésis géométrique de séparation configurable (`collisionExitMargin`, `10 px` par défaut) appliquée aux paires entité-entité et aux calques colliders dès qu'un contact est actif, plus pontage `activeEntityContactPairs` garantissant qu'une règle `Exit` se verrouille même si une règle `Enter` rétrécit l'entité dans la même frame.
  - Option **« 1× seule fois par paire »** (`collisionTriggerOnce` réinitialisée au Stop), seuil anti-scintillement sur place porté à `< 10 px` et cooldown anti-rebond sur `Exit` (`120 ms`), configurables directement dans les cartes du `RuleBook`, l'assistant et la modale d'événement.
- **Sound Studio Pro : Réverbe, Écho, Filtre, Drive, Inversion, Normalisation & Queue préservée (`audioEditor.ts` / `SoundRecorderModal.tsx`)** :
  - Ajout d'une Réverbe stéréo synthétique à convolution (`ConvolverNode` avec Mix, Decay `0.2–3.5s`, Damping/Chaleur), d'un Écho/Delay avec feedback (`0–85%`), d'un Filtre tonalité (`Passe-Bas` / `Passe-Haut` + fréquence), d'une Saturation douce (`WaveShaperNode`), de l'inversion du segment (`Inverser`) et de la normalisation automatique du pic (`Normaliser`).
  - Calcul dynamique de la durée de queue (`computeEffectTailDuration`) préservée intégralement sans coupure ni en écoute live (`setTimeout` sur durée totale) ni à l'encodage WAV `OfflineAudioContext` (avec fondu anti-clic de 35ms).
- **Colliders Rectangle / Cercle Manuels & Automatique, Partage et Override par État (`types/index.ts` / `collider.ts` / `DrawingCanvas.tsx` / `FullScreenDrawingModal.tsx` / `CreateEntityModal.tsx` / `Inspector.tsx`)** :
  - Éditeur vectoriel interactif dans `DrawingCanvas` permettant de basculer entre mode `Automatique (dessin)` et `Manuel`, choisir Rectangle, Cercle ou Polyligne, déplacer/redimensionner à la souris (poignées de coin / rayon) ou au pixel près, ou recaler sur le dessin (*« Caler »*).
  - Support du partage inter-états (`sharedCollider`) avec possibilité de **Surcharger / Override** localement sur n'importe quel état (`overrideCollider`, en mode automatique ou manuel) depuis le panneau latéral de l'Atelier de dessin et l'Inspecteur.

## [Phase 10.13] - 2026-11-13
### Ajouté & Corrigé
- **Calibrage Physique Matter.js & Roulement sur Calques Colliders (`matterPhysicsEngine.ts` / `BehaviorManager.tsx`)** :
  - Suppression de l'inversion erronée de friction (`1 - friction`) sur les entités et les calques colliders : l'adhérence (`0 = glace`, `1 = gomme`) permet désormais aux balles circulaires de rouler naturellement sur les pentes et sols tracés.
  - Ajout de chanfreins (`chamfer`) sur les segments de polylignes des calques colliders pour éviter les blocages aux jonctions de segments, et synchronisation dynamique à chaud de `friction`, `frictionStatic`, `frictionAir` et `mass`.
  - Élargissement des plages de curseurs dans `BehaviorManager.tsx` (`Gravité -2000..2000`, `Masse 0.1..50`, `Adhérence 0..1`, `Rebond 0..1.2`) + ajout du paramètre **Résistance de l'air (`frictionAir` `0..0.25`)**.
- **Sound Studio Enrichi (`SoundRecorderModal.tsx` / `audioEditor.ts`)** :
  - Décodage Web Audio (`decodeAudioData`), forme d'onde interactive sur `<canvas>` avec poignées déplaçables, **Découpe (Trim)** début/fin, **Fade In / Fade Out**, **Enveloppe ADSR** (*Attack, Decay, Sustain, Release*), **Gain** et **Vitesse / Pitch** avec courbe d'enveloppe superposée en temps réel.
  - Aperçu fidèle via `AudioBufferSourceNode` + `GainNode` et encodage hors-ligne `OfflineAudioContext` vers WAV 16-bit PCM tout en conservant `rawDataUrl` et `editParams` pour permettre la réédition non-destructive depuis *"Mes Sons"*.
- **Nommage du fichier à l'Export (`SettingsPanel.tsx`)** :
  - Fenêtre modale dédiée permettant de nommer librement le fichier `.json` avant téléchargement lors de l'export de projet ou de pack de curseurs.
- **Duplication d'État (`useSceneStore.ts` / `Inspector.tsx`)** :
  - Action `duplicateStateInEntity` clonant tracés, calques, échelle, rotation, collider et `behaviorOverrides`, accessible via un bouton dédié sur chaque carte d'état dans l'Inspecteur.
- **Correction Opacité des Calques de Dessin (`CreateEntityModal.tsx` / `CustomShape.tsx` / `EntityMiniPreview.tsx` / `Inspector.tsx` / `DrawingToolsPanel.tsx`)** :
  - Conservation complète de `drawingLayers` à la création d'entité (`onLayersChange`), rendu respectant `layer.opacity` et `layer.visible` sur le canvas principal et dans les aperçus miniatures sans fuite entre états, et ajout d'un curseur d'opacité dans `DrawingToolsPanel.tsx` pour les calques de décor/colliders.
- **Nouveau Comportement `Fuir (Flee)` (`matterPhysicsEngine.ts` / `BehaviorManager.tsx`)** :
  - Comportement autonome configurable s'éloignant de la souris, d'une entité, du type ou du `#tag` le plus proche dans un rayon de détection donné (`0 = fuite permanente`), avec mode `2D libre` ou `Horizontal`, accélération, damping et `Flip horizontal`.
- **Éditeur & Testeur Interactif de Particules (`ParticleEditorModal.tsx`)** :
  - Atelier visuel temps réel 60 FPS partageant exactement le moteur `particleSystem.ts` (`createParticlePool`), avec scène de test cliquable/glissable, thèmes de fond (*Nuit / Grille / Clair*), mode auto ou salve, 6 présets rapides, dessin de particules personnalisées et intégration directe dans `BehaviorManager` (`particle_emitter`) et `RuleBook` (`emit_particles`).

## [Phase 10.12] - 2026-11-13
### Ajouté & Corrigé
- **Écran d'accueil au démarrage (`Scene.tsx` / `App.tsx`)** :
  - L'écran d'accueil centré sur la création de la première entité s'affiche désormais immédiatement au démarrage lorsque le projet est vide (sans ouverture forcée du modal).
  - Masquage temporaire des boutons de lancement de la scène démo sur les écrans d'accueil et catalogues vides.
- **Calques Colliders de Décor précis avec `#Tags` intégrés (`SceneLayer` role `'collider'`)** :
  - Ajout d'un groupe natif *« Colliders de Décor (Murs / Sols) »* dans `SceneLayerManager.tsx` et d'une section dédiée dans `DrawingToolsPanel.tsx` : tags de détection (`#sol`, `#mur`, `#lave`…), mode Obstacle Solide vs Capteur/Trigger traversable, visibilité en mode Play, adhérence et rebond.
  - Génération de corps statiques Matter.js fidèles aux tracés dans `matterPhysicsEngine.ts` (rectangles, cercles, lignes et polylignes libres décimées en capsules segmentées `Body.create({ parts })`, sans englobant rectangulaire grossier) et détection segment-par-segment (`checkEntityAgainstColliderLayer`) prise en compte dans les déclencheurs `on_collision` par `#Tag` ou `🌐 Tous les objets` avec position exacte d'impact.
- **Rendu 100 % WYSIWYG des Calques en coordonnées Monde (`coordinateSpace: 'world'`)** :
  - Suppression de l'étirement `viewBox="0 0 200 200" preserveAspectRatio="none"` sur `renderLayerSvg` et `DirectCanvasDrawingOverlay` : les nouveaux calques utilisent un repère exact `1 unité SVG = 1 pixel CSS` sans aucune déformation selon le ratio du canvas ou la largeur des panneaux latéraux (préparé pour le futur déplacement de caméra), tout en conservant une rétrocompatibilité pour d'éventuels anciens calques `legacy_200`.
- **Épuration de l'interface de dessin sur calque** :
  - Suppression du badge flottant *« Dessin Direct / Terminer »* sur le canvas ainsi que du bandeau d'en-tête *« Fermer »* dans `DrawingToolsPanel.tsx` ; la sélection/désélection directe du calque dans la pile suffit.
- **Paramètres d'Accélération & Damping / Inertie sur tous les comportements de mouvement** :
  - Ajout des curseurs **Accélération (Réactivité)** et **Inertie / Glisse (Damping)** dans `BehaviorManager.tsx` et application physique douce axe par axe (`approachAxisVelocity`) dans `matterPhysicsEngine.ts` pour `constant_velocity`, `keyboard_control`, `patrol`, `wandering`, `move_to` et `follow`.
- **Correction de la boucle/scintillement en Collision + Changement d'état + Auto-remise / Exit** :
  - Ajout de l'option **« Collider commun entre les états »** (`sharedCollider` + `colliderReferenceStateId`) dans l'Inspecteur (`Inspector.tsx`) et `collider.ts` pour verrouiller la géométrie de collision d'une entité même lorsque l'apparence change d'état.
  - Ajout d'un garde anti-scintillement dans `useSceneStore.ts` (`lastOverlapPosA` / `lastOverlapPosB` dans `handleCollisionPair`) : si un changement d'état modifie le collider en place (`déplacement < 2.5px`) et provoque une micro-perte de chevauchement instantanée, le contact reste maintenu sans déclencher de faux événement `Exit` ni d'auto-remise en boucle.
  - Suppression du double/triple appel à `evaluateRules()` par frame entre `App.tsx` et `Scene.tsx`.

## [Phase 10.11] - 2026-11-12
### Corrigé & Ajouté
- **Mode `🌐 Tous les objets` (`SelectionMode = 'any'`) & Sujet explicite sur les Bords de Scène** :
  - Ajout du mode de sélection `'any'` (*« 🌐 Tous les objets »*) dans `src/types/index.ts`, `useSceneStore.ts` (`matchesEntityFilter`) et `RuleBook.tsx` (onglet dédié dans l'assistant de création, la modale d'édition, le filtrage et l'affichage sur les cartes du Storyboard) pour les déclencheurs Sujet et Cible (collisions, proximité, bords, etc.).
  - Retrait de `'boundary'` de `isGlobalTrigger` dans `RuleBook.tsx` : les règles « Toucher le bord » conservent ou permettent désormais de choisir explicitement un Sujet précis (par Type, `#Tag`, Instance ou `🌐 Tous objets`), tout en initialisant par défaut `subjectMode: 'any'` lorsqu'on passe par l'entrée rapide *Événement Global → Bord de Scène*.
- **Détection exacte des Bords de Scène & Adaptation dynamique au redimensionnement du Canvas** :
  - Remplacement de la détection sur boîte fixe `256×256` (+ marge `15px`) par les limites réelles du collider (`getEntityWorldColliderBounds` dans `useSceneStore.ts` avec tolérance de `2px`, et `body.bounds` dans `matterPhysicsEngine.ts` pour `boundary_behavior` : rebond sensor, wrap, clamp).
  - Mesure des dimensions internes exactes du canvas (`clientWidth` / `clientHeight`) via `ResizeObserver`, `window.resize`, et resynchronisation immédiate à chaque frame dans la boucle 60 FPS de `Scene.tsx` (y compris pendant les transitions CSS et l'extension des murs statiques Matter.js).

## [Phase 10.10] - 2026-11-12
### Corrigé (Audit Lot 1)
- **Édition complète des Modèles (Archétypes) sans instance sur le Canvas** :
  - Correction du helper `findTargetEntityOrArchetype` dans `useSceneStore.ts` (recherche par `a.id` en plus de `a.type`) et prise en charge de `updateEntityState` sur les modèles hors scène : il est désormais possible d'attribuer des comportements, overrides par état, tags, états et dessins directement depuis le catalogue `EntityGallery` même lorsqu'aucune instance n'est posée sur la scène (badge *« Modèle (hors scène) »* dans `Inspector` et surbrillance active dans le catalogue).
- **Alignement strict des Colliders avec Scale & Flip horizontal (`flipX`)** :
  - Correction dans `collider.ts`, `matterPhysicsEngine.ts`, `useSceneStore.ts`, `Apple.tsx` et `Plant.tsx` : calcul centralisé `getEntityWorldColliderBounds` tenant compte du `scale` (transform centré DOM) et du miroir horizontal `flipX`, préservation de la vélocité lors des changements d'offset ou de reconstruction du corps Matter.js, et correction de la conservation de vélocité orthogonale en pause de patrouille.
- **Nettoyage complet du cycle Play/Stop & Évaluation des Règles** :
  - Ajout de `clearPlayRuntimeState()` à l'arrêt du mode Play (annulation de tous les timers `setTimeout` de délai en attente, purge des cooldowns, `preCollisionStates`, `preEventAutoRevertStates`, contacts de collision et `lastSpawnedEntityId`).
  - Nettoyage automatique de `activePhysicsCollisionPairs` et `activePhysicsCollisionContacts` sur événement `collisionEnd` de Matter.js.
  - Suppression d'un blocage prématuré (`collisionRules.length === 0`) empêchant l'évaluation d'autres règles dépendantes dans `evaluateRulesWithTemp`, et ajout d'un garde différentiel sur `activeCollisions`.
- **Dimensionnement dynamique de la Scène (`sceneBounds`)** :
  - Suivi en temps réel du conteneur `<Scene />` via `ResizeObserver` (`setSceneBounds`), utilisé à la place des dimensions figées `800x500` dans les bordures (`boundary`), le spawn aléatoire (`spawn_entity`) et le sélecteur visuel `SpawnLocationPicker`.
- **Calques verrouillés & Palette sur Dessin Direct (`DirectCanvasDrawingOverlay`)** :
  - Propagation de `strokeColorId`/`fillColorId` pour les tracés directs sur canvas et respect strict du verrouillage de calque (`layer.locked`).
- **Seuil Clic vs Drag unifié** :
  - Harmonisation du seuil de détection clic vs glisser-déposer sur les composants `CustomShape`, `Apple` et `Plant`.

### Ajouté & Amélioré (Lot 2)
- **Position exacte d'événement (`eventPosition`) pour Spawn & Particules** :
  - Capture des coordonnées exactes de collision (`getCollisionContactPoint` / `getPhysicsCollisionContact`) ou d'interaction souris (`getSceneEventPosition`) et propagation dans la séquence d'actions.
  - Nouveaux modes de position dans `SpawnLocationPicker` (`at_event_point`, `offset_event_point` via le bouton *"Point exact (Collision / Clic)"*) et nouvelle origine `"Point exact"` (ainsi que `Par Type` et `Par Tag`) pour l'action `emit_particles` du `RuleBook`.
- **Restauration complète du choix de l'État initial au Spawn (`spawnInitialStateId`)** :
  - Ajout d'un bandeau sélecteur visuel *"État initial à l'apparition"* dans `SpawnLocationPicker` (avec aperçus `<EntityMiniPreview />`), restauration de l'étape `choose_spawn_state` dans le flux d'édition du `RuleBook` et affichage de l'état initial sur les cartes du Storyboard.
- **Ciblage par `#Tag` et par `Instance précise` sur les Déclencheurs** :
  - Ajout du sélecteur `Par Type | Par #Tag | Instance précise` pour le Sujet et la Cible dans l'assistant de création et la modale d'édition du `RuleBook`, avec affichage dédié sur les cartes du Storyboard.
- **Particules Dessinées à la Main (`CustomParticlePreset`)** :
  - Nouveau registre `customParticles` dans `useSceneStore` (persistance, import/export projet, CRUD complet) et cache sprite canvas `Path2D` haute netteté (`96x96`) dans `particleSystem.ts`.
  - Intégration directe de la galerie de particules dessinées et du modal `<FullScreenDrawingModal />` (dessin libre, édition, suppression, et option `useParticleTint` pour colorer dynamiquement ou conserver les couleurs d'origine) à la fois dans `BehaviorManager` (`particle_emitter`) et dans le `RuleBook` (`emit_particles`).

## [Phase 10.9] - 2026-11-12
### Ajouté & Amélioré
- **Action `spawn_entity` : Choix de l'objet de référence & Copie de taille (`match_reference`)** :
  - Ajout dans `SpawnLocationPicker` d'une section dédiée **"Objet de référence"** permettant de baser le positionnement direct (`at_*`) ou relatif (`offset_*`) sur : *Sujet de la règle*, *Cible de la collision*, *Entité précise de la scène*, *Type d'objet*, *Tag (`#tag`)* ou *Dernier objet créé*.
  - Ajout d'un mode de taille **"Même taille que la référence (`match_reference`)"** alignant automatiquement les dimensions de l'objet créé sur celles de son référent.
  - Résolution centralisée dans `useSceneStore` (`resolveEntityReference`) et prévisualisation complète dans les cartes du `RuleBook`.
- **Comportement `keyboard_control` : Restrictions d'axes & Activation du saut** :
  - Ajout de trois interrupteurs empilés style Unity dans `BehaviorManager` : **Mouvement horizontal (Gauche / Droite)** (`allowHorizontal`), **Mouvement vertical (Haut / Bas)** (`allowVertical`, mode Top-Down) et **Autoriser le saut** (`allowJump`, mode Plateforme).
  - Application stricte dans `matterPhysicsEngine.ts` (y compris neutralisation de l'impulsion de saut et de la vitesse verticale si désactivée).
- **Parenting d'Entités & Détachement Dynamique en Cours de Jeu** :
  - Ajout du lien hiérarchique (`parentId`, `parentOffset` avec `x`, `y`, `rotationOffset`, `inheritRotation`, `inheritFlip`) sur le modèle `Entity`.
  - **Synchronisation en Mode Édition (WYSIWYG)** : déplacer un parent déplace automatiquement ses enfants ; déplacer un enfant met à jour son offset relatif.
  - **Simulation Physique Matter.js** : résolution topologique parent → enfant à 60 FPS avec positionnement relatif pivoté autour du centre du parent, héritage de rotation et du retournement (`flipX`), et attribution d'un `collisionFilter.group` négatif partagé par famille (racine) pour empêcher les collisions internes entre un parent et ses enfants attachés tout en conservant leurs collisions avec le monde extérieur.
  - **Détachement sécurisé** : suppression d'un parent libère proprement ses enfants sans les détruire ; séparation dynamique en Mode Play via deux nouvelles actions dans le `RuleBook` (*Attacher à un Parent* `attach_to_parent` et *Détacher du Parent* `detach_parent`, avec options *Conserver les coordonnées actuelles* ou offset manuel).
  - **Interface Inspecteur & Hiérarchie** : bloc dédié *"Parenting & Attachement"* empilé dans `Inspector.tsx` et indentation visuelle avec badge `Link2` dans `SceneHierarchyList.tsx`.
- **Système de Particules 2D Léger (Canvas Poolé Sans Surcharge DOM/Physique)** :
  - Nouveau moteur `src/utils/particleSystem.ts` à pool fixe (`MAX_PARTICLES = 280` particules maximum simultanées), aucune création de nœud DOM ni de corps physique Matter.js.
  - Calque `<ParticleCanvasOverlay />` (`ResizeObserver` + haute densité DPI) monté uniquement en Mode Play (`active={isPlayMode}`).
  - **Composant continu `particle_emitter`** dans `BehaviorManager.tsx` (catégorie *Effets Visuels & Particules*) : émission continue personnalisable (fréquence/s, quantité/salve, forme cercle/carré/losange/étoile, direction, dispersion angulaire, vitesse, gravité, durée de vie, taille début/fin, couleurs début/fin).
  - **Action ponctuelle `emit_particles`** dans le `RuleBook` (Wizard & Modale d'action) avec 5 présets rapides (*Explosion*, *Étincelles*, *Fumée*, *Pluie d'étoiles*, *Confettis*) et sélection de l'origine (*Sujet*, *Cible*, *Dernier objet créé*, *Type*, *Tag*).

## [Phase 10.8] - 2026-11-12
### Corrigé & Ajouté
- **Option "Flip horizontal (Sens du déplacement)" (`flipOnMove` / `flipInvert`)** :
  - Ajout de l'option dans tous les comportements de déplacement (`keyboard_control`, `patrol`, `wandering`, `move_to`, `follow`, `constant_velocity`) avec choix du sens du dessin d'origine (*Regarde vers la droite* ou *Regarde vers la gauche*).
  - Retournement visuel `scaleX(-1)` appliqué uniquement au contenu graphique de l'entité (sans inverser ni le collider ni les libellés).
- **Correction des objets sans composant Physique (`isSensor: true` par défaut)** :
  - Correction critique dans `matterPhysicsEngine.ts` : une entité sans composant `physics` est désormais strictement configurée en tant que capteur non-bloquant (`isSensor: true`).
  - Les objets dépourvus du composant Physique ne bloquent ni ne repoussent plus les autres entités tout en continuant de déclencher les règles de collision. Seul le composant `physics` avec `Collider Solide` activé rend l'objet matériellement solide.
  - Ajout du rebond capteur sur les bords de scène lorsqu'un comportement `boundary_behavior` (mode `bounce`) est utilisé sans composant `physics`.
- **Correction définitive du "Look At" (Élimination des tours complets inutiles)** :
  - Implémentation de la fonction `shortestAngleDiffRad` par modulo euclidien strict dans `[-π, +π]` avec accumulation angulaire continue (`body.angle + diff`) sans saut de discontinuité autour de `±180°`.
  - Désactivation de l'interpolation spring Framer Motion sur la rotation en Mode Play (`transition={{ duration: 0 }}`) dans `CustomShape.tsx` et `Apple.tsx` pour supprimer l'effet de rotation inverse de 350° au franchissement de ±180°.
  - Prise en charge de la synchronisation de rotation pour les entités statiques équipées de `look_at` (tourelles fixes).

## [Phase 10.7] - 2026-11-12
### Corrigé & Ajouté
- **Désactivation stricte du Drag par défaut en Mode Play (`isEntityDraggable`)** :
  - Correction des entités initiales, archétypes et nouvelles entités/instances créées (`isDraggable: false` par défaut).
  - Suppression du repli implicite `entity.isDraggable !== false` dans `matterPhysicsEngine.ts` : une entité n'est désormais déplaçable en mode Play que si elle possède explicitement le composant **"Déplaçable à la souris" (`draggable`)** activé (ou via une surcharge d'état active).
  - Synchronisation du badge `Drag` dans la Hiérarchie et sur le canvas avec l'état réel du composant `draggable`, et mise à jour de l'action `toggle_draggable` sur le composant modulaire.
- **Nouveau Comportement "Balade Aléatoire" (`wandering`)** :
  - Ajout du composant modulaire `wandering` dans la catégorie *Déplacements Autonomes & Visée* avec inspecteur style Unity (attributs empilés ligne par ligne) et support complet des overrides par état.
  - Paramètres configurables : **Type de déplacement** (`Zone 2D libre` ou `Horizontal Sol/Plateforme`), **Rayon de la zone** (`40–600 px`), **Vitesse de déplacement** (`10–400 px/s`), **Aléatoire des virages** (`0–100 %`), **Intervalle de décision** (`0.3–5.0 s`), **Pause aléatoire max** (`0–4.0 s`) et option **Orienter vers le trajet**.
  - Confinement souple dans le rayon circulaire ou horizontal autour de la position initiale tout en respectant la gravité en mode plateforme et les bords du canvas.

## [Phase 10.6] - 2026-11-11
### Ajouté & Amélioré
- **Système Unifié de Ciblage Dynamique d'Instances en Mode Play (Compatibilité des 4 Pistes A, B, C et D)** :
  - **Piste A — Ciblage par Tags (`#tag`) & Attribution de Tags au Spawn (`spawnTags`)** :
    - Ajout d'un champ d'attribution de Tags optionnels dans `SpawnLocationPicker` (avec boutons rapides `+#projectile`, `+#piece`, `+#ennemi`, `+#cible`) permettant de tagger automatiquement toute nouvelle instance créée en cours de jeu.
    - Ajout du mode de ciblage **"Par Tag (`#tag`)"** dans les actions sur objets tiers du `RuleBook`, agissant dynamiquement sur toutes les instances actives portant ce tag.
  - **Piste B — Ciblage Contextuel de l'Instance en Contact (`targetMode: 'target'`)** :
    - Résolution directe de l'identifiant unique (`targetInstanceId`) de l'objet touché lors d'une collision, même lorsque la règle de collision est définie par *Type d'archétype* ou par *Tag*.
  - **Piste C — Référence Dynamique au Dernier Objet Créé (`targetMode: 'last_spawned'`)** :
    - Mémorisation de l'`EntityId` retourné par `spawnEntity` au sein de la séquence d'exécution de la règle (`lastSpawnedEntityId`).
    - Nouvelle cible **"Dernier objet créé"** permettant d'enchaîner dans une même règle la création d'une instance puis la modification de son état ou sa destruction après un délai.
  - **Piste D — Requête Spatiale Dynamique dans les Comportements Autonomes (`nearest_type` & `nearest_tag`)** :
    - Enrichissement des comportements **Aller vers (`move_to`)**, **Regarder vers (`look_at`)** et **Suivre (`follow`)** avec deux nouveaux modes : *Type d'objet le plus proche* et *Tag le plus proche (`#tag`)*.
    - Calcul spatial euclidien temps réel à 60 FPS (`findNearestTarget`) dans `matterPhysicsEngine.ts` permettant de poursuivre ou viser automatiquement les instances créées à la volée.
- **Palette Personnalisée Partagée par Projet (16 Couleurs avec IDs Durables & Sélecteur Direct au Clic)** :
  - Extension de la palette de dessin de 12 à **16 couleurs** (`pal-1` à `pal-16`) stockée au niveau du projet (`projectPalette`) et persistée dans les sauvegardes/exports.
  - **Sélecteur de couleur personnalisé directement sur la palette** : Appuyer directement sur n'importe quel emplacement de couleur dans la grille de la palette ouvre immédiatement le sélecteur de couleur natif et applique le choix à tout le projet.
  - Liaison par identifiant (`strokeColorId`, `fillColorId`) sur chaque tracé vectoriel (`VectorPath`).
  - Modification en direct d'une couleur de la palette (`updateProjectPaletteColor`) répercutée instantanément et durablement sur tous les dessins d'entités, états, archétypes personnalisés et calques de scène du projet qui utilisent ce slot.

## [Phase 10.5] - 2026-11-11
### Ajouté & Corrigé
- **Option Freeze Rotation pour le Rigidbody 2D (`freezeRotation`)** :
  - Ajout du paramètre `freezeRotation` dans la configuration physique (`PhysicsBehaviorConfig`) et dans l'interface de l'Inspecteur avec un switch clair.
  - Définition de l'inertie infinie dans Matter.js (`inertia: Infinity`) et verrouillage à 0° de l'angle et de la vélocité angulaire à chaque itération. L'objet ne bascule plus et reste droit lors des chocs et glissements.
- **Composant Modulaire d'Autodestruction Temporisée (`auto_destroy`)** :
  - Nouveau composant disponible dans l'Inspecteur (Catégorie *Cycle de Vie & Nettoyage*) permettant de définir une durée de vie en secondes (`delay`) avant suppression automatique de l'objet.
  - Décompte autonome géré frame par frame par la simulation physique, nettoyé proprement lors de l'arrêt du mode Play.
- **Correction Complète des Événements avec Auto-remise (Hover Enter/Exit & Collision Enter/Exit)** :
  - **Survol (Hover)** : suppression du cooldown parasite de 350ms sur les événements de sortie (`hover_exit`) et levée du filtre d'état strict sur la phase de sortie avec `autoRevert` actif, garantissant un retour immédiat à l'état initial.
  - **Collision** : maintien de l'état de collision actif (`nextCollisions[collisionKey] = true`) même après changement d'état par la règle d'entrée, évitant l'interruption prématurée du contact. Séparation du cooldown `enter` vs `exit` pour que la séparation (`isExiting`) et l'auto-remise s'exécutent instantanément.
- **Bascule d'État Avancée (Toggle State)** :
  - Enrichissement du sélecteur d'action dans le Wizard et dans la modale d'actions :
    1. Basculer entre 2 états précis choisis par l'utilisateur (menus déroulants avec aperçu).
    2. Basculer entre l'état actuel et un état cible (aller-retour binaire mémorisant l'état d'origine).
    3. Cycler séquentiellement entre tous les états de l'entité.
  - Résumé lisible et détaillé affiché directement dans le RuleBook (`(État A ⇄ État B)` ou `(Actuel ⇄ Cible)`).
- **Mode Dessin : Couleur Noire par Défaut** :
  - Initialisation rigoureuse de `initialStrokeColor="#000000"` à l'ouverture du mode plein écran (`FullScreenDrawingModal.tsx`) et remplacement des couleurs de repli par le noir `#000000`.
- **Nettoyage UX Inspecteur** :
  - Retrait du badge numérique compteur de comportements à côté du bouton "Ajouter".

## [Phase 10.4] - 2026-11-11
### Amélioré & Refactorisé
- **Inspecteur de Composants Style Unity (Attributs Empilés Ligne par Ligne)** :
  - Restructuration intégrale de `BehaviorManager.tsx` : suppression de toutes les grilles denses et étriquées.
  - Chaque variable/attribut est désormais isolé dans sa propre ligne pleine et empilé verticalement de façon aérée et lisible, identique à l'Inspecteur d'Unity.
  - Rendu visuel propre en cartes blanches légères avec label typographique, badges de valeurs temps réel et contrôles intuitifs (sliders, selects, inputs, boutons-bascules).
- **Terminologie et Ligne Dédiée pour l'Override** :
  - Remplacement systématique du terme "Surcharge" par **"Override"** dans l'ensemble de l'interface.
  - Ajout d'une ligne d'en-tête dédiée au sommet de chaque composant déplié affichant l'état (`Override actif pour l'état [X]` ou `Valeur partagée (tous les états)`) avec bouton d'action direct (`+ Créer un override` / `Annuler l'override`).
- **Calibration Différenciée du Rebond (Bounciness & Restitution)** :
  - Décorrélation nette entre le rebond contre les autres entités physiques (`physics.bounce`) et le rebond contre les bords de la scène (`boundary_behavior.bounciness`).
  - Murs et limites calibrés avec restitution neutre (0.0) et ajustement dynamique via l'écouteur `collisionStart` de Matter.js (`pair.restitution = boundaryBeh?.bounciness ?? physics?.bounce ?? 0.0`).
  - Si `bounce = 0`, l'objet s'arrête net sans aucun rebond artificiel.
- **Suppression Rigoureuse de l'Offset des Bords Invisibles** :
  - Placement de l'épaisseur des parois (`wallThickness = 100`) strictement à l'extérieur des limites `[0, w]` et `[0, h]`.
  - Élimination des décalages et paddings parasites dans `extractPathsBounds` et calibrage exact des fallbacks pour que les objets viennent buter et s'aligner précisément au pixel près sur la bordure visible du canvas.
- **Fiabilisation de la Détection de Collisions (Lentes et Instantanées)** :
  - Interrogation directe du solveur SAT/GJK de Matter.js via `getActivePhysicsCollisionPairs()` dans `checkCollision` pour une vérité terrain immédiate.
  - Ajout d'une tolérance de contact de 3px dans le test géométrique AABB/cercle pour les corps au repos ou à très faible vitesse.
  - Évaluation continue des règles à 60 FPS dans la boucle d'animation (`Scene.tsx`) réagissant instantanément aux trajectoires physiques autonomes (gravité, impulsions, patrouilles).

## [Phase 10.3] - 2026-11-11
### Corrigé & Calibré
- **Désactivation de la physique par défaut pour les entités sans composant** :
  - Les entités sans composant `physics` explicite sont désormais strictement statiques (`isStatic: true`), sans aucune gravité ni dérive.
  - Seules les entités disposant du composant `physics` (avec `isStatic: false`) sont soumises à la gravité et aux forces dynamiques.
  - Neutralisation de l'inertie de lancer au relâchement (`throwable`) pour les entités dépourvues de physique dynamique.
- **Calibrage de la vitesse de lancer (Élimination de l'hyper-accélération)** :
  - Conversion rigoureuse des vitesses du DOM (pixels/seconde) vers les unités de pas de Matter.js (pixels/trame à ~60Hz, soit division par 60), supprimant le facteur d'accélération intempestif ×60.
  - Détection d'immobilité avant relâchement (`now - last.time <= 90ms`) : si le curseur s'arrête avant de lâcher, aucun lancer résiduel n'est appliqué.
  - Double plafond de sécurité sur la vélocité maximale au lâcher et en vol (`maxSpeedPerTick = 25`, `maxVelocity = 30`).
- **Détection exacte des Colliders du Mode Dessin pour Matter.js** :
  - Extraction directe de la géométrie de collision (`getEntityColliderBounds`) issue du mode dessin (cercle, boîte, polygone).
  - Calcul et calage des dimensions réelles (`scaleX`, `scaleY`), des décalages d'ancrage (`relCenterX`, `relCenterY`) et des rayons dans le repère de la scène.
  - Recréation dynamique du corps Matter.js dès que la forme ou les dimensions du collider sont éditées dans l'atelier de dessin.
  - Les collisions physiques et rebonds coïncident désormais avec une exactitude sub-pixel sur le contour vert en pointillés défini par l'utilisateur.

## [Phase 10.2] - 2026-11-11
### Ajouté & Remplacé
- **Migration Intégrale vers le Moteur Physique Matter.js (`src/utils/matterPhysicsEngine.ts`)** :
  - Remplacement complet et définitif de l'ancien moteur arcade par un moteur 2D standard de corps rigides (*Matter.js Engine, World, Bodies, Body, Composite*).
  - Suppression intégrale de tous les fichiers et références à l'ancien moteur arcade.
  - Simulation réaliste par corps rigides avec masse dynamique, inertie angulaire, friction, amortissement de l'air (`frictionAir`), et coefficient de restitution (rebond élastique).
  - Murs et sol statiques infranchissables délimitant précisément la zone du canvas (`isStatic: true`).
  - Prise en charge native des collisions solides entre objets avec résolution d'impulsion, des obstacles inamovibles (`isStatic`), et des zones de passage fantômes / détecteurs d'événements (`isSensor: true` pour le mode `isTrigger`).
  - Synchronisation cinématique en direct lors du glisser-déposer (`syncEntityDragPosition`) garantissant que les objets bousculent physiquement leur environnement même lorsqu'ils sont tenus par le curseur.
  - Calcul de l'inertie de lâcher (Throw / Fling Momentum) avec injection immédiate de la vitesse vectorielle $(V_x, V_y)$ dans le corps physique Matter.js (`setEntityRuntimeVelocity`).
  - Intégration harmonieuse des comportements autonomes avec la simulation physique : contrôles joueur clavier (Top-down & Plateforme avec saut), vitesse continue, patrouille, Aller vers (Move To), Visée (Look At) et Suivi (Follow).

## [Phase 10.1] - 2026-11-11
### Ajouté & Optimisé
- **Inertie et Lancer Physique au Glisser-Déposer (Throw / Fling Velocity)** :
  - Échantillonnage de la trajectoire et du temps lors du drag (`handleDrag` avec mémoire glissante sur les dernières trames).
  - Calcul du vecteur vitesse instantané $(\Delta X/\Delta t, \Delta Y/\Delta t)$ et injection directe dans le moteur physique via `setEntityRuntimeVelocity`.
  - Continuation naturelle du mouvement avec gravité, rebond et friction lors du lâcher.
- **Refonte de l'Override de Composants par État (1-Click Localisé)** :
  - Suppression de l'onglet global déroutant : chaque composant affiche son statut direct (`Partagé (tous les états)` ou `Surcharge active pour [État]`).
  - Bouton dédié sur chaque composant pour activer une surcharge (`+ Surcharger`) ou l'annuler (`Annuler la surcharge`).
  - Modification transparente : agir sur les sliders modifie soit la surcharge si active, soit la valeur partagée pour tous les états.
- **Composant Modulaire "Déplaçable à la souris" (`draggable`)** :
  - Intégration de `draggable` dans la liste des composants avec option `throwable` (inertie) et plafond de vitesse.
  - Suppression de la case à cocher redondante dans l'Inspecteur au profit du système de composants unifié.
- **Collisions Solides & Triggers (`isTrigger` & `isStatic`)** :
  - Séparation spatiale et impulsion de rebond élastique entre entités physiques solides (`isTrigger: false`).
  - Prise en charge des obstacles statiques infranchissables (`isStatic: true`).
- **Éradication Définitive du Scintillement du Curseur sur Chrome / Blink** :
  - Remplacement de l'URL SVG dynamique par une texture 19×19 Base64 PNG matérielle avec point chaud centré `9 9`.
  - Cache matériel immédiat par le composant GPU de Chrome, supprimant le re-parsing SVG de Blink lors des déplacements.
- **Nettoyage UX** : Suppression du cadre/texte "aucun comportement attaché".

## [Phase 10] - 2026-11-10
### Ajouté & Optimisé
- **Architecture de Comportements Modulaires (Entity-Component System)** :
  - Ajout des composants de comportements sur les entités (`entity.behaviors`) et surcharges fines par état (`state.behaviorOverrides`).
  - Moteur de résolution pur `getEffectiveBehaviors(entity, currentState)` permettant l'héritage d'entité et la surcharge sélective par état (ex: désactiver la gravité sur un état pomme sur l'arbre, activer sur l'état tombée).
- **Moteur Physique Arcade 2D Réactif (`src/utils/arcadePhysicsEngine.ts`)** :
  - Boucle d'animation fluide à 60 FPS en mode Play via `requestAnimationFrame` avec pas de temps dynamique protégé contre les saccades d'horloge.
  - **Physique & Gravité** : Chute libre réglable (px/s²), masse, restitution/rebond élastique (0..1) et frottement de l'air/sol.
  - **Vitesse continue (Projectile & Rotation)** : Déplacement continu vectoriel ($V_x, V_y$) et vitesse angulaire continue (°/s).
  - **Contrôles Joueur (Clavier)** : Gestion fluide des flèches et touches ZQSD/WASD en mode *Vue de dessus (8 directions)* ou mode *Plateforme (gauche/droite + impulsion de saut avec gestion du sol)*.
  - **Patrouille (Aller-retour autonome)** : Déplacement oscillatoire sur axe horizontal ou vertical, portée paramétrable et temps de pause aux extrémités.
  - **Aller vers (Move To)** : Ralliement direct d'une position fixe $(X, Y)$ ou d'une autre entité de la scène à vitesse paramétrable.
  - **Orientation & Visée (Look At)** : Alignement angulaire direct ou lissé (`smoothSpeed`) vers le curseur de souris ou une entité cible avec décalage angulaire.
  - **Suivi (Follow)** : Poursuite de la souris ou d'une entité avec distance d'arrêt minimale et vitesse réglable.
  - **Gestion des Bords de Scène (Boundaries)** : Rebond élastique, téléportation continue (Wrap style Asteroids) et butée infranchissable (Clamp).
- **Interface Inspecteur & Gestionnaire de Composants (`BehaviorManager.tsx`)** :
  - Panneau accordéon dédié avec sélecteur de portée instantané ("Base de l'objet" vs "Surcharges pour l'état X").
  - Modale catégorisée d'ajout de composants selon les 5 univers fonctionnels.
  - Sliders, inputs numériques et dropdowns pour tous les paramètres de comportement.
  - Sauvegarde et restauration automatique des positions et rotations à la sortie du mode Play.

## [Phase 9.1] - 2026-11-10
### Ajouté & Perfectionné
- **Élimination Définitive du Scintillement du Curseur** :
  - Déclaration de la classe CSS statique `.atelier-fine-crosshair` dans `index.css` mise en cache par le moteur graphique du navigateur, supprimant les recalculs d'URL de données SVG en boucle.
  - Arrêt du re-render React à 120Hz/240Hz : suppression de l'appel `setCursorPos` lors du survol normal en dessin.
  - Application cohérente sur la scène, le canvas de dessin et les calques sans conflits de pointeur.
- **Pot de Peinture Hybride Haute Fidélité (Option B)** :
  - **Niveau 1 (Formes fermées)** : Remplissage direct `fill: couleur` sur les rectangles, cercles et boucles vectorielles fermées. Exactitude mathématique absolue à 100%, zéro polygone supplémentaire créé.
  - **Niveau 2 (Intersections de traits multiples)** : Détection sur masque haute définition 1000×1000 px (supersampling 5×) avec simplification RDP préservant les segments droits (ex: segment vertical vert de la capture 01) et lissage naturel des courbes sans effet de boudin.
- **Système de Gestion de Calques dans l'Atelier de Dessin (Drawing Layers)** :
  - Nouveau modèle `DrawingLayer` (nom, visibilité œil, verrouillage cadenas, opacité).
  - Panneau interactif des calques dans la barre latérale : création (`+ Nouveau`), renommage par double-clic, réordonnancement (monter/descendre), suppression, et réglage d'opacité.
  - Rendu étagé des calques de bas en haut dans le SVG avec masquage dynamique et protection contre le dessin sur calque verrouillé.
  - Sélecteur de calque dans l'inspecteur pour réassigner instantanément les tracés sélectionnés.
  - Sauvegarde et persistance transparente dans les états d'entités avec rétrocompatibilité totale.

## [Phase 9] - 2026-11-10
### Corrigé & Optimisé
- **Curseur Croix Fine & Élimination du Scintillement (Edit & Dessin)** :
  - Curseur fin `FINE_CROSSHAIR_CURSOR` (croix 19x19 fine blanche et noire ultra-nette) défini par défaut en mode édition et dans l'atelier de dessin.
  - Élimination des scintillements de curseur lors du survol de tracés existants grâce à l'isolation des événements pointeur (`pointerEvents: none` sur les traits pendant le dessin).
  - En mode Play, conservation stricte des curseurs dynamiques définis dans les paramètres du projet.
- **Remplissage Pot de Peinture sans Fermeture Forcée des Tracés** :
  - Détection automatique des cavités fermées créées par l'intersection de plusieurs tracés ouverts ou fermés (Moore-Neighbor 8-connected contour tracing sur masque de rastérisation + Ramer-Douglas-Peucker).
  - Rendu vectoriel du remplissage en arrière-plan (`[fillPath, ...paths]`) sans jamais modifier ni forcer la fermeture (`Z`) des tracés originaux (respect des formes ouvertes comme illustré dans les captures 01 et 02).
- **Sélecteur de Couleur Personnalisée dans l'Atelier de Dessin** :
  - Ajout d'un sélecteur complet (pastille visuelle active, palette rapide, input natif `type="color"` et champ hexadécimal direct en direct) pour la couleur de contour et de remplissage.
- **Couleur Noire par Défaut** :
  - Couleur noire (`#000000`) définie comme couleur de départ pour tous les nouveaux tracés et ateliers de dessin.
- **Fiabilisation Complète de l'Undo / Redo** :
  - Gestion d'historique synchronisée par références stables (`historyRef` et `historyIndexRef`), éliminant les bugs de closures périmées.
  - Prise en charge des raccourcis clavier Ctrl+Z / Cmd+Z (Annuler) et Ctrl+Y / Cmd+Shift+Z (Rétablir), ainsi que des boutons UI avec désactivation réactive.
- **Paramétrage Précis du Délai d'Action (Secondes)** :
  - Étape dédiée `delay_duration_picker` dans le Wizard séquentiel et `choose_delay_duration` dans la modal d'action.
  - Choix rapide par presets (0.2s, 0.5s, 1s, 2s, 3s, 5s), slider fluide et saisie numérique exacte au dixième de seconde.
- **Sections Repliées par Défaut dans les Paramètres (Settings)** :
  - Accordéons du panneau des paramètres (`files`, `canvas`, `rules`, `cursors`, `play`) initialisés tous fermés pour une vue épurée à l'ouverture.

## [Phase 8] - 2026-11-08
### Ajouté & Optimisé
- **Support complet des 6 nouveaux types de conditions** :
  - **⏱️ Timers & Chronomètres (`timer`)** : déclencheur après X secondes (délai unique) ou répétition toutes les X secondes.
  - **⌨️ Événements Clavier (`keyboard`)** : écoute globale des touches (Flèches directionnelles, Espace, Entrée) en mode Play.
  - **🔄 Changements d'État (`state_change`)** : réaction en chaîne quand une entité passe à un état donné.
  - **📏 Proximité & Distance (`proximity`)** : détection de rapprochement (&lt; 80px) entre deux entités.
  - **🖼️ Bords de Scène (`boundary`)** : réaction au contact avec le cadre du canvas.
  - **📊 Variables & Système de Score (`variable` / `add_score`)** : action d'ajout au score (+1), affichage dynamique du badge `🏆 Score` en mode Play et condition sur seuil de score.

## [Phase 7] - 2026-11-08
### Ajouté & Optimisé
- **Lissage du Dessin Direct Vectoriel sur Canvas (Stroke Width & Alignement Précis)** :
  - Alignement exact 1:1 entre les coordonnées du curseur et la vue SVG (`preserveAspectRatio="none"`), éliminant tout décalage (offset) de pointeur.
  - Garantie de constante d'épaisseur de trait (`strokeWidth`) et de rendu visuel entre la prévisualisation en direct et la sauvegarde du calque vectoriel.
  - Retrait du bouton "Dessiner" sur les lignes de calques dans `SceneLayerManager` pour une UI épurée (la sélection de la ligne de calque active directement le mode dessin canvas).
- **Organisation des Conditions en 4 Cases Logiques dans le RuleBook** :
  - Restructuration visuelle de l'Étape 2 du Wizard et du modal de choix d'événement en 4 cases thématiques avec contours colorés et icônes distinctes :
    1. **Collisions & Contacts** (*Collision Entrée*, *Collision Sortie*, *Contact Continu*, *Relâchement sur Cible*).
    2. **Clics & Pointeur** (*Clic Complet*, *Appui / Down*, *Relâchement / Up*).
    3. **Survol Souris (Hover)** (*Survol Entrée*, *Survol Sortie*).
    4. **Glisser-Déposer Libre** (*Relâchement dans le vide / Drop*).
- **Déclencheurs Explicit "Collision Entrée" et "Collision Sortie"** :
  - Prise en charge complète dans le moteur physique de `collision` avec `phase = 'enter'` (premier contact) et `phase = 'exit'` (séparation des colliders) avec badges et étiquettes explicites dans la vue storyboard.

## [Phase 6] - 2026-11-08
### Ajouté & Optimisé
- **Dessin Direct sur Canvas de Scène (Calques Background / Foreground)** :
  - Possibilité de dessiner directement sur le canvas principal de la scène lors de la sélection d'un calque de décor (sans ouvrir de modal plein écran).
  - Intégration du composant `DrawingToolsPanel` dans la colonne de droite (à la place de l'inspecteur) lors de l'édition d'un calque (outils crayon, lignes, formes géométriques, remplissage pot de peinture, gomme, sélecteur de couleurs et épaisseur).
- **Persistance de l'État Plié / Déplié des Règles (Accordéon)** :
  - Migration de l'état `collapsedRuleIds` vers le store central `useSceneStore`.
  - Conservation automatique des règles pliées ou dépliées lors du basculement Mode Play / Mode Edit et lors des changements d'onglets ou de fenêtres.
- **Nouveaux Déclencheurs de Survol Souris (Hover Enter & Exit)** :
  - Ajout du type de déclencheur `hover` avec choix explicite de sous-phase : **Survol Entrée** (`enter` / `hover_enter`) et **Survol Sortie** (`exit` / `hover_exit`).
- **Déclencheurs d'Appui (Mouse Down) et Relâchement (Mouse Up)** :
  - Ajout des déclencheurs d'appui enfoncé (`down` / `mouse_down`) et de relâchement (`up` / `mouse_up`) dans les règles de clics.
- **Lisibilité & Superposition Améliorées dans la Fenêtre de Spawn (`SpawnLocationPicker`)** :
  - Fenêtre relative interactive plus grand format avec fond blanc (`bg-white`) et grille nette.
  - Sélecteur d'ancre de référence explicite pour basculer entre **Sujet** et **Cible**.
  - Rendu de l'objet à créer en superposition semi-transparente (`opacity-70`) pour visualiser clairement le chevauchement avec l'objet d'ancrage.
  - Taille initiale par défaut réglée sur 256px par 256px.

## [Phase 4 & 5] - 2026-11-07
### Ajouté & Optimisé
- **Arrière-plans et Décors Multi-Calques Dessinables (Background & Foreground)** :
  - Intégration de `SceneLayerManager` dans l'onglet **Scène** : groupes de calques dépliables et configurables (*Arrière-plan*, *Premier-plan*, ou groupes personnalisés).
  - Dessin vectoriel direct sur chaque calque via le bouton dédié *« Dessiner »*, ouvrant l'atelier vectoriel complet.
  - Rendu étagé SVG haute fidélité dans la scène (calques d'arrière-plan en dessous des entités de jeu, calques de premier-plan au-dessus).
  - Sauvegarde et restauration automatiques des calques dans les slots et les exports de projet.
- **Épuration Visuelle du Canvas** :
  - Suppression de l'étiquette/badge textuel *"Format 16:9"* superposé sur le canvas.
- **Gestionnaire de Sauvegardes Locales par Slots Nommés (Browser Storage)** :
  - Modal `ProjectSlotsModal` complet pour enregistrer plusieurs projets sous des noms personnalisés.
  - Correction et fiabilisation du bouton **"Écraser"** avec confirmation inline interactive à 2 étapes, totalement affranchie des fenêtres pop-up `window.confirm` bloquées par les navigateurs.
  - Bouton d'accès rapide dans la barre d'en-tête représenté exclusivement par une icône de disquette (`Save`) épurée.
- **Formats & Ratios de Scène Configurables (Ancrés en haut & Centrés)** :
  - Support natif des ratios **16:9** (Paysage), **4:3** (Rétro), **1:1** (Carré), **9:16** (Mobile vertical) et **Libre** (Pleine fenêtre).
  - Ancrage solide en haut et centrage horizontal (`items-center justify-start`) garantissant que la zone de dessin reste toujours visible sans jamais s'effondrer ou disparaître lors des basculements de format.
- **Masquage temporaire du mode Kiosk** :
  - Le bouton Kiosk a été retiré de la barre d'en-tête selon la demande.

## [Phase 3.3] - 2026-11-07
### Perfectionné
- **Ergonomie du Bouton Play & Mode Jeu** :
  - Le clic sur le bouton Play en mode Jeu bascule immédiatement en mode Édition.
  - Suppression du toaster / badge flottant "MODE PLAY" dans la scène.
  - Ajustement de l'assombrissement par défaut sur "Léger" (Light).
- **Organisation des Paramètres & Pliage des Curseurs** :
  - Repositionnement du bloc "Import / Export & Sauvegarde" tout en haut de l'onglet des Paramètres.
  - Ajout d'un bouton chevron pour plier/déplier la section "Curseurs Dynamiques (Mode Jeu)".

## [Phase 3.2] - 2026-11-07
### Perfectionné & Restructuré
- **Choix des Actions en 3 Sections Encadrées Distinctes** :
  - Remplacement des 2 colonnes par 3 sections rectangulaires clairement délimitées :
    1. **Section SUJET** (actions affectant l'entité Sujet uniquement : changer d'état, toggle/cycle, détruire).
    2. **Section CIBLE** (actions affectant l'entité Cible uniquement lors d'une collision : changer d'état de la cible, détruire la cible).
    3. **Section MONDE & EFFETS** (actions globales et tierces : créer un objet/spawn, jouer un effet sonore, modifier un autre objet tierce C, détruire un autre objet tierce C).
- **Accordéon Pliable Minimaliste (Icône Seule)** :
  - Suppression des textes *"Repliée"*, *"Dépliée"* et *"Déplier ▾"* au profit exclusif de l'icône chevron (`ChevronRight` / `ChevronDown`) pour un design épuré et compact.
- **Immersion Visualisée du Mode Play (Overlay Paramétrable)** :
  - Assombrissement dynamique de l'interface en mode Play (`bg-slate-950` et voile sombre sur les panneaux latéraux) pour distinguer immédiatement la phase de jeu de la phase d'édition.
  - Fenêtre canvas surélevée avec anneau lumineux vert émeraude (`ring-4 ring-emerald-500/30`) et badge animé *"MODE PLAY"*.
  - Paramètres dédiés dans l'inspecteur de configuration : toggle d'activation et 3 niveaux d'intensité (Léger 40%, Moyen 65%, Intense 85%).

## [Phase 3.1] - 2026-11-07
### Rétabli & Perfectionné
- **Restauration de la vue Storyboard Horizontale en Une Ligne** :
  - La liste des règles à la racine du Rulebook retrouve son affichage horizontal en continu : `[Sujet] [Événement] [Cible] ➔ [Cartes Actions...] + [+ Action]`.
  - **Bouton d'Accordéon (`ChevronDown` / `ChevronRight`)** : permet de replier/déplier chaque règle individuellement en une fine ligne synthétique (`Sujet ➔ Événement ➔ Cible ➔ X actions`), offrant une vue d'ensemble compacte sans encombrer la vue.
- **Fenêtre de Choix des Actions en 2 Colonnes Sémantiques (Wizard Étape 4 & Modal Action)** :
  - **Colonne Gauche (SUJET)** : En-tête avec badge violet, miniature dynamique (`EntityMiniPreview`) et nom réel de l'entité ; regroupe *Changer l'état du Sujet*, *Basculer l'état (Toggle ⇄ / Cycle)* et *Détruire le Sujet*.
  - **Colonne Droite (CIBLE & MONDE)** : En-tête avec miniature dynamique et nom réel de la cible touchée (ou Monde & Effets si non-collision) ; regroupe *Changer l'état de la Cible*, *Détruire la Cible*, *Créer un nouvel Objet (Spawn)*, *Jouer un effet sonore*, *Changer un Autre Objet* et *Détruire un Autre Objet*.
  - Nom réel et miniature visuelle intégrés dans chaque carte pour une compréhension immédiate sans hésitation.

## [Phase 3] - 2026-11-07
### Ajouté & Optimisé
- **Rulebook Restructuré en 2 Colonnes Sémantiques** :
  - Colonne Gauche : Dédiée exclusivement au **Sujet** (carte visuelle avec miniature `EntityMiniPreview`, sélecteur d'état requis, liste des actions ciblant le sujet, bouton d'ajout d'action sur le sujet).
  - Colonne Droite : Dédiée à la **Cible et au Monde** (carte visuelle de la cible avec miniature et état requis, liste des actions ciblant la cible, instanciations, sons, et bouton d'ajout d'action cible/monde).
  - Bandeau horizontal supérieur dédié au type d'événement (Collision, Clic, Relâcher, Contact continu) avec phase détaillée et configuration au clic.
- **Miniatures Graphiques Directes dans les Actions** :
  - Chaque action affiche un aperçu miniature en direct (`EntityMiniPreview`) de l'état futur ciblé et le nom explicite de l'entité.
  - Pré-écoute directe des effets sonores avec bouton `Test` intégré sur la carte.
- **Système de Dossiers Thématiques Pliables & Recherche Instantanée** :
  - Création, modification et suppression de dossiers thématiques de règles avec pastilles de couleur.
  - Barre d'onglets de dossiers avec badges numériques du nombre de règles contenues.
  - Recherche instantanée par nom de règle, nom d'entité, type d'action ou son.
  - Sélecteur de dossier direct sur l'en-tête de chaque règle pour un classement immédiat.
- **Système Audio Étendu (Microphone & Fichiers Importés)** :
  - Composant `SoundRecorderModal` : enregistrement vocal direct depuis le micro via l'API Web Audio et `MediaRecorder`, avec vu-mètre en temps réel et chronomètre.
  - Import de fichiers audio locaux (formats MP3, WAV, OGG, WebM).
  - Pré-écoute immédiate, nommage et sauvegarde persistée dans la bibliothèque audio du projet.
  - Sélection des sons personnalisés ou synthétisés dans l'action `Jouer un son` (dans l'éditeur d'action et dans le wizard séquentiel).

## [Phase 2] - 2026-11-07
### Ajouté & Optimisé
- **Pack de Curseurs Vectoriels par défaut** :
  - Intégration du pack utilisateur JSON (`pack-curseurs-2026-11-07_b1d15da7.json`) actif dès le premier lancement.
  - Configuration par défaut : `cursorSourceMode: 'custom_drawn'`, ombres désactivées (`cursorShadow: false`).
- **Hiérarchie de Scène Épurée** :
  - Masquage des libellés "Plan #X" et des boutons fléchés au profit du réordonnancement direct par poignée de glisser-déposer.
- **Expérience de Dessin iPad & Apple Pencil Fluide** :
  - Migration vers les Pointer Events unifiés avec capture du pointeur (`setPointerCapture`).
  - Prise en charge des événements coalescés (`getCoalescedEvents()`) pour capter chaque point d'échantillonnage de l'Apple Pencil (120Hz/240Hz).
  - Élimination de la quantification au pixel entier : coordonnées sous-pixel lissées sans escalier ni aspect "pérsillé".
  - Verrouillage pleine page iPad (`100dvh`, `overscroll-behavior: none`, désactivation du zoom accidentel).
- **Pot de Peinture Vectoriel & Auto-fermeture** :
  - Remplissage vectoriel direct (`fill`) avec fermeture automatique (`Z`) si les extrémités d'un tracé libre sont proches (< 24px).
  - Remplissage à l'intérieur d'un contour polygonal fermé via ray-casting.
  - Désactivation du fond involontaire en mode crayon libre pour éviter l'effet "lasso bizarre".
- **Sélection Multi-Tracés dans l'Atelier de Dessin** :
  - Sélection multiple au Shift + clic ou par cadre de sélection (Marquee drag sur fond vide).
  - Boîte englobante commune permettant de déplacer tous les tracés sélectionnés d'un seul geste.
  - Duplication, suppression et mise à jour simultanée des couleurs/épaisseurs pour l'ensemble de la sélection.

## [Prototype 3] - 2026-08-30
### Ajouté
- **Actions Toggle Bi-directionnelles & Cycliques** (`toggle_state`) :
  - Possibilité d'alterner entre deux états spécifiques (A ⇄ B) ou de cycler séquentiellement entre tous les états d'une entité.
- **Instanciation d'Objets avec Placement Précis** (`spawn_entity`) :
  - Support des modes `offset_subject` (décalage relatif au sujet, ex: sortie d'arme / projectile).
  - Support des modes `offset_target` (décalage relatif à la cible).
  - Support du placement absolu (`absolute`) avec coordonnées précises (X, Y).
- **Actions sur Entités Tierces** :
  - Modification d'état ou destruction d'une tierce entité C lors d'un événement entre A et B.
- **Réinitialisation Automatique Scène (Mode Play ⇄ Edit)** :
  - Système de snapshot préservant l'état originel des entités lors du passage en mode lecture.
  - Nettoyage automatique des objets instanciés en mode play (`spawn-*`) et restauration des états/objets lors du retour au mode édition.
- **Gestion Avancée des Colliders** :
  - Prise en compte du collider circulaire ou rectangulaire pour les interactions pointeur (clic, drag, hover).
- **Amélioration UX Éditeur** :
  - Ouverture automatique de l'atelier de dessin lors de la création d'un nouvel état.
  - Double-clic sur le nom de l'entité réservé au renommage textuel.

## [Prototype 2] - 2026-08-08
### Ajouté
- **Conditions d'État sur les Déclencheurs** :
  - Support des filtres d'état pour le Sujet et la Cible (`subjectStateId` & `targetStateId`).
  - Possibilité de spécifier un état exact requis (ex: `QUAND [Étoile] (à l'état [Étincelant]) touche [Pomme]`) ou de sélectionner `(peu importe l'état)`.
  - Intégration dans le moteur d'évaluation en temps réel (`evaluateRulesWithTemp` et `triggerClickEvent`).
  - Nouveaux préréglages illustrant les déclencheurs conditionnels par état dans le RuleBook.
- **Moteur de Règles Hybride (RuleBook)** :
  - Hybridation des options A (Cartes lisibles) et B (Briques d'actions modulaires).
  - Déclencheurs réactifs : `Collision / Contact` entre objets et `Clic` sur un objet.
  - Briques d'actions empilables : *Passer à un état visuel*, *Basculer la possibilité de glisser (Draggable)*, *Faire disparaître de la scène*.
  - Préréglages (Meta-blocs en 1-clic) : *"Croquer la pomme au clic"*, *"Manger la pomme au contact"*, *"Étincelle d'étoile au clic"*.
  - Bouton On/Off (Actif / Inactif) sur chaque carte de règle.

## [Prototype 1] - 2026-08-08
### Ajouté
- **Inspecteur de Dessin (Inspector)** : Panneau latéral d'inspection de l'entité sélectionnée.
- **Éditeur d'États** :
  - Création de nouveaux états ("+ Créer état").
  - Basculement instantané entre états pour tester les animations en direct.
  - Réglage de l'échelle, de la rotation et de la couleur principale de chaque état.
  - Réglages spécifiques pour la plante : hauteur de tige, nombre de pétales, couleur de la fleur.
- **Création & Gestion d'Entités** :
  - Boutons d'ajout rapide (🌱 Plante, 🍎 Pomme, ⭐ Étoile) sur la scène et dans l'en-tête.
  - Activer / désactiver la possibilité de glisser un objet (prop `isDraggable`).
  - Suppression d'un dessin de la scène.
- **Composant CustomShape** : Support des étoiles/formes magiques réactives.

## [Prototype 0] - 2026-08-08
### Ajouté
- Scène interactive avec Plante et Pomme.
- Animation fluide Motion entre états (`pousse` / `fleur`).
- Détection de collision AABB et règle automatique en dur.
- Documentation d'architecture initiale dans `/docs/`.
