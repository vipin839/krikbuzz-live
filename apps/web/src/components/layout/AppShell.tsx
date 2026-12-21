import { BarChart3, LogOut, MessageCircle, Radio, Sparkles, Target, UserRound } from 'lucide-react';
import { NavLink, Outlet, useMatch as useRouteMatch } from 'react-router-dom';
import { useAuth } from '../../stores/auth';
import { cn } from '../../lib/cn';
import { Button } from '../ui/Button';
import { ConnectionStatus } from './ConnectionStatus';
import { Wordmark } from './Wordmark';

const DEFAULT_MATCH = 'demo';

function navItems(matchId: string) {
  const base = `/match/${matchId}`;
  return {
    primary: [
      { to: base, label: 'Match centre', end: true },
      { to: `${base}/predict`, label: 'Predictions' },
      { to: `${base}/leaderboard`, label: 'Leaderboard' },
      { to: `${base}/ask`, label: 'Ask the match' },
    ],
    tabs: [
      { to: base, label: 'Live', icon: Radio, end: true },
      { to: `${base}/predict`, label: 'Predict', icon: Target },
      { to: `${base}/chat`, label: 'Chat', icon: MessageCircle },
      { to: `${base}/ask`, label: 'Ask', icon: Sparkles },
      { to: `${base}/leaderboard`, label: 'Ranks', icon: BarChart3 },
    ],
  };
}

export function AppShell() {
  const route = useRouteMatch('/match/:matchId/*');
  const matchId = route?.params.matchId ?? DEFAULT_MATCH;
  const { user, logout } = useAuth();
  const nav = navItems(matchId);

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#content" className="sr-only z-50 rounded-sm bg-ink px-3 py-2 text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
        <div className="mx-auto flex h-14 max-w-[1320px] items-center gap-3 px-4 sm:h-16 sm:px-6">
          <Wordmark />
          <nav aria-label="Primary" className="ml-6 hidden h-full md:flex">
            <ul className="flex h-full items-stretch gap-1">
              {nav.primary.map((item) => (
                <li key={item.to} className="flex">
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cn(
                        'relative flex items-center px-3 text-sm font-medium transition-colors duration-(--duration-fast)',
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
            {route && <ConnectionStatus matchId={matchId} />}
            {user ? (
              <div className="flex min-w-0 items-center gap-1">
                <span className="hidden max-w-40 items-center gap-1.5 truncate text-sm text-ink-2 sm:flex" title={user.name}>
                  <UserRound aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">{user.name}</span>
                  {user.role === 'admin' && <span className="rounded-full bg-subtle px-1.5 text-2xs font-semibold text-ink-2">admin</span>}
                </span>
                <Button variant="ghost" size="sm" onClick={logout} aria-label={`Sign out ${user.name}`}>
                  <LogOut aria-hidden className="size-4" />
                  <span className="hidden lg:inline">Sign out</span>
                </Button>
              </div>
            ) : (
              <NavLink to="/login" className="inline-flex h-9 items-center rounded-full bg-ink px-4 text-sm font-medium text-white hover:bg-ink-2">
                Sign in
              </NavLink>
            )}
          </div>
        </div>
      </header>

      <main id="content" tabIndex={-1} className="mx-auto w-full max-w-[1320px] flex-1 px-3 pt-4 pb-24 outline-none sm:px-6 sm:pt-6 md:pb-10">
        <Outlet />
      </main>

      {route && (
        <nav aria-label="Match sections" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
          <ul className="grid grid-cols-5">
            {nav.tabs.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn('flex h-14 flex-col items-center justify-center gap-0.5 text-2xs font-medium transition-colors', isActive ? 'text-accent' : 'text-muted hover:text-ink')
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
