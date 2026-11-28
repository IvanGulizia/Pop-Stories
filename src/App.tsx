import { useState, useEffect, useRef } from 'react';
import { Scene } from './components/Scene';
import { Inspector } from './components/Inspector';
import { RuleBook } from './components/RuleBook';
import { CreateEntityModal } from './components/CreateEntityModal';
import { EntityGallery } from './components/EntityGallery';
import { SceneHierarchyList } from './components/SceneHierarchyList';
import { SettingsPanel } from './components/SettingsPanel';
import { ProjectSlotsModal } from './components/ProjectSlotsModal';
import { FullScreenDrawingModal } from './components/FullScreenDrawingModal';
import { DrawingToolsPanel } from './components/DrawingToolsPanel';
import { SceneCameraModal } from './components/SceneCameraModal';
import { useSceneStore, EMPTY_LIST } from './store/useSceneStore';
import { SceneLayer, SceneLayerGroup } from './types';
import {
  Play,
  Pencil,
  RotateCcw,
  X,
  Shapes,
  Layers,
  Image as ImageIcon,
  Zap,
  SlidersHorizontal,
  Settings,
  Trash2,
  FolderArchive,
  Save,
  Clock,
  Plus,
  Copy,
  Check,
  Camera,
  Hand,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { clampCameraZoom } from './utils/cameraSolver';

export default function App() {
  const selectedEntityId = useSceneStore((state) => state.selectedEntityId);
  const selectEntity = useSceneStore((state) => state.selectEntity);
  const selectedLayerId = useSceneStore((state) => state.selectedLayerId);
  const selectLayer = useSceneStore((state) => state.selectLayer);
  const appMode = useSceneStore((state) => state.appMode);
  const setAppMode = useSceneStore((state) => state.setAppMode);
  const resetScene = useSceneStore((state) => state.resetScene);
  const clearAllEntities = useSceneStore((state) => state.clearAllEntities);
  const clearProject = useSceneStore((state) => state.clearProject);
  const rules = useSceneStore((state) => state.rules);
  const entities = useSceneStore((state) => state.entities);
  const settings = useSceneStore((state) => state.settings);
  const setLayerVectorPaths = useSceneStore((state) => state.setLayerVectorPaths);
  const sceneUndoCount = useSceneStore((state) => state.sceneUndoStack.length);
  const sceneRedoCount = useSceneStore((state) => state.sceneRedoStack.length);
  const undoScene = useSceneStore((state) => state.undoScene);
  const redoScene = useSceneStore((state) => state.redoScene);
  const storageHydrated = useSceneStore((state) => state.storageHydrated);
  const autoSaveDraft = useSceneStore((state) => state.autoSaveDraft);
  const hasRecoveryDraftOnBoot = useSceneStore((state) => state.hasRecoveryDraftOnBoot);
  const lastAutoSaveAt = useSceneStore((state) => state.lastAutoSaveAt);
  const restoreAutoSaveDraft = useSceneStore((state) => state.restoreAutoSaveDraft);
  const dismissRecoveryBanner = useSceneStore((state) => state.dismissRecoveryBanner);
  const scenes = useSceneStore((state) => state.scenes || EMPTY_LIST);
  const activeSceneId = useSceneStore((state) => state.activeSceneId);
  const backgroundColor = useSceneStore((state) => state.backgroundColor);
  const cameraConfig = useSceneStore((state) => state.camera);
  const createScene = useSceneStore((state) => state.createScene);
  const switchScene = useSceneStore((state) => state.switchScene);
  const renameScene = useSceneStore((state) => state.renameScene);
  const duplicateScene = useSceneStore((state) => state.duplicateScene);
  const deleteScene = useSceneStore((state) => state.deleteScene);
  const setSceneBackgroundColor = useSceneStore((state) => state.setSceneBackgroundColor);
  const editorCamera = useSceneStore((state) => state.editorCamera);
  const setEditorCamera = useSceneStore((state) => state.setEditorCamera);
  const resetEditorCamera = useSceneStore((state) => state.resetEditorCamera);
  const editorPanToolActive = useSceneStore((state) => state.editorPanToolActive);
  const setEditorPanToolActive = useSceneStore((state) => state.setEditorPanToolActive);

  // Main UI View States (partagés avec les raccourcis ⚡ des composants)
  const activeView = useSceneStore((state) => state.activeMainView);
  const setActiveView = useSceneStore((state) => state.setActiveMainView);
  const selectedEntityIds = useSceneStore((state) => state.selectedEntityIds || EMPTY_LIST);
  const [hasVisitedRules, setHasVisitedRules] = useState(false);
  const spawnCanvasPick = useSceneStore((state) => state.spawnCanvasPick);
  const prevSpawnPickRef = useRef(false);
  const [isEntitiesOpen, setIsEntitiesOpen] = useState(true);
  const [leftTab, setLeftTab] = useState<'entities' | 'scene'>('entities');
  const [rightPanel, setRightPanel] = useState<'none' | 'inspector' | 'settings'>('inspector');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [isSlotsModalOpen, setIsSlotsModalOpen] = useState(false);
  const [isCameraModalOpen, setIsCameraModalOpen] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);
  const [editingSceneName, setEditingSceneName] = useState<string>('');
  const autoSaveTimerRef = useRef<number | null>(null);

  // Drawing Layer State
  const [editingLayer, setEditingLayer] = useState<{ layer: SceneLayer; group: SceneLayerGroup } | null>(null);

  useEffect(() => {
    if (activeView === 'rules') {
      setHasVisitedRules(true);
    }
  }, [activeView]);

  // Basculer automatiquement sur Canvas lors du "Placer sur la scène", puis restaurer Rules une fois choisi/annulé
  useEffect(() => {
    const isPicking = Boolean(spawnCanvasPick);
    if (isPicking && !prevSpawnPickRef.current) {
      setHasVisitedRules(true);
      setActiveView('canvas');
    } else if (!isPicking && prevSpawnPickRef.current) {
      setActiveView('rules');
    }
    prevSpawnPickRef.current = isPicking;
  }, [spawnCanvasPick]);

  // Auto-Save Option A : écoute uniquement en mode Édition avec debounce 2,5 s (zéro impact en Play / drag)
  useEffect(() => {
    if (!storageHydrated || appMode !== 'edit' || settings.autoSaveEnabled === false) {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      return;
    }

    const initialState = useSceneStore.getState();
    let prevSig = {
      entities: initialState.entities,
      customArchetypes: initialState.customArchetypes,
      entityGroups: initialState.entityGroups,
      rules: initialState.rules,
      folders: initialState.folders,
      customSounds: initialState.customSounds,
      customParticles: initialState.customParticles,
      projectParticlePresets: initialState.projectParticlePresets,
      layerGroups: initialState.layerGroups,
      projectPalette: initialState.projectPalette,
      settings: initialState.settings,
      initialGameVariables: initialState.initialGameVariables,
      scenes: initialState.scenes,
      activeSceneId: initialState.activeSceneId,
      backgroundColor: initialState.backgroundColor,
    };

    const unsubscribe = useSceneStore.subscribe((state) => {
      if (state.appMode !== 'edit' || state.settings.autoSaveEnabled === false) return;
      const changed =
        state.entities !== prevSig.entities ||
        state.customArchetypes !== prevSig.customArchetypes ||
        state.entityGroups !== prevSig.entityGroups ||
        state.rules !== prevSig.rules ||
        state.folders !== prevSig.folders ||
        state.customSounds !== prevSig.customSounds ||
        state.customParticles !== prevSig.customParticles ||
        state.projectParticlePresets !== prevSig.projectParticlePresets ||
        state.layerGroups !== prevSig.layerGroups ||
        state.projectPalette !== prevSig.projectPalette ||
        state.settings !== prevSig.settings ||
        state.initialGameVariables !== prevSig.initialGameVariables ||
        state.scenes !== prevSig.scenes ||
        state.activeSceneId !== prevSig.activeSceneId ||
        state.backgroundColor !== prevSig.backgroundColor;

      if (!changed) return;
      prevSig = {
        entities: state.entities,
        customArchetypes: state.customArchetypes,
        entityGroups: state.entityGroups,
        rules: state.rules,
        folders: state.folders,
        customSounds: state.customSounds,
        customParticles: state.customParticles,
        projectParticlePresets: state.projectParticlePresets,
        layerGroups: state.layerGroups,
        projectPalette: state.projectPalette,
        settings: state.settings,
        initialGameVariables: state.initialGameVariables,
        scenes: state.scenes,
        activeSceneId: state.activeSceneId,
        backgroundColor: state.backgroundColor,
      };

      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      autoSaveTimerRef.current = window.setTimeout(() => {
        autoSaveTimerRef.current = null;
        useSceneStore.getState().triggerAutoSave();
      }, 2500);
    });

    return () => {
      unsubscribe();
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [storageHydrated, appMode, settings.autoSaveEnabled]);

  // Ouvrir automatiquement le panneau outils si un calque est sélectionné en édition
  useEffect(() => {
    if (selectedLayerId && appMode === 'edit' && rightPanel !== 'inspector') {
      setRightPanel('inspector');
    }
  }, [selectedLayerId, appMode]);

  // Point 4: Quitter / valider automatiquement le mode dessin de calque au clic en dehors (ou perte de fenêtre)
  useEffect(() => {
    if (!selectedLayerId || appMode !== 'edit') return;
    const handlePointerDownOutside = (e: PointerEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el) return;
      // Ne pas interrompre si une modale est ouverte ou si le clic est sur le canvas, les outils de dessin ou la liste des calques
      if (el.closest('[data-modal-open="true"]')) return;
      if (el.closest('#scene-canvas-container, #drawing-tools-panel, #scene-layer-manager, [data-layer-drawing-keep]')) {
        return;
      }
      useSceneStore.getState().selectLayer(null);
    };
    const handleWindowBlur = () => {
      useSceneStore.getState().selectLayer(null);
    };
    window.addEventListener('pointerdown', handlePointerDownOutside, true);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDownOutside, true);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [selectedLayerId, appMode]);

  // Point 5: Raccourcis clavier globaux du studio (Cmd/Ctrl+Z, Shift+Z / Y, S, D, P, Enter, Suppr, Escape — sans Espace!)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;
      const hasBlockingModal = Boolean(
        isCreateModalOpen ||
        isSlotsModalOpen ||
        isClearModalOpen ||
        editingLayer ||
        document.querySelector('[data-modal-open="true"]')
      );

      // Cmd/Ctrl + S : Sauvegarde locale rapide sur le slot actif (ou ouverture des slots)
      if (mod && key === 's') {
        e.preventDefault();
        if (hasBlockingModal) return;
        const st = useSceneStore.getState();
        const activeSlot = st.currentSlotId
          ? st.projectSlots.find((s) => s.id === st.currentSlotId)
          : undefined;
        if (activeSlot) {
          const res = st.saveProjectToSlot(activeSlot.name, activeSlot.id);
          if (res.success) {
            setSaveToast(`Enregistré : ${activeSlot.name}`);
            setTimeout(() => setSaveToast(null), 2200);
          } else if (res.quotaExceeded) {
            setIsSlotsModalOpen(true);
          }
        } else {
          setIsSlotsModalOpen(true);
        }
        return;
      }

      if (hasBlockingModal || isTyping) return;

      // Point 3: Empêcher la touche Espace d'activer un bouton de barre d'outils focalisé pendant le mode Play
      if (
        useSceneStore.getState().appMode === 'play' &&
        (e.code === 'Space' || e.key === ' ') &&
        tag === 'BUTTON'
      ) {
        e.preventDefault();
        target?.blur();
        return;
      }

      // Cmd/Ctrl + P ou Cmd/Ctrl + Enter : Basculer Play <-> Édition (Espace reste libre pour le saut)
      if (mod && (key === 'p' || e.key === 'Enter')) {
        e.preventDefault();
        const st = useSceneStore.getState();
        if (st.appMode === 'play') {
          st.setAppMode('edit');
        } else {
          (document.activeElement as HTMLElement | null)?.blur?.();
          if (st.selectedLayerId) st.selectLayer(null);
          if (st.snapPinCanvasPick) st.cancelSnapPinCanvasPick();
          st.setAppMode('play');
          setActiveView('canvas');
        }
        return;
      }

      // Échap : Annuler visée spawn/joint/snap -> Quitter Play -> Quitter dessin calque -> Désélectionner entité
      if (e.key === 'Escape') {
        const st = useSceneStore.getState();
        if (st.spawnCanvasPick) {
          st.cancelSpawnCanvasPick();
        } else if (st.jointCanvasPick) {
          st.cancelJointCanvasPick();
        } else if (st.snapPinCanvasPick) {
          st.cancelSnapPinCanvasPick();
        } else if (st.appMode === 'play') {
          st.setAppMode('edit');
        } else if (st.selectedLayerId) {
          st.selectLayer(null);
        } else if ((st.selectedEntityIds?.length || 0) > 0 || st.selectedEntityId) {
          st.selectEntity(null);
        }
        return;
      }

      // Les raccourcis d'édition ci-dessous ne s'appliquent qu'en mode Édition
      const st = useSceneStore.getState();
      if (st.appMode !== 'edit') return;

      // Cmd/Ctrl + Z : Annuler (Undo) / Cmd/Ctrl + Shift + Z ou Cmd/Ctrl + Y : Rétablir (Redo)
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          st.redoScene();
        } else {
          st.undoScene();
        }
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        st.redoScene();
        return;
      }

      // Cmd/Ctrl + D : Dupliquer l'entité ou la multi-sélection (hors mode dessin de calque)
      if (mod && key === 'd') {
        if (!st.selectedLayerId) {
          if ((st.selectedEntityIds?.length || 0) > 1) {
            e.preventDefault();
            st.batchDuplicateEntities(st.selectedEntityIds);
          } else if (st.selectedEntityId) {
            e.preventDefault();
            st.duplicateEntity(st.selectedEntityId);
          }
        }
        return;
      }

      // Suppr / Retour arrière : Supprimer l'entité ou la multi-sélection
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!st.selectedLayerId) {
          if ((st.selectedEntityIds?.length || 0) > 1) {
            e.preventDefault();
            st.batchDeleteEntities(st.selectedEntityIds);
          } else if (st.selectedEntityId) {
            e.preventDefault();
            st.deleteEntity(st.selectedEntityId);
          }
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isCreateModalOpen, isSlotsModalOpen, isClearModalOpen, editingLayer]);

  // Keyboard Event Listener in Play Mode (Down & Up phases)
  useEffect(() => {
    if (appMode !== 'play') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
      if (e.repeat) return; // Ignore continuous auto-repeat key events
      useSceneStore.getState().triggerKeyEvent(e.key, 'down', e.code);
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
      useSceneStore.getState().triggerKeyEvent(e.key, 'up', e.code);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [appMode]);

  // Continuous 60fps evaluation loop in Play mode when not on canvas (Scene handles canvas tick)
  useEffect(() => {
    if (appMode !== 'play' || activeView === 'canvas') return;
    let animId: number;
    const loop = () => {
      useSceneStore.getState().evaluateRules();
      animId = requestAnimationFrame(loop);
    };
    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [appMode, activeView]);

  const activeRulesCount = rules.filter((r) => r.enabled).length;
  const activeEntitiesCount = Object.keys(entities).length;

  const handleToggleRightPanel = (panel: 'inspector' | 'settings') => {
    if (panel === 'settings' && selectedLayerId) {
      selectLayer(null);
    }
    if (rightPanel === panel) {
      setRightPanel('none');
    } else {
      setRightPanel(panel);
    }
  };

  return (
    <div className={`h-dvh w-screen text-slate-900 font-sans flex flex-col overflow-hidden select-none transition-colors duration-300 ${
      appMode === 'play' && settings.playModeOverlay !== false ? 'bg-[#0b0e17]' : 'bg-[#edf0f5]'
    }`}>
      {/* Modal de création de dessin vectoriel */}
      <CreateEntityModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
      />

      {/* Overlay d'assombrissement du mode Play */}
      {appMode === 'play' && settings.playModeOverlay !== false && (
        <div
          className={`fixed inset-0 pointer-events-none z-20 transition-all duration-300 ${
            settings.playModeDimOpacity === 'light'
              ? 'bg-slate-950/45 backdrop-blur-[1px]'
              : settings.playModeDimOpacity === 'dark'
              ? 'bg-slate-950/85 backdrop-blur-xs'
              : 'bg-slate-950/65 backdrop-blur-[1px]'
          }`}
        />
      )}

      {/* --- TOP BAR (Ui 1.0 layout) --- */}
      <header className="h-16 px-4 sm:px-6 flex items-center justify-between shrink-0 z-30">
        {/* LEFT SECTION: ENTITIES / SCENE TOGGLE */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsEntitiesOpen(!isEntitiesOpen)}
            className={`px-4 py-2 rounded-2xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer shadow-xs ${
              isEntitiesOpen
                ? 'bg-[#181c2e] text-white border border-[#2a304e]'
                : 'bg-[#22273e] text-slate-300 hover:text-white hover:bg-[#1c2136] border border-[#2e3556]'
            }`}
          >
            {leftTab === 'scene' ? (
              <Layers className="w-4 h-4 text-indigo-400" strokeWidth={1.75} />
            ) : (
              <Shapes className="w-4 h-4 text-indigo-400" strokeWidth={1.75} />
            )}
            <span>{leftTab === 'scene' ? 'Scène' : 'Entités'}</span>
          </button>
        </div>

        {/* CENTER-LEFT SECTION: CANVAS / RULES TABS + FLOATING CONTROLS */}
        <div className="flex items-center gap-4">
          {/* Segmented View Tabs: Canvas & Rules */}
          <div className="flex items-center bg-[#1e233a] p-1 rounded-2xl border border-[#2e3556] shadow-xs">
            <button
              onClick={() => setActiveView('canvas')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeView === 'canvas'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" strokeWidth={2} />
              <span>Canvas</span>
            </button>

            <button
              onClick={() => {
                if (selectedLayerId) selectLayer(null);
                if (spawnCanvasPick) useSceneStore.getState().cancelSpawnCanvasPick();
                if (useSceneStore.getState().jointCanvasPick) {
                  useSceneStore.getState().cancelJointCanvasPick();
                }
                if (useSceneStore.getState().snapPinCanvasPick) {
                  useSceneStore.getState().cancelSnapPinCanvasPick();
                }
                if (useSceneStore.getState().pendingCatalogSpawnType) {
                  useSceneStore.getState().setPendingCatalogSpawnType(null);
                }
                setHasVisitedRules(true);
                setActiveView('rules');
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeView === 'rules'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500" strokeWidth={2} />
              <span>Rules</span>
            </button>
          </div>

          {/* Floating Circle Action Controls */}
          <div className="flex items-center gap-2 bg-[#1e233a] p-1 rounded-full border border-[#2e3556] shadow-xs">
            {/* Button 1: Edit Mode */}
            <button
              onPointerDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.currentTarget.blur();
                setAppMode('edit');
              }}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                appMode === 'edit'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-white/10'
              }`}
              title="Mode Édition"
            >
              <Pencil className="w-3.5 h-3.5" strokeWidth={2} />
            </button>

            {/* Button 2: Play Mode */}
            <button
              onPointerDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.currentTarget.blur();
                if (appMode === 'play') {
                  setAppMode('edit');
                } else {
                  (document.activeElement as HTMLElement | null)?.blur?.();
                  if (selectedLayerId) selectLayer(null);
                  if (useSceneStore.getState().snapPinCanvasPick) {
                    useSceneStore.getState().cancelSnapPinCanvasPick();
                  }
                  setAppMode('play');
                  setActiveView('canvas');
                }
              }}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                appMode === 'play'
                  ? 'bg-emerald-500 text-white shadow-sm ring-2 ring-emerald-400/40'
                  : 'text-slate-400 hover:text-white hover:bg-white/10'
              }`}
              title={appMode === 'play' ? "Repasser en mode Édition (Cmd/Ctrl+P ou Cmd/Ctrl+Entrée)" : "Mode Play (Cmd/Ctrl+P ou Cmd/Ctrl+Entrée)"}
            >
              <Play className="w-3.5 h-3.5 fill-current" strokeWidth={2} />
            </button>

            {/* Button 3: Reset Scene */}
            <button
              onPointerDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.currentTarget.blur();
                resetScene();
              }}
              className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-all cursor-pointer"
              title="Recharger la scène"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={2} />
            </button>

            {/* Button 4: Deselect / Close */}
            <button
              onPointerDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.currentTarget.blur();
                if (selectedLayerId) selectLayer(null);
                else if (selectedEntityId || selectedEntityIds.length > 0) selectEntity(null);
                else setIsClearModalOpen(true);
              }}
              className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-white/10 transition-all cursor-pointer"
              title={
                selectedLayerId
                  ? 'Terminer le dessin du calque'
                  : selectedEntityId || selectedEntityIds.length > 0
                  ? 'Désélectionner'
                  : 'Nettoyer la scène'
              }
            >
              <X className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* RIGHT SECTION: SLOTS, INSPECTOR & SETTINGS TABS */}
        <div className="flex items-center gap-2">
          {saveToast && (
            <span className="px-2.5 py-1 bg-emerald-500 text-white rounded-xl text-[11px] font-bold shadow-xs animate-in fade-in duration-150">
              {saveToast}
            </span>
          )}
          {!saveToast && lastAutoSaveAt && appMode === 'edit' && settings.autoSaveEnabled !== false && (
            <span
              className="hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[10px] font-semibold bg-[#22273e]/80 text-emerald-300 border border-emerald-500/30"
              title={`Brouillon Auto-Save local actualisé à ${new Date(lastAutoSaveAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`}
            >
              <Clock className="w-3 h-3" />
              <span>Auto {new Date(lastAutoSaveAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
            </span>
          )}
          {/* Slots / Mes Projets Button (Floppy Disk Icon Only) */}
          <button
            onClick={() => setIsSlotsModalOpen(true)}
            className="w-9 h-9 rounded-2xl flex items-center justify-center transition-all cursor-pointer shadow-xs bg-[#22273e] text-indigo-300 hover:text-white hover:bg-[#1c2136] border border-indigo-500/40 active:scale-95"
            title="Sauvegardes locales & Slots (Cmd/Ctrl+S)"
          >
            <Save className="w-4 h-4 text-indigo-400" strokeWidth={2} />
          </button>

          {/* Inspector Tab */}
          <button
            onClick={() => handleToggleRightPanel('inspector')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer shadow-xs ${
              rightPanel === 'inspector'
                ? 'bg-[#181c2e] text-white border border-[#2a304e]'
                : 'bg-[#22273e] text-slate-300 hover:text-white hover:bg-[#1c2136] border border-[#2e3556]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 text-indigo-400" strokeWidth={1.75} />
            <span className="hidden sm:inline">Inspector</span>
          </button>

          {/* Settings Tab */}
          <button
            onClick={() => handleToggleRightPanel('settings')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer shadow-xs ${
              rightPanel === 'settings'
                ? 'bg-[#181c2e] text-white border border-[#2a304e]'
                : 'bg-[#22273e] text-slate-300 hover:text-white hover:bg-[#1c2136] border border-[#2e3556]'
            }`}
          >
            <Settings className="w-4 h-4 text-indigo-400" strokeWidth={1.75} />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </header>

      {/* --- BANDEAU RÉCUPÉRATION AUTO-SAVE AU DÉMARRAGE --- */}
      {hasRecoveryDraftOnBoot && autoSaveDraft && appMode === 'edit' && (
        <div className="mx-3 sm:mx-6 mb-2 px-3.5 py-2 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-wrap items-center justify-between gap-2 shadow-2xs shrink-0 animate-in fade-in duration-150">
          <div className="flex items-center gap-2 text-xs text-emerald-950">
            <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              <strong>Brouillon Auto-Save trouvé</strong> ({new Date(autoSaveDraft.updatedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} • {autoSaveDraft.entitiesCount} entité(s), {autoSaveDraft.rulesCount} règle(s))
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const res = restoreAutoSaveDraft();
                if (res.success) {
                  setSaveToast('Brouillon restauré');
                  setTimeout(() => setSaveToast(null), 2200);
                }
              }}
              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-bold cursor-pointer shadow-2xs"
            >
              Restaurer
            </button>
            <button
              type="button"
              onClick={dismissRecoveryBanner}
              className="px-2.5 py-1 bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-xl text-[11px] font-semibold cursor-pointer"
            >
              Ignorer
            </button>
          </div>
        </div>
      )}

      {/* --- MAIN WORKSPACE WITH 3 ROUNDED FRAMES --- */}
      <div className="flex-1 flex gap-3 px-3 sm:px-6 pb-4 overflow-hidden min-h-0">
        {/* 1. LEFT DRAWER: ENTITIES & SCENE HIERARCHY */}
        {isEntitiesOpen && (
          <aside className="w-80 lg:w-96 bg-white rounded-3xl border border-slate-300/80 shadow-xs flex flex-col overflow-hidden shrink-0 transition-all">
            {/* Header with Segmented Switcher */}
            <div className="p-2.5 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between shrink-0 gap-2">
              <div className="flex items-center bg-slate-200/80 p-0.5 rounded-2xl flex-1">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedLayerId) selectLayer(null);
                    setLeftTab('entities');
                  }}
                  className={`flex-1 py-1.5 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    leftTab === 'entities'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Shapes className="w-3.5 h-3.5 text-indigo-600" strokeWidth={2} />
                  <span>Entités</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLeftTab('scene')}
                  className={`flex-1 py-1.5 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    leftTab === 'scene'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 text-indigo-600" strokeWidth={2} />
                  <span>Scène</span>
                  <span className="text-[10px] px-1.5 py-0.2 bg-slate-100 text-slate-600 rounded-full font-bold">
                    {activeEntitiesCount}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setIsEntitiesOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl cursor-pointer shrink-0"
                title="Masquer le panneau latéral"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3.5 flex-1 overflow-y-auto">
              {leftTab === 'entities' ? (
                <EntityGallery onOpenCreateModal={() => setIsCreateModalOpen(true)} />
              ) : (
                <SceneHierarchyList
                  onOpenCreateModal={() => setIsCreateModalOpen(true)}
                  onOpenDrawLayerModal={(layer, group) => setEditingLayer({ layer, group })}
                />
              )}
            </div>
          </aside>
        )}

        {/* 2. CENTER FRAME: CANVAS OR RULES (RuleBook stays mounted while hidden to preserve modal state) */}
        <main className={`flex-1 bg-white rounded-3xl border shadow-xs flex flex-col overflow-hidden min-w-0 transition-all duration-300 ${
          appMode === 'play'
            ? 'z-30 border-emerald-500/60 ring-4 ring-emerald-500/30 shadow-2xl'
            : 'border-slate-300/80 z-10'
        }`}>
          {/* Barre de Scènes (Multi-scènes) */}
          {(appMode === 'edit' || scenes.length > 1) && (
            <div className="px-3 py-1.5 bg-slate-50/95 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0 overflow-x-auto scrollbar-thin">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 px-1 shrink-0">
                  Scènes
                </span>
                {scenes.map((sc) => {
                  const isActive = sc.id === activeSceneId;
                  const isRenaming = editingSceneId === sc.id;
                  if (appMode === 'play') {
                    return (
                      <div
                        key={sc.id}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1.5 shrink-0 transition-all ${
                          isActive
                            ? 'bg-emerald-600 text-white shadow-2xs'
                            : 'bg-slate-200/70 text-slate-500'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                          style={{ backgroundColor: sc.backgroundColor || '#ffffff' }}
                        />
                        <span className="truncate max-w-[120px]">{sc.name}</span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={sc.id}
                      onClick={() => {
                        if (!isActive && !isRenaming) {
                          setEditingSceneId(null);
                          switchScene(sc.id);
                        }
                      }}
                      onDoubleClick={() => {
                        setEditingSceneId(sc.id);
                        setEditingSceneName(sc.name);
                      }}
                      className={`group px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1.5 shrink-0 border transition-all cursor-pointer ${
                        isActive
                          ? 'bg-white text-indigo-700 border-indigo-300 shadow-2xs'
                          : 'bg-slate-200/50 text-slate-600 border-transparent hover:bg-white hover:border-slate-200 hover:text-slate-900'
                      }`}
                      title={isActive ? 'Double-cliquer pour renommer cette scène' : `Ouvrir ${sc.name}`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                        style={{ backgroundColor: sc.backgroundColor || '#ffffff' }}
                      />
                      {isRenaming ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (editingSceneName.trim()) {
                              renameScene(sc.id, editingSceneName.trim());
                            }
                            setEditingSceneId(null);
                          }}
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            autoFocus
                            value={editingSceneName}
                            onChange={(e) => setEditingSceneName(e.target.value)}
                            onBlur={() => {
                              if (editingSceneName.trim()) {
                                renameScene(sc.id, editingSceneName.trim());
                              }
                              setEditingSceneId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                setEditingSceneId(null);
                              }
                            }}
                            className="w-24 px-1.5 py-0.2 bg-indigo-50 border border-indigo-300 rounded-md text-[11px] font-bold text-slate-900 outline-none"
                          />
                          <button
                            type="submit"
                            className="p-0.5 text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer"
                            title="Valider"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <span className="truncate max-w-[120px]">{sc.name}</span>
                          {isActive && (
                            <div className="flex items-center gap-0.5 ml-0.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingSceneId(sc.id);
                                  setEditingSceneName(sc.name);
                                }}
                                className="p-0.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded cursor-pointer"
                                title="Renommer la scène"
                              >
                                <Pencil className="w-2.5 h-2.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  duplicateScene(sc.id);
                                }}
                                className="p-0.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded cursor-pointer"
                                title="Dupliquer cette scène"
                              >
                                <Copy className="w-2.5 h-2.5" />
                              </button>
                              {scenes.length > 1 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    deleteScene(sc.id);
                                  }}
                                  className="p-0.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                  title="Supprimer cette scène"
                                >
                                  <Trash2 className="w-2.5 h-2.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}

                {appMode === 'edit' && (
                  <button
                    type="button"
                    onClick={() => createScene()}
                    className="px-2 py-1 rounded-xl text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                    title="Créer une nouvelle scène"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Scène</span>
                  </button>
                )}
              </div>

              {appMode === 'edit' && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Contrôles navigation caméra éditeur (Zoom / Main / Recentrer) */}
                  <div className="flex items-center gap-0.5 px-1.5 py-0.5 bg-white border border-slate-200 rounded-xl text-[11px] font-bold text-slate-700">
                    <button
                      type="button"
                      onClick={() =>
                        setEditorCamera({ zoom: clampCameraZoom(editorCamera.zoom / 1.2) })
                      }
                      className="p-1 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                      title="Dézoomer l'éditeur"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorCamera({ zoom: 1 })}
                      className="px-1 py-0.5 rounded-lg hover:bg-slate-100 font-mono text-[10px] tabular-nums min-w-[38px] text-center cursor-pointer"
                      title="Réinitialiser le zoom à 100%"
                    >
                      {Math.round(editorCamera.zoom * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditorCamera({ zoom: clampCameraZoom(editorCamera.zoom * 1.2) })
                      }
                      className="p-1 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                      title="Zoomer l'éditeur"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <div className="w-px h-3.5 bg-slate-200 mx-0.5" />
                    <button
                      type="button"
                      onClick={() => setEditorPanToolActive(!editorPanToolActive)}
                      className={`flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                        editorPanToolActive
                          ? 'bg-sky-600 text-white shadow-2xs'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                      title="Outil Main : déplacer la vue caméra (ou maintenir Espace / clic molette)"
                    >
                      <Hand className="w-3 h-3" />
                      <span className="hidden md:inline">Main</span>
                    </button>
                    {(editorCamera.x !== 0 || editorCamera.y !== 0 || Math.abs(editorCamera.zoom - 1) > 0.01) && (
                      <button
                        type="button"
                        onClick={() => resetEditorCamera()}
                        className="flex items-center gap-1 px-1.5 py-0.5 ml-0.5 rounded-lg text-[10px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
                        title="Recentrer la vue caméra éditeur (0, 0 · 100%)"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span className="hidden lg:inline">Recentrer</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsCameraModalOpen(true)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors ${
                      cameraConfig?.worldMode === 'custom' || (cameraConfig?.followMode && cameraConfig.followMode !== 'none')
                        ? 'bg-sky-50 text-sky-700 border-sky-300 hover:bg-sky-100'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                    }`}
                    title="Configurer la caméra, le suivi de cible et les dimensions du monde de cette scène"
                  >
                    <Camera className="w-3.5 h-3.5 text-sky-600" />
                    <span>
                      {cameraConfig?.worldMode === 'custom'
                        ? `Monde ${cameraConfig.worldWidth}×${cameraConfig.worldHeight}`
                        : 'Caméra'}
                    </span>
                  </button>
                  <label
                    className="flex items-center gap-1.5 px-2 py-0.5 bg-white border border-slate-200 rounded-xl text-[10px] font-bold text-slate-600 cursor-pointer hover:border-slate-300"
                    title="Couleur de fond de cette scène"
                  >
                    <span>Fond</span>
                    <input
                      type="color"
                      value={backgroundColor || '#ffffff'}
                      onChange={(e) => setSceneBackgroundColor(e.target.value)}
                      className="w-4 h-4 rounded cursor-pointer border-0 p-0 bg-transparent"
                    />
                  </label>
                  {backgroundColor && backgroundColor.toLowerCase() !== '#ffffff' && (
                    <button
                      type="button"
                      onClick={() => setSceneBackgroundColor('#ffffff')}
                      className="px-1.5 py-0.5 text-[10px] font-bold text-slate-500 hover:text-slate-800 bg-slate-200/70 hover:bg-slate-200 rounded-lg cursor-pointer"
                      title="Réinitialiser le fond blanc"
                    >
                      Blanc
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {activeView === 'canvas' && (
            <div className="flex-1 relative flex items-center justify-center min-h-0 overflow-hidden">
              <Scene onOpenCreateModal={() => setIsCreateModalOpen(true)} />
            </div>
          )}
          {(hasVisitedRules || activeView === 'rules') && (
            <div
              className={`flex-1 p-4 sm:p-6 overflow-hidden flex flex-col min-h-0 ${
                activeView === 'rules' ? '' : 'hidden'
              }`}
            >
              <RuleBook />
            </div>
          )}
        </main>

        {/* 3. RIGHT DRAWER: INSPECTOR, DRAWING TOOLS OR SETTINGS */}
        {rightPanel !== 'none' && (
          <aside className="w-80 lg:w-96 bg-white rounded-3xl border border-slate-300/80 shadow-xs flex flex-col overflow-hidden shrink-0 transition-all">
            <div className="p-3.5 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between shrink-0">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                {selectedLayerId ? (
                  <>
                    <Pencil className="w-4 h-4 text-indigo-600" strokeWidth={2} />
                    Dessin Décor
                  </>
                ) : rightPanel === 'inspector' ? (
                  <>
                    <SlidersHorizontal className="w-4 h-4 text-slate-700" strokeWidth={2} />
                    Inspecteur d'Entité
                  </>
                ) : (
                  <>
                    <Settings className="w-4 h-4 text-slate-700" strokeWidth={2} />
                    Paramètres
                  </>
                )}
              </span>
              <button
                onClick={() => {
                  if (selectedLayerId) selectLayer(null);
                  setRightPanel('none');
                }}
                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-4 flex-1 overflow-y-auto">
              {selectedLayerId ? (
                <DrawingToolsPanel
                  onUndo={() => undoScene()}
                  onRedo={() => redoScene()}
                  canUndo={sceneUndoCount > 0}
                  canRedo={sceneRedoCount > 0}
                  onClearLayer={() => {
                    useSceneStore.getState().setLayerVectorPaths(selectedLayerId, []);
                  }}
                  onClose={() => selectLayer(null)}
                />
              ) : rightPanel === 'inspector' ? (
                <Inspector />
              ) : (
                <SettingsPanel
                  onOpenClearModal={() => setIsClearModalOpen(true)}
                  onOpenSlotsModal={() => setIsSlotsModalOpen(true)}
                />
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Modal de Sauvegardes Locales (Slots) */}
      <ProjectSlotsModal
        isOpen={isSlotsModalOpen}
        onClose={() => setIsSlotsModalOpen(false)}
      />

      {/* Modal de dessin pour calque de décor (Background / Foreground) */}
      {editingLayer && (
        <FullScreenDrawingModal
          title={`Dessiner : ${editingLayer.layer.name}`}
          subtitle={`Groupe : ${editingLayer.group.name} (${editingLayer.group.kind === 'background' ? 'Arrière-plan' : 'Premier-plan'})`}
          currentEditingStateName={editingLayer.layer.name}
          initialPaths={editingLayer.layer.vectorPaths || EMPTY_LIST}
          onSave={(paths) => {
            setLayerVectorPaths(editingLayer.layer.id, paths);
            setEditingLayer(null);
          }}
          onClose={() => setEditingLayer(null)}
        />
      )}

      {isCameraModalOpen && <SceneCameraModal onClose={() => setIsCameraModalOpen(false)} />}

      {/* Nettoyage Modal */}
      {isClearModalOpen && (
        <div
          data-modal-open="true"
          className="fixed inset-x-0 top-16 bottom-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center px-3 sm:px-6 pb-4"
        >
          <div className="bg-white rounded-3xl border border-slate-200 p-6 max-w-md w-full max-h-full overflow-y-auto shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-rose-100 text-rose-600 rounded-xl">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Nettoyer la Scène / Projet</h3>
                  <p className="text-xs text-slate-500">Choisissez l'option souhaitée :</p>
                </div>
              </div>
              <button
                onClick={() => setIsClearModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <button
                onClick={() => {
                  clearAllEntities();
                  setIsClearModalOpen(false);
                }}
                className="w-full text-left p-3.5 bg-slate-50 hover:bg-rose-50/60 border border-slate-200 hover:border-rose-300 rounded-2xl transition-all cursor-pointer group"
              >
                <div className="text-xs font-bold text-slate-800 group-hover:text-rose-700 flex items-center gap-2">
                  🧹 Vider le Canvas
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Supprime tous les objets posés sur la scène. Conserve vos règles Storyboard.
                </div>
              </button>

              <button
                onClick={() => {
                  clearProject();
                  setIsClearModalOpen(false);
                }}
                className="w-full text-left p-3.5 bg-slate-50 hover:bg-rose-50/60 border border-slate-200 hover:border-rose-300 rounded-2xl transition-all cursor-pointer group"
              >
                <div className="text-xs font-bold text-slate-800 group-hover:text-rose-700 flex items-center gap-2">
                  💥 Réinitialiser Tout le Projet
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Efface les objets sur la scène ET supprime toutes les règles Storyboard.
                </div>
              </button>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setIsClearModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
