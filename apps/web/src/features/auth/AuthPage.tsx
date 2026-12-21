import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { TextField } from '../../components/ui/TextField';
import { ApiError, errorMessage } from '../../lib/api';
import { useAuth } from '../../stores/auth';

type Mode = 'login' | 'signup';
type Errors = Partial<Record<'name' | 'email' | 'password', string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(mode: Mode, v: { name: string; email: string; password: string }): Errors {
  const e: Errors = {};
  if (mode === 'signup' && v.name.trim().length < 2) e.name = 'Enter at least 2 characters.';
  if (!EMAIL.test(v.email.trim())) e.email = 'Enter a valid email address.';
  if (mode === 'signup' && v.password.length < 8) e.password = 'Use at least 8 characters.';
  if (mode === 'login' && !v.password) e.password = 'Enter your password.';
  return e;
}

export function AuthPage({ mode }: { mode: Mode }) {
  const { login, signup, user } = useAuth();
  const alertRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/match/demo';
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isSignup = mode === 'signup';

  const set = (k: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    if (errors[k]) setErrors((er) => ({ ...er, [k]: undefined }));
  };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = validate(mode, values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) {
      document.getElementById(`auth-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      if (isSignup) await signup(values.name.trim(), values.email.trim(), values.password);
      else await login(values.email.trim(), values.password);
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_TAKEN') setErrors({ email: 'An account with this email already exists. Sign in instead.' });
      else if (err instanceof ApiError && err.status === 400 && Array.isArray(err.details)) {
        const next: Errors = {};
        for (const d of err.details as { path: string; message: string }[]) if (d.path in values) next[d.path as keyof Errors] = d.message;
        setErrors(next);
      } else {
        setFormError(errorMessage(err));
        // Keep keyboard focus on the outcome instead of dropping it to the page body.
        requestAnimationFrame(() => alertRef.current?.focus());
      }
    } finally {
      setBusy(false);
    }
  }

  // Already signed in (e.g. opened /login from a bookmark): go where they were heading.
  if (user && !busy) return <Navigate to={from} replace />;

  return (
    <div className="mx-auto flex max-w-md flex-col py-6 sm:py-12">
      <title>{`${isSignup ? 'Create an account' : 'Sign in'} · Krikbuzz Live`}</title>
      <Card className="rounded-lg p-6 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">
          {isSignup ? 'Join' : 'Welcome'} <span className="font-normal text-muted">{isSignup ? 'the stands' : 'back'}</span>
        </h1>
        <p className="mt-1 text-sm text-ink-2">{isSignup ? 'Create a fan account to predict overs, climb the leaderboard and chat.' : 'Sign in to predict, chat and see your points.'}</p>
        <form noValidate onSubmit={onSubmit} className="mt-6 space-y-4">
          {formError && (
            <div ref={alertRef} tabIndex={-1} className="rounded-sm">
              <Alert tone="danger">{formError}</Alert>
            </div>
          )}
          {isSignup && <TextField id="auth-name" label="Display name" autoComplete="nickname" maxLength={40} value={values.name} onChange={set('name')} error={errors.name} hint="Shown on the leaderboard and in chat." />}
          <TextField id="auth-email" label="Email" type="email" autoComplete="email" inputMode="email" value={values.email} onChange={set('email')} error={errors.email} />
          <TextField
            id="auth-password"
            label="Password"
            type="password"
            revealable
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            value={values.password}
            onChange={set('password')}
            error={errors.password}
            hint={isSignup ? 'At least 8 characters.' : undefined}
          />
          <Button type="submit" loading={busy} className="w-full">
            {isSignup ? 'Create account' : 'Sign in'}
          </Button>
        </form>
        <p className="mt-5 text-center text-sm text-ink-2">
          {isSignup ? 'Already have an account? ' : 'New here? '}
          <Link to={isSignup ? '/login' : '/signup'} state={location.state} className="font-medium text-accent underline-offset-2 hover:underline">
            {isSignup ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </Card>
    </div>
  );
}
