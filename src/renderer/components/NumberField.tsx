import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { clamp } from '@shared/util';

interface NumberFieldProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onCommit: (value: number) => void;
  format?: (value: number) => string;
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
  id?: string;
}

function defaultFormat(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

export function NumberField({
  value,
  min = -Infinity,
  max = Infinity,
  step = 1,
  onCommit,
  format = defaultFormat,
  ariaLabel,
  className,
  disabled = false,
  id,
}: NumberFieldProps) {
  const [text, setText] = useState(() => format(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) {
      setText(format(value));
    }
  }, [value, format]);

  const commit = (raw: string) => {
    const parsed = Number(raw.replace(',', '.'));
    if (!Number.isFinite(parsed)) {
      setText(format(value));
      return;
    }
    const next = clamp(parsed, min, max);
    setText(format(next));
    if (Math.abs(next - value) > 1e-9) {
      onCommit(next);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit(text);
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setText(format(value));
      event.currentTarget.blur();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const parsed = Number(text.replace(',', '.'));
      const base = Number.isFinite(parsed) ? parsed : value;
      const factor = event.shiftKey ? 10 : 1;
      const next = clamp(base + (event.key === 'ArrowUp' ? 1 : -1) * step * factor, min, max);
      setText(format(next));
      onCommit(next);
    }
  };

  return (
    <input
      id={id}
      className={`number-field${className ? ` ${className}` : ''}`}
      type="text"
      inputMode="decimal"
      dir="ltr"
      value={text}
      aria-label={ariaLabel}
      disabled={disabled}
      onFocus={(event) => {
        focused.current = true;
        event.currentTarget.select();
      }}
      onChange={(event) => setText(event.target.value)}
      onBlur={(event) => {
        focused.current = false;
        commit(event.target.value);
      }}
      onKeyDown={handleKeyDown}
      spellCheck={false}
      autoComplete="off"
    />
  );
}
