import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '../../lib/cn';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  revealable?: boolean;
}

/** Labelled input with hint and error wired to aria-describedby / aria-invalid. */
export const TextField = forwardRef<HTMLInputElement, Props>(function TextField({ label, hint, error, revealable, type = 'text', className, id, ...rest }, ref) {
  const auto = useId();
  const inputId = id ?? auto;
  const [shown, setShown] = useState(false);
  // Only reference elements that are rendered: the hint is replaced by the error when there is one.
  const described = [hint && !error ? `${inputId}-hint` : null, error ? `${inputId}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          type={revealable && shown ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={described}
          className={cn(
            'h-11 w-full min-w-0 rounded-sm border bg-surface px-3 text-[0.9375rem] text-ink placeholder:text-muted',
            'transition-colors duration-(--duration-fast) focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25',
            error ? 'border-danger' : 'border-line-input',
            revealable && 'pr-11',
          )}
          {...rest}
        />
        {revealable && (
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-label="Show password"
            aria-pressed={shown}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-sm text-muted hover:text-ink"
          >
            {shown ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
          </button>
        )}
      </div>
      {hint && !error && (
        <p id={`${inputId}-hint`} className="mt-1.5 text-2xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${inputId}-error`} className="mt-1.5 text-2xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
});
