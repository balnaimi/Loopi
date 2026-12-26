import {
  BookOpen,
  Command,
  Compass,
  FilePlus2,
  FolderOpen,
  History,
  Keyboard,
  Languages,
  MoreHorizontal,
  Package,
  Redo2,
  Save,
  SaveAll,
  Undo2,
  Unlink,
  Upload,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { DropdownMenu, type DropdownMenuItem } from './DropdownMenu';
import { GrooveSettings } from './GrooveSettings';
import { NumberField } from './NumberField';
import { useI18n } from '@/i18n/I18nProvider';
import { fileBaseName, formatBpm } from '@shared/util';
import { savePortableProjectCopy, saveProject } from '@/actions/projectActions';
import { useProjectStore } from '@/store/projectStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';
import type { GuideChapter } from './UserGuideDialog';

interface TopBarProps {
  onRequestNew: () => void;
  onRequestOpen: () => void;
  onOpenRecent: (path: string) => void;
  onImportAudio: () => void;
  onShowGuide: (chapter: GuideChapter) => void;
  onOpenCommandPalette: () => void;
  onOpenTour: () => void;
}

export function TopBar({
  onRequestNew,
  onRequestOpen,
  onOpenRecent,
  onImportAudio,
  onShowGuide,
  onOpenCommandPalette,
  onOpenTour,
}: TopBarProps) {
  const { t, languages, language, setLanguage } = useI18n();
  const projectName = useProjectStore((state) => state.name);
  const projectBpm = useProjectStore((state) => state.bpm);
  const dirty = useProjectStore((state) => state.dirty);
  const canUndo = useProjectStore((state) => state.past.length > 0);
  const canRedo = useProjectStore((state) => state.future.length > 0);
  const setProjectName = useProjectStore((state) => state.setProjectName);
  const setProjectBpm = useProjectStore((state) => state.setProjectBpm);
  const undo = useProjectStore((state) => state.undo);
  const redo = useProjectStore((state) => state.redo);
  const view = useUiStore((state) => state.view);
  const setView = useUiStore((state) => state.setView);
  const setSidebarTab = useUiStore((state) => state.setSidebarTab);
  const recentProjects = useUiStore((state) => state.recentProjects);
  const missingSourceIds = useUiStore((state) => state.missingSourceIds);
  const setRelinkDialogOpen = useUiStore((state) => state.setRelinkDialogOpen);
  const activeLanguage = languages.find((pack) => pack.code === language);

  const switchView = (next: 'loop' | 'arrange') => {
    if (next === view) return;
    useTransportStore.getState().stopAll();
    setView(next);
    setSidebarTab(next === 'arrange' ? 'loops' : 'sources');
  };

  const languageItems: DropdownMenuItem[] = languages.map((pack) => ({
    key: `language-${pack.code}`,
    label: pack.meta.languageName,
    active: pack.code === language,
    onSelect: () => setLanguage(pack.code),
  }));

  const menuItems: DropdownMenuItem[] = [
    {
      key: 'new',
      label: t('topbar.newProject'),
      icon: <FilePlus2 size={16} />,
      shortcut: 'Ctrl+N',
      onSelect: onRequestNew,
    },
    {
      key: 'save-as',
      label: t('topbar.saveAs'),
      icon: <SaveAll size={16} />,
      shortcut: 'Ctrl+Shift+S',
      onSelect: () => {
        void saveProject(true);
      },
    },
    {
      key: 'save-portable',
      label: t('topbar.savePortable'),
      icon: <Package size={16} />,
      onSelect: () => {
        void savePortableProjectCopy();
      },
    },
    {
      key: 'import',
      label: t('topbar.importAudio'),
      icon: <Upload size={16} />,
      onSelect: onImportAudio,
    },
    {
      key: 'commands',
      label: t('topbar.commandPalette'),
      icon: <Command size={16} />,
      shortcut: 'Ctrl+K',
      separatorBefore: true,
      onSelect: onOpenCommandPalette,
    },
    ...(recentProjects.length > 0
      ? [
          {
            key: 'recent-heading',
            label: t('topbar.recentProjects'),
            icon: <History size={16} />,
            disabled: true,
            separatorBefore: true,
            onSelect: () => undefined,
          },
          ...recentProjects.slice(0, 5).map((path, index) => ({
            key: `recent-${index}-${path}`,
            label: fileBaseName(path),
            icon: <History size={16} />,
            onSelect: () => onOpenRecent(path),
          })),
        ]
      : []),
    ...(missingSourceIds.length > 0
      ? [
          {
            key: 'relink-missing',
            label: t('topbar.relinkMissing'),
            icon: <Unlink size={16} />,
            separatorBefore: true,
            onSelect: () => setRelinkDialogOpen(true),
          },
        ]
      : []),
    {
      key: 'guide',
      label: t('topbar.guide'),
      icon: <BookOpen size={16} />,
      shortcut: 'F1',
      separatorBefore: true,
      onSelect: () => onShowGuide('quickStart'),
    },
    {
      key: 'welcome-tour',
      label: t('tour.open'),
      icon: <Compass size={16} />,
      onSelect: onOpenTour,
    },
    {
      key: 'shortcuts',
      label: t('topbar.shortcuts'),
      icon: <Keyboard size={16} />,
      onSelect: () => onShowGuide('shortcuts'),
    },
  ];

  return (
    <header className="topbar">
      <div className="brand" aria-label="Loopi">
        <BrandMark size={32} />
        <span className="brand-word">Loopi</span>
      </div>

      <div className="project-block">
        <label className="sr-only" htmlFor="project-name">
          {t('topbar.projectName')}
        </label>
        <input
          id="project-name"
          className="project-name"
          value={projectName}
          placeholder={t('project.untitled')}
          aria-label={t('topbar.projectName')}
          title={t('project.nameLabel')}
          dir="auto"
          maxLength={120}
          onChange={(event) => setProjectName(event.target.value)}
          spellCheck={false}
          autoComplete="off"
        />
        <span
          className={`project-state${dirty ? ' is-dirty' : ''}`}
          title={dirty ? t('topbar.unsavedState') : t('topbar.savedState')}
          aria-label={dirty ? t('topbar.unsavedState') : t('topbar.savedState')}
        />
      </div>

      <div className="view-tabs" role="tablist" aria-label={t('topbar.viewTabsLabel')} data-tour="views">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'loop'}
          className={`view-tab${view === 'loop' ? ' is-active' : ''}`}
          onClick={() => switchView('loop')}
        >
          <span className="view-tab-dot" aria-hidden="true" />
          {t('view.loop')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'arrange'}
          className={`view-tab${view === 'arrange' ? ' is-active' : ''}`}
          onClick={() => switchView('arrange')}
        >
          <span className="view-tab-dot" aria-hidden="true" />
          {t('view.arrange')}
        </button>
      </div>

      <div className="topbar-bpm" title={t('project.bpmLabel')}>
        <NumberField
          value={projectBpm}
          min={30}
          max={300}
          step={1}
          format={formatBpm}
          onCommit={setProjectBpm}
          ariaLabel={t('topbar.bpmLabel')}
          className="topbar-bpm-input"
        />
        <span className="topbar-bpm-unit">{t('units.bpm')}</span>
      </div>
      <GrooveSettings />

      <div className="topbar-spacer" />

      <div className="topbar-actions" data-tour="actions">
        <div className="topbar-history">
          <button
            type="button"
            className="icon-button"
            disabled={!canUndo}
            onClick={undo}
            title={`${t('topbar.undo')} (Ctrl+Z)`}
            aria-label={t('topbar.undo')}
          >
            <Undo2 size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            disabled={!canRedo}
            onClick={redo}
            title={`${t('topbar.redo')} (Ctrl+Y)`}
            aria-label={t('topbar.redo')}
          >
            <Redo2 size={17} />
          </button>
        </div>

        <DropdownMenu
          items={languageItems}
          triggerLabel={t('topbar.languageButtonLabel')}
          triggerClassName="topbar-action topbar-language"
          triggerContent={
            <>
              <Languages size={16} />
              <span className="topbar-action-label">{activeLanguage?.meta.languageName}</span>
            </>
          }
        />

        <button
          type="button"
          className="topbar-action"
          onClick={onRequestOpen}
          title={`${t('topbar.open')} (Ctrl+O)`}
        >
          <FolderOpen size={16} />
          <span className="topbar-action-label">{t('topbar.open')}</span>
        </button>
        <button
          type="button"
          className="topbar-action"
          onClick={() => {
            void saveProject(false);
          }}
          title={`${t('topbar.save')} (Ctrl+S)`}
        >
          <Save size={16} />
          <span className="topbar-action-label">{t('topbar.save')}</span>
        </button>
        <button
          type="button"
          className="topbar-action topbar-guide"
          onClick={() => onShowGuide('quickStart')}
          title={`${t('topbar.guide')} (F1)`}
          aria-label={t('topbar.guide')}
        >
          <BookOpen size={16} />
          <span className="topbar-action-label">{t('topbar.guide')}</span>
        </button>

        <DropdownMenu
          items={menuItems}
          triggerLabel={t('topbar.menuLabel')}
          triggerClassName="icon-button"
          triggerContent={<MoreHorizontal size={18} />}
        />
      </div>
    </header>
  );
}
