import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  FilePlus2,
  FolderOpen,
  Keyboard,
  LayoutGrid,
  LoaderCircle,
  Music2,
  Package,
  Play,
  Save,
  SaveAll,
  Undo2,
  Redo2,
  Upload,
} from 'lucide-react';
import { Arrangement } from '@/components/Arrangement';
import {
  CommandPalette,
  type CommandPaletteItem,
} from '@/components/CommandPalette';
import { LoopLab } from '@/components/LoopLab';
import { MissingSourcesDialog } from '@/components/MissingSourcesDialog';
import { RecoveryDialog } from '@/components/RecoveryDialog';
import { Sidebar } from '@/components/Sidebar';
import { TagEditorDialog } from '@/components/TagEditorDialog';
import { ToastHost } from '@/components/ToastHost';
import { TopBar } from '@/components/TopBar';
import { UserGuideDialog, type GuideChapter } from '@/components/UserGuideDialog';
import { UnsavedDialog } from '@/components/UnsavedDialog';
import { WelcomeTour } from '@/components/WelcomeTour';
import {
  copySelectedClips,
  cutSelectedClips,
  deleteSelectedClips,
  duplicateSelectedClips,
  pasteClipsAtPlayhead,
  selectAllClips,
} from '@/actions/arrangementActions';
import { importAudioWithDialog, importDroppedFiles } from '@/actions/importAudio';
import {
  clearAutosave,
  readAutosave,
  writeAutosave,
  type AutosaveRecord,
} from '@/actions/autosave';
import {
  newProject,
  openProject,
  openProjectAtPath,
  openDemoProjectAtPath,
  restoreAutosave,
  savePortableProjectCopy,
  saveProject,
} from '@/actions/projectActions';
import { stopPlayback, toggleLoopPlayback, toggleSongPlayback } from '@/actions/playback';
import { useI18n } from '@/i18n/I18nProvider';
import type { DemoProjectSummary } from '@shared/types';
import { useProjectStore } from '@/store/projectStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';

type PendingIntent =
  | { kind: 'new' }
  | { kind: 'open' }
  | { kind: 'close' }
  | { kind: 'open-recent'; path: string }
  | { kind: 'demo'; path: string };

function cleanupSelections(): void {
  const project = useProjectStore.getState();
  const ui = useUiStore.getState();
  const patch: {
    selectedSourceId?: string | null;
    selectedLoopId?: string | null;
    selectedClipId?: string | null;
    selectedClipIds?: string[];
    selectedTrackId?: string | null;
  } = {};
  const firstSource = project.sources[0] ?? null;
  const sourceStillExists = ui.selectedSourceId
    ? project.sources.some((source) => source.id === ui.selectedSourceId)
    : false;
  if (!sourceStillExists) {
    if (firstSource) {
      patch.selectedSourceId = firstSource.id;
      patch.selectedLoopId = null;
    } else {
      patch.selectedSourceId = null;
      patch.selectedLoopId = null;
    }
  }
  if (ui.selectedLoopId && !project.loops.some((loop) => loop.id === ui.selectedLoopId)) {
    patch.selectedLoopId = null;
  }
  const validClipIds = new Set(project.clips.map((clip) => clip.id));
  const nextClipIds = ui.selectedClipIds.filter((id) => validClipIds.has(id));
  if (
    ui.selectedClipId &&
    validClipIds.has(ui.selectedClipId) &&
    !nextClipIds.includes(ui.selectedClipId)
  ) {
    nextClipIds.push(ui.selectedClipId);
  }
  const nextPrimaryClipId =
    ui.selectedClipId && validClipIds.has(ui.selectedClipId)
      ? ui.selectedClipId
      : nextClipIds[nextClipIds.length - 1] ?? null;
  if (nextClipIds.length !== ui.selectedClipIds.length) {
    patch.selectedClipIds = nextClipIds;
  }
  if (nextPrimaryClipId !== ui.selectedClipId) {
    patch.selectedClipId = nextPrimaryClipId;
  }
  const firstTrack = project.tracks[0] ?? null;
  const trackStillExists = ui.selectedTrackId
    ? project.tracks.some((track) => track.id === ui.selectedTrackId)
    : false;
  if (!trackStillExists) {
    patch.selectedTrackId = firstTrack?.id ?? null;
  }
  if (Object.keys(patch).length === 0) return;
  useUiStore.setState(patch);
  if (patch.selectedSourceId && firstSource) {
    useUiStore.getState().ensureRegion(firstSource, project.timeSignature);
    const region = useUiStore.getState().regions[firstSource.id];
    const transport = useTransportStore.getState();
    if (region && transport.playingMode === 'idle' && !transport.preparingSong) {
      transport.seekLoop(region.start);
    }
  }
}

export default function App() {
  const { t } = useI18n();
  const view = useUiStore((state) => state.view);
  const busy = useUiStore((state) => state.busy);
  const projectName = useProjectStore((state) => state.name);
  const dirty = useProjectStore((state) => state.dirty);
  const canUndo = useProjectStore((state) => state.past.length > 0);
  const canRedo = useProjectStore((state) => state.future.length > 0);
  const playingMode = useTransportStore((state) => state.playingMode);
  const [pendingIntent, setPendingIntent] = useState<PendingIntent | null>(null);
  const [guardSaving, setGuardSaving] = useState(false);
  const [guideChapter, setGuideChapter] = useState<GuideChapter | null>(null);
  const [recoveryRecord, setRecoveryRecord] = useState<AutosaveRecord | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [fileDropActive, setFileDropActive] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [tagEditorLoopId, setTagEditorLoopId] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [demoProjects, setDemoProjects] = useState<DemoProjectSummary[]>([]);
  const tagEditorLoop = useProjectStore((state) =>
    tagEditorLoopId
      ? state.loops.find((loop) => loop.id === tagEditorLoopId) ?? null
      : null,
  );
  const dragDepth = useRef(0);

  const executeIntent = useCallback((intent: PendingIntent) => {
    if (intent.kind === 'close') {
      window.loopi.confirmClose();
    } else if (intent.kind === 'open') {
      void openProject();
    } else if (intent.kind === 'open-recent') {
      void openProjectAtPath(intent.path);
    } else if (intent.kind === 'demo') {
      void openDemoProjectAtPath(intent.path);
    } else {
      newProject();
    }
  }, []);

  const closeTour = useCallback(() => {
    useUiStore.getState().setTourSeen(true);
    setTourOpen(false);
  }, []);

  const requestGuarded = useCallback(
    (intent: PendingIntent) => {
      if (useProjectStore.getState().dirty) {
        setPendingIntent(intent);
      } else {
        executeIntent(intent);
      }
    },
    [executeIntent],
  );

  useEffect(() => {
    const record = readAutosave();
    if (record) setRecoveryRecord(record);
    if (!record && !useUiStore.getState().tourSeen) {
      setTourOpen(true);
    }

    let timer: number | null = null;
    const unsubscribe = useProjectStore.subscribe((state) => {
      if (!state.dirty) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        const current = useProjectStore.getState();
        if (current.dirty) {
          writeAutosave(current, current.projectPath);
        }
      }, 900);
    });
    const onBeforeUnload = () => {
      const current = useProjectStore.getState();
      if (current.dirty) {
        writeAutosave(current, current.projectPath);
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      unsubscribe();
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  useEffect(() => {
    let active = true;
    window.loopi
      .listDemoProjects()
      .then((demos) => {
        if (active) setDemoProjects(demos);
      })
      .catch(() => {
        if (active) setDemoProjects([]);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (tagEditorLoopId && !tagEditorLoop) {
      setTagEditorLoopId(null);
    }
  }, [tagEditorLoopId, tagEditorLoop]);

  // Stop any playback when the project's audio content changes, and repair
  // selections that point at removed sources, loops, clips, or tracks.
  useEffect(() => {
    let lastAudioRevision = useProjectStore.getState().audioRevision;
    cleanupSelections();
    const unsubscribe = useProjectStore.subscribe((state, previous) => {
      if (state.audioRevision !== lastAudioRevision) {
        lastAudioRevision = state.audioRevision;
        const transport = useTransportStore.getState();
        if (transport.playingMode !== 'idle' || transport.preparingSong) {
          transport.stopAll();
        }
      }
      if (
        state.sources !== previous.sources ||
        state.loops !== previous.loops ||
        state.tracks !== previous.tracks ||
        state.clips !== previous.clips
      ) {
        cleanupSelections();
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (playingMode !== 'loop' && playingMode !== 'song') return;
    let frame = 0;
    const tick = () => {
      useTransportStore.getState().refreshPlayback();
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [playingMode]);

  useEffect(() => {
    document.title = `${projectName || t('project.untitled')}${dirty ? ' •' : ''} — Loopi`;
  }, [dirty, projectName, t]);

  useEffect(() => {
    const removeListener = window.loopi.onCloseRequested(() => {
      if (document.querySelector('.modal-backdrop')) return;
      if (useUiStore.getState().busy) return;
      requestGuarded({ kind: 'close' });
    });
    return removeListener;
  }, [requestGuarded]);

  // Global keyboard shortcuts. Global transport Space intentionally wins over
  // focused buttons; typing fields and open dialogs are left alone.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('.modal-backdrop')) return;
      if (useUiStore.getState().busy) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      const typing =
        Boolean(target) &&
        (tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target?.isContentEditable === true);
      if (
        document.querySelector(
          '.dropdown-menu, .source-settings-popover, .library-filter-popover, .context-menu',
        )
      ) {
        return;
      }
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (modifier) {
        if (event.repeat) return;
        if (key === 's') {
          event.preventDefault();
          void saveProject(event.shiftKey);
          return;
        }
        if (key === 'o') {
          event.preventDefault();
          requestGuarded({ kind: 'open' });
          return;
        }
        if (key === 'n') {
          event.preventDefault();
          requestGuarded({ kind: 'new' });
          return;
        }
        if (key === 'k') {
          event.preventDefault();
          setCommandPaletteOpen(true);
          return;
        }
        if (typing) return;
        if (key === 'z') {
          event.preventDefault();
          if (event.shiftKey) {
            useProjectStore.getState().redo();
          } else {
            useProjectStore.getState().undo();
          }
          return;
        }
        if (key === 'y') {
          event.preventDefault();
          useProjectStore.getState().redo();
          return;
        }
        if (key === 'a') {
          if (useUiStore.getState().view !== 'arrange') return;
          event.preventDefault();
          selectAllClips();
          return;
        }
        if (key === 'c') {
          if (useUiStore.getState().view !== 'arrange') return;
          event.preventDefault();
          copySelectedClips();
          return;
        }
        if (key === 'x') {
          if (useUiStore.getState().view !== 'arrange') return;
          event.preventDefault();
          cutSelectedClips();
          return;
        }
        if (key === 'v') {
          if (useUiStore.getState().view !== 'arrange') return;
          event.preventDefault();
          pasteClipsAtPlayhead();
          return;
        }
        if (key === 'd') {
          const ui = useUiStore.getState();
          if (ui.view === 'arrange' && ui.selectedClipIds.length > 0) {
            event.preventDefault();
            duplicateSelectedClips();
          }
          return;
        }
        return;
      }

      if (typing) return;

      if (event.key === 'F1') {
        event.preventDefault();
        setGuideChapter('quickStart');
        return;
      }

      if (event.key === ' ') {
        if (event.repeat) return;
        event.preventDefault();
        const ui = useUiStore.getState();
        if (ui.view === 'loop') {
          void toggleLoopPlayback();
        } else {
          void toggleSongPlayback();
        }
        return;
      }

      if (event.key === 'Escape') {
        if (event.repeat) return;
        const transport = useTransportStore.getState();
        if (transport.playingMode !== 'idle' || transport.preparingSong) {
          stopPlayback();
          event.preventDefault();
        }
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        const ui = useUiStore.getState();
        if (ui.view === 'arrange' && ui.selectedClipIds.length > 0) {
          event.preventDefault();
          deleteSelectedClips();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [requestGuarded]);

  // Accept audio files dropped anywhere on the window.
  useEffect(() => {
    const hasFiles = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes('Files');
    const canAccept = () =>
      !document.querySelector('.modal-backdrop') && !useUiStore.getState().busy;
    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      dragDepth.current += 1;
      if (canAccept()) setFileDropActive(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const onDragLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setFileDropActive(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current = 0;
      setFileDropActive(false);
      if (!canAccept()) return;
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length > 0) {
        void importDroppedFiles(files);
      }
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  const commands = useMemo<CommandPaletteItem[]>(() => {
    const items: CommandPaletteItem[] = [
      {
        id: 'import',
        title: t('topbar.importAudio'),
        keywords: 'import audio file',
        icon: <Upload size={16} />,
        onSelect: () => {
          void importAudioWithDialog();
        },
      },
      {
        id: 'new',
        title: t('topbar.newProject'),
        keywords: 'new project',
        icon: <FilePlus2 size={16} />,
        shortcut: 'Ctrl+N',
        onSelect: () => requestGuarded({ kind: 'new' }),
      },
      {
        id: 'open',
        title: t('commandPalette.openProject'),
        keywords: 'open project file',
        icon: <FolderOpen size={16} />,
        shortcut: 'Ctrl+O',
        onSelect: () => requestGuarded({ kind: 'open' }),
      },
      {
        id: 'save',
        title: t('topbar.save'),
        keywords: 'save project',
        icon: <Save size={16} />,
        shortcut: 'Ctrl+S',
        onSelect: () => {
          void saveProject(false);
        },
      },
      {
        id: 'save-as',
        title: t('topbar.saveAs'),
        keywords: 'save project as',
        icon: <SaveAll size={16} />,
        shortcut: 'Ctrl+Shift+S',
        onSelect: () => {
          void saveProject(true);
        },
      },
      {
        id: 'save-portable',
        title: t('topbar.savePortable'),
        keywords: 'save portable copy embed audio',
        icon: <Package size={16} />,
        onSelect: () => {
          void savePortableProjectCopy();
        },
      },
      {
        id: 'view-loop',
        title: t('commandPalette.switchLoop'),
        keywords: 'loop lab view workspace',
        icon: <Music2 size={16} />,
        onSelect: () => {
          useTransportStore.getState().stopAll();
          const ui = useUiStore.getState();
          ui.setView('loop');
          ui.setSidebarTab('sources');
        },
      },
      {
        id: 'view-arrange',
        title: t('commandPalette.switchArrange'),
        keywords: 'arrangement timeline mix view',
        icon: <LayoutGrid size={16} />,
        onSelect: () => {
          useTransportStore.getState().stopAll();
          const ui = useUiStore.getState();
          ui.setView('arrange');
          ui.setSidebarTab('loops');
        },
      },
      {
        id: 'tour',
        title: t('tour.open'),
        keywords: 'welcome tour onboarding help',
        icon: <Compass size={16} />,
        onSelect: () => setTourOpen(true),
      },
      {
        id: 'guide',
        title: t('commandPalette.openGuide'),
        keywords: 'user guide help manual',
        icon: <BookOpen size={16} />,
        shortcut: 'F1',
        onSelect: () => setGuideChapter('quickStart'),
      },
      {
        id: 'shortcuts',
        title: t('commandPalette.openShortcuts'),
        keywords: 'keyboard shortcuts keys',
        icon: <Keyboard size={16} />,
        onSelect: () => setGuideChapter('shortcuts'),
      },
      ...demoProjects.map((demo) => ({
        id: `demo-${demo.id}`,
        title: t('commandPalette.openDemo', { name: demo.name }),
        keywords: `demo example built-in ${demo.name}`,
        icon: <Play size={16} />,
        onSelect: () => requestGuarded({ kind: 'demo', path: demo.path }),
      })),
      {
        id: 'undo',
        title: t('topbar.undo'),
        keywords: 'undo history',
        icon: <Undo2 size={16} />,
        shortcut: 'Ctrl+Z',
        disabled: !canUndo,
        onSelect: () => useProjectStore.getState().undo(),
      },
      {
        id: 'redo',
        title: t('topbar.redo'),
        keywords: 'redo history',
        icon: <Redo2 size={16} />,
        shortcut: 'Ctrl+Y',
        disabled: !canRedo,
        onSelect: () => useProjectStore.getState().redo(),
      },
    ];
    return items;
  }, [canRedo, canUndo, demoProjects, requestGuarded, t]);

  const handleGuardSave = async () => {
    if (!pendingIntent) return;
    const intent = pendingIntent;
    setGuardSaving(true);
    const saved = await saveProject(false);
    setGuardSaving(false);
    if (!saved) return;
    setPendingIntent(null);
    executeIntent(intent);
  };

  const handleGuardDiscard = () => {
    const intent = pendingIntent;
    setPendingIntent(null);
    clearAutosave();
    if (intent) executeIntent(intent);
  };

  const handleRecoveryRestore = async () => {
    if (!recoveryRecord || recoveryBusy) return;
    setRecoveryBusy(true);
    const restored = await restoreAutosave(recoveryRecord);
    setRecoveryBusy(false);
    if (restored) {
      setRecoveryRecord(null);
    }
  };

  const handleRecoveryDiscard = () => {
    clearAutosave();
    setRecoveryRecord(null);
  };

  return (
    <div className="app">
      <TopBar
        onRequestNew={() => requestGuarded({ kind: 'new' })}
        onRequestOpen={() => requestGuarded({ kind: 'open' })}
        onOpenRecent={(path) =>
          requestGuarded({ kind: 'open-recent', path })
        }
        onImportAudio={() => {
          void importAudioWithDialog();
        }}
        onShowGuide={(chapter) => setGuideChapter(chapter)}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenTour={() => setTourOpen(true)}
      />

      <div className="app-body">
        <Sidebar onEditLoopTags={setTagEditorLoopId} />
        <main className="workspace-host" data-tour="workspace">
          {view === 'loop' ? (
            <LoopLab
              onOpenGuide={() => setGuideChapter('quickStart')}
              onOpenTour={() => setTourOpen(true)}
              demos={demoProjects}
              onOpenDemo={(demo) =>
                requestGuarded({ kind: 'demo', path: demo.path })
              }
            />
          ) : (
            <Arrangement />
          )}
        </main>
      </div>

      {busy ? (
        <div className="blocking-overlay" role="status" aria-live="polite">
          <div className="blocking-card">
            <LoaderCircle size={22} className="spin" />
            <span>{t(busy.messageKey, busy.params)}</span>
          </div>
        </div>
      ) : null}

      {fileDropActive ? (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-card">
            <span className="drop-icon">
              <Upload size={28} />
            </span>
            <strong>{t('drop.title')}</strong>
            <span>{t('drop.subtitle')}</span>
          </div>
        </div>
      ) : null}

      <UnsavedDialog
        open={pendingIntent !== null}
        saving={guardSaving}
        onSave={() => {
          void handleGuardSave();
        }}
        onDiscard={handleGuardDiscard}
        onCancel={() => setPendingIntent(null)}
      />

      <MissingSourcesDialog />

      <RecoveryDialog
        open={recoveryRecord !== null}
        record={recoveryRecord}
        busy={recoveryBusy}
        onRestore={() => {
          void handleRecoveryRestore();
        }}
        onDiscard={handleRecoveryDiscard}
      />

      <UserGuideDialog
        open={guideChapter !== null}
        initialChapter={guideChapter ?? 'quickStart'}
        onClose={() => setGuideChapter(null)}
      />

      <TagEditorDialog
        open={tagEditorLoopId !== null}
        loop={tagEditorLoop}
        onClose={() => setTagEditorLoopId(null)}
      />

      <WelcomeTour open={tourOpen} onClose={closeTour} />

      <CommandPalette
        open={commandPaletteOpen}
        items={commands}
        onClose={() => setCommandPaletteOpen(false)}
      />

      <ToastHost />
    </div>
  );
}
