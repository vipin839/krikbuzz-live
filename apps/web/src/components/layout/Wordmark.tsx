import { Link } from 'react-router-dom';

/** Own mark: a ball with two seams. No third-party branding. */
export function Wordmark() {
  return (
    <Link to="/" className="flex min-w-0 shrink-0 items-center gap-2 rounded-sm" aria-label="Krikbuzz Live, home">
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
        <circle cx="16" cy="16" r="14" className="fill-accent" />
        <path d="M9 7c4 5 4 13 0 18M23 7c-4 5-4 13 0 18" fill="none" stroke="#F6F5F1" strokeWidth="2" strokeLinecap="round" strokeDasharray="2 2.5" />
      </svg>
      <span className="text-[1.0625rem] font-semibold tracking-[-0.02em] text-ink">
        Krikbuzz<span className="hidden font-normal text-muted sm:inline"> Live</span>
      </span>
    </Link>
  );
}
