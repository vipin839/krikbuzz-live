/**
 * Authentication state. The API uses bearer tokens (per the brief), so the token is kept in
 * localStorage. Trade-off, documented in ARCHITECTURE.md: readable by injected script, so the app
 * renders all user text as plain React text (no HTML injection) and the server sends a strict CSP.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthResponse, PublicUser } from '@krikbuzz/shared';
import { api, configureApi } from '../lib/api';

const KEY = 'krikbuzz.auth';

interface Stored {
  token: string;
  user: PublicUser;
}

interface AuthValue {
  user: PublicUser | null;
  token: string | null;
  login(email: string, password: string): Promise<void>;
  signup(name: string, email: string, password: string): Promise<void>;
  logout(): void;
}

const AuthContext = createContext<AuthValue | null>(null);

function read(): Stored | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

let current: Stored | null = typeof localStorage === 'undefined' ? null : read();
let signOut: () => void = () => {};
// Configured at module load, before any component (and its queries) renders: a query fired by a
// child on first paint must already carry the token.
configureApi({ getToken: () => current?.token ?? null, onUnauthorized: () => signOut() });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<Stored | null>(current);

  const save = useCallback((s: Stored | null) => {
    current = s;
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
    setStored(s);
  }, []);

  useEffect(() => {
    signOut = () => save(null);
    // Validate a remembered session once; an expired token signs the user out quietly.
    if (current) {
      api<{ user: PublicUser }>('/auth/me')
        .then(({ user }) => current && save({ token: current.token, user }))
        .catch(() => {});
    }
  }, [save]);

  const value = useMemo<AuthValue>(
    () => ({
      user: stored?.user ?? null,
      token: stored?.token ?? null,
      async login(email, password) {
        const r = await api<AuthResponse>('/auth/login', { method: 'POST', body: { email, password } });
        save(r);
      },
      async signup(name, email, password) {
        const r = await api<AuthResponse>('/auth/signup', { method: 'POST', body: { name, email, password } });
        save(r);
      },
      logout() {
        save(null);
      },
    }),
    [stored, save],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
