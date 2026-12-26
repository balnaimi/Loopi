import { useEffect, useMemo, useState } from 'react';
import { Tags } from 'lucide-react';
import { MAX_LOOP_TAGS, parseTagInput } from '@shared/tags';
import type { Loop } from '@shared/types';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { Modal } from './Modal';

interface TagEditorDialogProps {
  open: boolean;
  loop: Loop | null;
  onClose: () => void;
}

export function TagEditorDialog({ open, loop, onClose }: TagEditorDialogProps) {
  const { t } = useI18n();
  const setLoopTags = useProjectStore((state) => state.setLoopTags);
  const [value, setValue] = useState('');
  const tags = useMemo(() => parseTagInput(value), [value]);

  useEffect(() => {
    if (open) setValue(loop?.tags?.join(', ') ?? '');
  }, [open, loop?.id]);

  if (!loop) return null;

  const submit = () => {
    setLoopTags(loop.id, tags);
    onClose();
  };

  return (
    <Modal
      open={open}
      title={t('tags.title')}
      onClose={onClose}
      icon={<Tags size={18} />}
      size="sm"
      footer={
        <>
          <button type="button" className="button button-secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="button" className="button button-primary" onClick={submit}>
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-row">
        <span className="form-label">{t('tags.loopLabel', { name: loop.name })}</span>
        <input
          className="text-field"
          type="text"
          value={value}
          dir="auto"
          placeholder={t('tags.placeholder')}
          aria-label={t('tags.inputLabel')}
          data-autofocus
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              submit();
            }
          }}
          spellCheck={false}
          autoComplete="off"
        />
        <p className="form-hint">{t('tags.hint', { count: MAX_LOOP_TAGS })}</p>
      </div>
      <div className="tag-preview" aria-live="polite">
        {tags.length > 0 ? (
          tags.map((tag) => (
            <span className="loop-tag" key={tag}>
              #{tag}
            </span>
          ))
        ) : (
          <span className="tag-preview-empty">{t('tags.emptyPreview')}</span>
        )}
      </div>
    </Modal>
  );
}
