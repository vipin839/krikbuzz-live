import { forwardRef, type ButtonHTMLAttributes, type MouseEvent } from 'react';
import { cn } from '../../lib/cn';
import { Spinner } from './Spinner';

type Variant = 'primary' | 'secondary' | 'ghost';
type Size = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variants: Record<Variant, string> = {
  primary: 'bg-ink text-white hover:bg-ink-2 disabled:bg-subtle disabled:text-muted disabled:ring-1 disabled:ring-line-strong',
  secondary: 'bg-surface text-ink border border-line-input hover:bg-subtle disabled:border-line-strong disabled:text-muted',
  ghost: 'text-ink-2 hover:bg-subtle hover:text-ink disabled:text-muted',
};
const sizes: Record<Size, string> = {
  sm: 'h-10 px-3.5 text-sm gap-1.5',
  md: 'h-11 px-4 text-[0.9375rem] gap-2',
};

/** Button look for elements that are not <button> (router links that act as the primary action). */
export function buttonClass(variant: Variant = 'primary', size: Size = 'md', className?: string): string {
  return cn(
    'inline-flex shrink-0 items-center justify-center rounded-full font-medium whitespace-nowrap select-none',
    'transition-[background-color,color,transform] duration-(--duration-fast) ease-(--ease-out-soft)',
    'active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100 aria-disabled:cursor-progress',
    variants[variant],
    sizes[size],
    className,
  );
}

/**
 * The one button. Primary is the dark pill; at most one primary per region.
 * While `loading` it stays focusable (aria-disabled, clicks ignored) so keyboard focus is not lost
 * when a request fails (WCAG 2.4.3); `disabled` is for actions that are not available.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading = false, className, children, disabled, type = 'button', onClick, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={(e: MouseEvent<HTMLButtonElement>) => {
        if (loading) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      className={buttonClass(variant, size, className)}
      {...rest}
    >
      {loading && <Spinner className="size-4" />}
      {children}
    </button>
  );
});
