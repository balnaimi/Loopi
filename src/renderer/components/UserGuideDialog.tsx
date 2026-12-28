import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  BookOpen,
  CircleHelp,
  Download,
  FolderOpen,
  Gauge,
  Keyboard,
  LayoutGrid,
  Scissors,
} from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { Modal } from './Modal';

export type GuideChapter =
  | 'quickStart'
  | 'tempo'
  | 'slice'
  | 'arrange'
  | 'export'
  | 'projects'
  | 'shortcuts'
  | 'faq';

interface UserGuideDialogProps {
  open: boolean;
  initialChapter?: GuideChapter;
  onClose: () => void;
}

interface GuideChapterDefinition {
  id: GuideChapter;
  labelKey: string;
  icon: ReactNode;
}

const CHAPTERS: GuideChapterDefinition[] = [
  { id: 'quickStart', labelKey: 'guide.chapters.quickStart', icon: <BookOpen size={15} /> },
  { id: 'tempo', labelKey: 'guide.chapters.tempo', icon: <Gauge size={15} /> },
  { id: 'slice', labelKey: 'guide.chapters.slice', icon: <Scissors size={15} /> },
  { id: 'arrange', labelKey: 'guide.chapters.arrange', icon: <LayoutGrid size={15} /> },
  { id: 'export', labelKey: 'guide.chapters.export', icon: <Download size={15} /> },
  { id: 'projects', labelKey: 'guide.chapters.projects', icon: <FolderOpen size={15} /> },
  { id: 'shortcuts', labelKey: 'guide.chapters.shortcuts', icon: <Keyboard size={15} /> },
  { id: 'faq', labelKey: 'guide.chapters.faq', icon: <CircleHelp size={15} /> },
];

const QUICK_START_STEPS = [
  { titleKey: 'help.step1Title', bodyKey: 'help.step1' },
  { titleKey: 'help.step2Title', bodyKey: 'help.step2' },
  { titleKey: 'help.step3Title', bodyKey: 'help.step3' },
];

const TEMPO_POINTS = [
  ['guide.tempo.bpmTitle', 'guide.tempo.bpmBody'],
  ['guide.tempo.octaveTitle', 'guide.tempo.octaveBody'],
  ['guide.tempo.gridTitle', 'guide.tempo.gridBody'],
  ['guide.tempo.meterTitle', 'guide.tempo.meterBody'],
  ['guide.tempo.barsTitle', 'guide.tempo.barsBody'],
  ['guide.tempo.keyTitle', 'guide.tempo.keyBody'],
] as const;

const SLICE_POINTS = [
  ['guide.slice.boundsTitle', 'guide.slice.boundsBody'],
  ['guide.slice.trimTitle', 'guide.slice.trimBody'],
  ['guide.slice.startTitle', 'guide.slice.startBody'],
  ['guide.slice.presetsTitle', 'guide.slice.presetsBody'],
  ['guide.slice.previewTitle', 'guide.slice.previewBody'],
  ['guide.slice.autoTitle', 'guide.slice.autoBody'],
  ['guide.slice.healthTitle', 'guide.slice.healthBody'],
  ['guide.slice.transientsTitle', 'guide.slice.transientsBody'],
] as const;

const ARRANGE_POINTS = [
  ['guide.arrange.addTitle', 'guide.arrange.addBody'],
  ['guide.arrange.editTitle', 'guide.arrange.editBody'],
  ['guide.arrange.trimTitle', 'guide.arrange.trimBody'],
  ['guide.arrange.selectTitle', 'guide.arrange.selectBody'],
  ['guide.arrange.contextTitle', 'guide.arrange.contextBody'],
  ['guide.arrange.markersTitle', 'guide.arrange.markersBody'],
  ['guide.arrange.fadeTitle', 'guide.arrange.fadeBody'],
  ['guide.arrange.mixTitle', 'guide.arrange.mixBody'],
  ['guide.arrange.previewTitle', 'guide.arrange.previewBody'],
] as const;

const EXPORT_POINTS = [
  ['guide.export.loopTitle', 'guide.export.loopBody'],
  ['guide.export.songTitle', 'guide.export.songBody'],
  ['guide.export.formatTitle', 'guide.export.formatBody'],
  ['guide.export.stemsTitle', 'guide.export.stemsBody'],
  ['guide.export.rangeTitle', 'guide.export.rangeBody'],
  ['guide.export.libraryTitle', 'guide.export.libraryBody'],
  ['guide.export.lengthTitle', 'guide.export.lengthBody'],
] as const;

const PROJECT_POINTS = [
  ['guide.projects.saveTitle', 'guide.projects.saveBody'],
  ['guide.projects.sourcesTitle', 'guide.projects.sourcesBody'],
  ['guide.projects.portableTitle', 'guide.projects.portableBody'],
  ['guide.projects.autosaveTitle', 'guide.projects.autosaveBody'],
  ['guide.projects.recentTitle', 'guide.projects.recentBody'],
  ['guide.projects.relinkTitle', 'guide.projects.relinkBody'],
  ['guide.projects.demosTitle', 'guide.projects.demosBody'],
  ['guide.projects.libraryTitle', 'guide.projects.libraryBody'],
  ['guide.projects.formatsTitle', 'guide.projects.formatsBody'],
] as const;

const FAQ_POINTS = [
  ['guide.faq.bpmQ', 'guide.faq.bpmA'],
  ['guide.faq.noSlicesQ', 'guide.faq.noSlicesA'],
  ['guide.faq.silentQ', 'guide.faq.silentA'],
  ['guide.faq.libraryQ', 'guide.faq.libraryA'],
  ['guide.faq.missingQ', 'guide.faq.missingA'],
  ['guide.faq.clickQ', 'guide.faq.clickA'],
  ['guide.faq.formatsQ', 'guide.faq.formatsA'],
  ['guide.faq.swingQ', 'guide.faq.swingA'],
  ['guide.faq.keyQ', 'guide.faq.keyA'],
  ['guide.faq.commandsQ', 'guide.faq.commandsA'],
  ['guide.faq.demosQ', 'guide.faq.demosA'],
] as const;

const SHORTCUTS = [
  { keys: ['Space'], labelKey: 'help.shortcutPlay' },
  { keys: ['F1'], labelKey: 'help.shortcutGuide' },
  { keys: ['Ctrl', 'K'], labelKey: 'help.shortcutCommandPalette' },
  { keys: ['Esc'], labelKey: 'help.shortcutEscape' },
  { keys: ['Ctrl', 'O'], labelKey: 'help.shortcutOpenProject' },
  { keys: ['Ctrl', 'S'], labelKey: 'help.shortcutSaveProject' },
  { keys: ['Ctrl', 'Shift', 'S'], labelKey: 'help.shortcutSaveProjectAs' },
  { keys: ['Ctrl', 'N'], labelKey: 'help.shortcutNewProject' },
  { keys: ['Ctrl', 'Z'], labelKey: 'help.shortcutUndo' },
  { keys: ['Ctrl', 'Y'], labelKey: 'help.shortcutRedo' },
  { keys: ['Ctrl', 'A'], labelKey: 'help.shortcutSelectAllClips' },
  { keys: ['Ctrl', 'C'], labelKey: 'help.shortcutCopyClips' },
  { keys: ['Ctrl', 'X'], labelKey: 'help.shortcutCutClips' },
  { keys: ['Ctrl', 'V'], labelKey: 'help.shortcutPasteClips' },
  { keys: ['Ctrl', 'D'], labelKey: 'help.shortcutDuplicateClip' },
  { keys: ['Delete', 'Backspace'], labelKey: 'help.shortcutDeleteClip' },
] as const;

function GuidePoints({ points }: { points: ReadonlyArray<readonly [string, string]> }) {
  const { t } = useI18n();
  return (
    <div className="guide-points">
      {points.map(([titleKey, bodyKey]) => (
        <section className="guide-point" key={titleKey}>
          <h4>{t(titleKey)}</h4>
          <p>{t(bodyKey)}</p>
        </section>
      ))}
    </div>
  );
}

export function UserGuideDialog({ open, initialChapter = 'quickStart', onClose }: UserGuideDialogProps) {
  const { t } = useI18n();
  const [chapter, setChapter] = useState<GuideChapter>(initialChapter);
  const [version, setVersion] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (open) setChapter(initialChapter);
  }, [open, initialChapter]);

  useLayoutEffect(() => {
    if (!open) return;
    contentRef.current?.scrollTo({ top: 0 });
  }, [chapter, open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    window.loopi
      .getVersion()
      .then((value) => {
        if (!cancelled) setVersion(value);
      })
      .catch(() => {
        if (!cancelled) setVersion(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const chapterTitle = t(CHAPTERS.find((item) => item.id === chapter)?.labelKey ?? 'guide.chapters.quickStart');
  const contentTitle = chapter === 'shortcuts' ? t('help.title') : chapterTitle;

  const renderChapter = () => {
    switch (chapter) {
      case 'quickStart':
        return (
          <>
            <p className="guide-chapter-intro">{t('guide.quickStart.intro')}</p>
            <h4 className="guide-subtitle">{t('help.howTitle')}</h4>
            <div className="help-steps">
              {QUICK_START_STEPS.map((step, index) => (
                <div className="help-step" key={step.titleKey}>
                  <span className="help-step-number">{index + 1}</span>
                  <div>
                    <strong>{t(step.titleKey)}</strong>
                    <p>{t(step.bodyKey)}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="guide-callout">
              <Scissors size={16} aria-hidden="true" />
              <p>{t('guide.quickStart.tip')}</p>
            </div>
            <p className="help-local-note">{t('help.localOnly')}</p>
          </>
        );
      case 'tempo':
        return (
          <>
            <p className="guide-chapter-intro">{t('guide.tempo.intro')}</p>
            <GuidePoints points={TEMPO_POINTS} />
          </>
        );
      case 'slice':
        return (
          <>
            <p className="guide-chapter-intro">{t('guide.slice.intro')}</p>
            <GuidePoints points={SLICE_POINTS} />
          </>
        );
      case 'arrange':
        return (
          <>
            <p className="guide-chapter-intro">{t('guide.arrange.intro')}</p>
            <GuidePoints points={ARRANGE_POINTS} />
          </>
        );
      case 'export':
        return (
          <>
            <p className="guide-chapter-intro">{t('guide.export.intro')}</p>
            <GuidePoints points={EXPORT_POINTS} />
          </>
        );
      case 'projects':
        return (
          <>
            <p className="guide-chapter-intro">{t('guide.projects.intro')}</p>
            <GuidePoints points={PROJECT_POINTS} />
          </>
        );
      case 'shortcuts':
        return (
          <>
            <div className="shortcut-list">
              {SHORTCUTS.map((shortcut) => (
                <div className="shortcut-row" key={shortcut.labelKey}>
                  <div className="shortcut-keys">
                    {shortcut.keys.map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </div>
                  <span>{t(shortcut.labelKey)}</span>
                </div>
              ))}
            </div>
            <p className="help-local-note guide-shortcuts-note">{t('guide.shortcuts.note')}</p>
          </>
        );
      case 'faq':
        return (
          <>
            <p className="guide-chapter-intro">{t('guide.faq.intro')}</p>
            <GuidePoints points={FAQ_POINTS} />
          </>
        );
      default:
        return null;
    }
  };

  return (
    <Modal
      open={open}
      title={t('guide.title')}
      onClose={onClose}
      size="xl"
      className="guide-modal"
      icon={<BookOpen size={18} />}
      footer={
        <>
          <span className="help-version">
            {version ? `${t('help.version', { version })} · ` : ''}
            {t('help.license')} · <span dir="ltr">{t('help.contact')}</span>
          </span>
          <button type="button" className="button button-primary" onClick={onClose}>
            {t('common.close')}
          </button>
        </>
      }
    >
      <div className="guide-dialog">
        <nav className="guide-nav" aria-label={t('guide.navLabel')}>
          {CHAPTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`guide-nav-item${chapter === item.id ? ' is-active' : ''}`}
              aria-current={chapter === item.id ? 'true' : undefined}
              onClick={() => setChapter(item.id)}
            >
              {item.icon}
              <span>{t(item.labelKey)}</span>
            </button>
          ))}
        </nav>
        <div
          className="guide-content"
          ref={contentRef}
          role="region"
          aria-label={contentTitle}
          tabIndex={0}
        >
          <div className="guide-chapter" data-guide-chapter={chapter}>
            <h3 className="guide-chapter-title">{contentTitle}</h3>
            {renderChapter()}
          </div>
        </div>
      </div>
    </Modal>
  );
}
