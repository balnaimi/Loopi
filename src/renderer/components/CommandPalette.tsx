import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CornerDownLeft, Search } from 'lucide-react';
import clsx from 'clsx';
import { useI18n } from '@/i18n/I18nProvider';

export interface CommandPaletteItem {
  id: string;
  title: string;
  keywords?: string;
  icon?: ReactNode;
  shortcut?: string;
  disabled?: boolean;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  items: CommandPaletteItem[];
  onClose: () => void;
}

export function CommandPalette({ open, items, onClose }: CommandPaletteProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return items;
    return items.filter((item) =>
      `${item.title} ${item.keywords ?? ''}`.toLowerCase().includes(normalized),
    );
  }, [items, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const active = filtered[activeIndex];
    if (!active) return;
    document.getElementById(`command-item-${active.id}`)?.scrollIntoView({
      block: 'nearest',
    });
  }, [activeIndex, filtered, open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if ((event.target as HTMLElement).classList.contains('command-palette-backdrop')) {
        onClose();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const run = (item: CommandPaletteItem | undefined) => {
    if (!item || item.disabled) return;
    onClose();
    item.onSelect();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (filtered.length ? (index + 1) % filtered.length : 0));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) =>
        filtered.length ? (index - 1 + filtered.length) % filtered.length : 0,
      );
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      run(filtered[activeIndex]);
    }
  };

  return createPortal(
    <div
      className="modal-backdrop command-palette-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="command-palette"
        role="dialog"
        aria-modal="true"
        aria-label={t('commandPalette.title')}
      >
        <div className="command-palette-input-row">
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            className="command-palette-input"
            type="text"
            value={query}
            placeholder={t('commandPalette.placeholder')}
            aria-label={t('commandPalette.placeholder')}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoComplete="off"
          />
          <kbd>Esc</kbd>
        </div>
        <div className="command-palette-results" role="listbox" aria-label={t('commandPalette.results')}>
          {filtered.length === 0 ? (
            <p className="command-palette-empty">{t('commandPalette.noResults')}</p>
          ) : (
            filtered.map((item, index) => (
              <button
                key={item.id}
                id={`command-item-${item.id}`}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                className={clsx(
                  'command-palette-item',
                  index === activeIndex && 'is-active',
                )}
                disabled={item.disabled}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => run(item)}
              >
                {item.icon ? <span className="command-palette-icon">{item.icon}</span> : null}
                <span className="command-palette-label">{item.title}</span>
                {item.shortcut ? (
                  <span className="command-palette-shortcut">{item.shortcut}</span>
                ) : null}
              </button>
            ))
          )}
        </div>
        <div className="command-palette-footer">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> {t('commandPalette.navigate')}
          </span>
          <span>
            <CornerDownLeft size={13} aria-hidden="true" /> {t('commandPalette.select')}
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
