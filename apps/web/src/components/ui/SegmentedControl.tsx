import { useId, type KeyboardEvent } from 'react';
import { cn } from '../../lib/cn';

export interface Segment<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

/**
 * A radio group drawn as pills (the references' time filter). Arrow keys move the selection,
 * as in a native radio group; only the selected option is in the tab order.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
  size = 'md',
  describedBy,
  className,
}: {
  label: string;
  options: Segment<T>[];
  value: T | null;
  onChange: (v: T) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  /** id of help text read with the group */
  describedBy?: string;
  className?: string;
}) {
  const id = useId();
  const idx = options.findIndex((o) => o.value === value);
  const move = (e: KeyboardEvent, i: number) => {
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = options[(i + delta + options.length) % options.length]!;
    onChange(next.value);
    document.getElementById(`${id}-${next.value}`)?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} aria-describedby={describedBy} aria-disabled={disabled || undefined} className={cn('grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-subtle p-1', className)}>
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            id={`${id}-${o.value}`}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            tabIndex={selected || (idx === -1 && i === 0) ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => move(e, i)}
            className={cn(
              'flex min-w-0 flex-col items-center justify-center rounded-full font-medium transition-colors duration-(--duration-fast)',
              size === 'md' ? 'min-h-11 px-3 text-[0.9375rem]' : 'min-h-8 px-3 text-sm',
              // The selected option needs a >= 3:1 cue, not just a white fill (WCAG 1.4.11).
              selected ? 'bg-surface text-ink shadow-raised ring-2 ring-accent' : 'text-ink-2 hover:text-ink',
              disabled && 'cursor-not-allowed text-muted hover:text-muted',
            )}
          >
            <span className="tnum truncate">{o.label}</span>
            {o.hint && <span className="text-2xs font-normal text-ink-2">{o.hint}</span>}
          </button>
        );
      })}
    </div>
  );
}
