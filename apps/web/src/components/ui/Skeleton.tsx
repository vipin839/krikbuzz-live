import { cn } from '../../lib/cn';

export function Skeleton({ className }: { className?: string }) {
  // Default radius only when the caller sets none (cn joins strings; it does not resolve conflicts).
  return <span aria-hidden className={cn('block animate-shimmer bg-subtle', !className?.includes('rounded') && 'rounded-sm', className)} />;
}

/** Wraps skeleton blocks so screen readers hear one "Loading…" instead of nothing. */
export function SkeletonGroup({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}…</span>
      {children}
    </div>
  );
}
