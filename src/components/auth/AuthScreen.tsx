import { useId, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Cloud,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  RotateCcw,
} from 'lucide-react';
import {
  cloudLogin,
  cloudRegister,
  type AuthUser,
} from '../../lib/cloudApi';

export interface AuthScreenProps {
  onAuthenticated: (user: AuthUser) => Promise<void> | void;
}

type AuthMode = 'login' | 'register';

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emailId = useId();
  const passwordId = useId();
  const nameId = useId();

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Enter your email address.');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const user =
        mode === 'register'
          ? await cloudRegister(trimmedEmail, password, displayName.trim())
          : await cloudLogin(trimmedEmail, password);
      await onAuthenticated(user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to authenticate. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-[400px] flex flex-col gap-5">
        {/* Minimal Brand Header */}
        <div className="flex flex-col items-center text-center gap-2">
          <div className="inline-flex items-center gap-2 text-[18px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            <RotateCcw
              size={18}
              strokeWidth={1.75}
              aria-hidden="true"
              className="text-[var(--accent)]"
            />
            <span>RecallDSA</span>
          </div>
          <p className="text-[12px] text-[var(--text-secondary)]">
            Cloud-synced DSA &amp; Revision Tracker · Cloudflare D1
          </p>
        </div>

        {/* Auth Card */}
        <div className="surface p-5 flex flex-col gap-4">
          <div
            className="segmented w-full grid grid-cols-2"
            role="group"
            aria-label="Authentication mode"
          >
            <button
              type="button"
              aria-pressed={mode === 'login'}
              onClick={() => switchMode('login')}
              className="w-full justify-center"
            >
              Sign in
            </button>
            <button
              type="button"
              aria-pressed={mode === 'register'}
              onClick={() => switchMode('register')}
              className="w-full justify-center"
            >
              Create account
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-3">
            {mode === 'register' ? (
              <div className="flex flex-col gap-1">
                <label htmlFor={nameId} className="field-label">
                  Display name <span className="text-[var(--text-muted)] font-normal">(optional)</span>
                </label>
                <input
                  id={nameId}
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Samar"
                  autoComplete="name"
                  className="field-control text-[13px]"
                  maxLength={64}
                />
              </div>
            ) : null}

            <div className="flex flex-col gap-1">
              <label htmlFor={emailId} className="field-label">
                Email
              </label>
              <input
                id={emailId}
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="you@example.com"
                autoComplete="email"
                required
                className="field-control text-[13px]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={passwordId} className="field-label">
                Password
              </label>
              <div className="relative">
                <input
                  id={passwordId}
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  required
                  className="field-control w-full !pr-9 text-[13px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 btn btn-ghost btn-xs !px-1.5 !min-h-[24px]"
                >
                  {showPassword ? (
                    <EyeOff size={14} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Eye size={14} strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[4px] border border-[var(--sem-red-border)] bg-[var(--sem-red-bg)] px-2.5 py-2 text-[12px] text-[var(--sem-red-text)]"
              >
                <AlertCircle
                  size={14}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0"
                />
                <span>{error}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="btn btn-primary w-full justify-center !min-h-[36px] mt-1"
            >
              {submitting ? (
                <>
                  <Loader2
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="animate-spin"
                  />
                  <span>{mode === 'register' ? 'Creating account…' : 'Signing in…'}</span>
                </>
              ) : (
                <span>{mode === 'register' ? 'Create account' : 'Sign in'}</span>
              )}
            </button>
          </form>
        </div>

        {/* Reassuring Persistence Footer */}
        <div className="flex flex-col gap-1.5 text-[11px] text-[var(--text-muted)] text-center px-2">
          <p className="inline-flex items-center justify-center gap-1.5">
            <Cloud size={12} strokeWidth={1.75} aria-hidden="true" className="text-[var(--sem-green)]" />
            <span>Every problem, revision, and Java/Python trick syncs to Cloudflare D1.</span>
          </p>
          <p className="inline-flex items-center justify-center gap-1.5">
            <Lock size={12} strokeWidth={1.75} aria-hidden="true" />
            <span>Per-account isolation · PBKDF2 hashed passwords · JSON export anytime.</span>
          </p>
        </div>
      </div>
    </div>
  );
}
