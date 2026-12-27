import { BarChart3, LogOut, MessageCircle, Radio, Sparkles, Target } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatch as useRouteMatch } from 'react-router-dom';
import { useMatchMissing } from '../../hooks/useLiveMatch';
import { useAuth } from '../../stores/auth';
import { cn } from '../../lib/cn';
import { Button, buttonClass } from '../ui/Button';
import { ConnectionStatus } from './ConnectionStatus';
import { Wordmark } from './Wordmark';

const DEFAULT_MATCH = 'demo';

/**
 * One set of section names for every breakpoint. Desktop (≥ lg) shows chat inside the Live page's
 * rail, so Chat only needs its own tab below lg, where the tab bar is the navigation.
 */
function sections(matchId: string) {
  const base = `/match/${matchId}`;
  return [
    { to: base, label: 'Live', icon: Radio, end: true, desktop: true },
    { to: `${base}/predict`, label: 'Predict', icon: Target, desktop: true },
    { to: `${base}/chat`, label: 'Chat', icon: MessageCircle, desktop: false },
    { to: `${base}/ask`, label: 'Ask', icon: Sparkles, desktop: true },
    { to: `${base}/leaderboard`, label: 'Leaders', icon: BarChart3, desktop: true },
  ];
}

export function AppShell() {
  const route = useRouteMatch('/match/:matchId/*');
  const location = useLocation();
  const asked = route?.params.matchId ?? DEFAULT_MATCH;
  const missing = useMatchMissing(asked);
  // A match that does not exist has no sections and no connection: the menu leads to the live match instead.
  const onMatch = route !== null && !missing;
  const matchId = missing ? DEFAULT_MATCH : asked;
  const { user, logout } = useAuth();
  const [signedOut, setSignedOut] = useState(false);
  const items = sections(matchId);

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#content" className="sr-only z-50 rounded-sm bg-ink px-3 py-2 text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      {/* Solid surface (no translucency). On short landscape screens it scrolls away to free the viewport. */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface [@media(max-height:30rem)]:static">
        <div className="mx-auto flex h-14 max-w-[1320px] items-center gap-3 px-4 sm:h-16 sm:px-6">
          <Wordmark />
          <nav aria-label="Primary" className="ml-6 hidden h-full lg:flex">
            <ul className="flex h-full items-stretch gap-1">
              {items
                .filter((i) => i.desktop)
                .map((item) => (
                  <li key={item.to} className="flex">
                    <NavLink
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) =>
                        cn(
                          'relative flex items-center px-3 text-sm font-medium whitespace-nowrap transition-colors duration-(--duration-fast)',
                          isActive ? 'text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent' : 'text-muted hover:text-ink',
                        )
                      }
                    >
                      {item.label}
                    </NavLink>
                  </li>
                ))}
            </ul>
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            {user && (
              <span className="flex max-w-48 min-w-0 items-center gap-1.5 text-sm text-ink-2" title={user.name}>
                <span className="truncate">{user.name}</span>
                {user.role === 'admin' && <span className="hidden shrink-0 rounded-full bg-subtle px-1.5 text-2xs font-semibold text-ink-2 sm:inline">admin</span>}
              </span>
            )}
            {onMatch && <ConnectionStatus matchId={matchId} />}
            {user ? (
              <Button
                variant="ghost"
                size="sm"
                className="max-sm:px-2.5"
                onClick={() => {
                  logout();
                  setSignedOut(true);
                  setTimeout(() => setSignedOut(false), 4000);
                }}
              >
                <LogOut aria-hidden className="size-4" />
                <span className="max-sm:sr-only">Sign out</span>
              </Button>
            ) : (
              <Link to="/login" state={{ from: location.pathname }} className={buttonClass('primary', 'sm')}>
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>
      <p role="status" className="sr-only">
        {signedOut ? 'Signed out' : ''}
      </p>

      <main id="content" tabIndex={-1} className="mx-auto w-full max-w-[1320px] flex-1 px-3 pt-4 pb-24 outline-none sm:px-6 sm:pt-6 lg:pb-10">
        <Outlet />
      </main>

      {onMatch && (
        <nav aria-label="Match sections" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
          <ul className="mx-auto grid max-w-2xl grid-cols-5">
            {items.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      // Active state is marked by a bar and weight as well as colour (WCAG 1.4.1).
                      'relative flex h-14 flex-col items-center justify-center gap-0.5 text-2xs transition-colors',
                      isActive
                        ? 'font-semibold text-accent before:absolute before:inset-x-5 before:top-0 before:h-0.5 before:rounded-full before:bg-accent'
                        : 'font-medium text-muted hover:text-ink',
                    )
                  }
                >
                  <Icon aria-hidden className="size-5" />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
