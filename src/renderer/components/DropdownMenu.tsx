import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import clsx from 'clsx';

export interface DropdownMenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  active?: boolean;
  danger?: boolean;
  separatorBefore?: boolean;
  shortcut?: string;
}

interface DropdownMenuProps {
  items: DropdownMenuItem[];
  triggerContent: ReactNode;
  triggerLabel: string;
  align?: 'start' | 'end';
  triggerClassName?: string;
  menuClassName?: string;
}

export function DropdownMenu({
  items,
  triggerContent,
  triggerLabel,
  align = 'end',
  triggerClassName,
  menuClassName,
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        close();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, close]);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const first = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])');
      first?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? [],
    );
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if (buttons.length === 0) return;
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      buttons[(index + 1 + buttons.length) % buttons.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      buttons[(index - 1 + buttons.length) % buttons.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      buttons[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      buttons[buttons.length - 1]?.focus();
    }
  };

  return (
    <div className="dropdown" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        className={clsx('dropdown-trigger', triggerClassName)}
        aria-label={triggerLabel}
        title={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        {triggerContent}
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          className={clsx('dropdown-menu', `dropdown-menu-${align}`, menuClassName)}
          onKeyDown={handleMenuKeyDown}
        >
          {items.map((item) => (
            <div key={item.key} className={clsx(item.separatorBefore && 'dropdown-separator')}>
              <button
                type="button"
                role="menuitem"
                className={clsx(
                  'dropdown-item',
                  item.active && 'is-active',
                  item.danger && 'is-danger',
                )}
                disabled={item.disabled}
                onClick={() => {
                  close();
                  item.onSelect();
                }}
              >
                {item.icon ? <span className="dropdown-item-icon">{item.icon}</span> : null}
                <span className="dropdown-item-label">{item.label}</span>
                {item.shortcut ? <span className="dropdown-item-shortcut">{item.shortcut}</span> : null}
                {item.active ? <span className="dropdown-item-check" aria-hidden="true" /> : null}
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
