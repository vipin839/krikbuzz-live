import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';

export function Card({ className, as: As = 'section', ...rest }: HTMLAttributes<HTMLElement> & { as?: 'section' | 'div' | 'article' | 'aside' }) {
  return <As className={cn('min-w-0 rounded-md border border-line bg-surface shadow-card', className)} {...rest} />;
}

/**
 * Card title in the references' two-tone style: the first word strong, the rest muted.
 * `id` lets the card's <section> point at it with aria-labelledby.
 */
export function CardHeader({ id, title, muted, action, level = 2 }: { id?: string; title: string; muted?: string; action?: ReactNode; level?: 2 | 3 }) {
  const H = level === 2 ? 'h2' : 'h3';
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 px-4 pt-4 pb-3 sm:px-5">
      <H id={id} className="min-w-0 truncate text-base font-semibold tracking-[-0.01em] text-ink">
        {title}
        {muted && <span className="font-normal text-muted"> {muted}</span>}
      </H>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-4 pb-4 sm:px-5 sm:pb-5', className)} {...rest} />;
}
