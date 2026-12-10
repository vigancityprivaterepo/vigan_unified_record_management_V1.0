import { useState } from 'react';
import { Icon } from '@/components/Icon';
import logoUrl from '@/logo.png';
import { api, ApiError, type Session } from '@/lib/api';

export function LoginPage({ onLogin }: { onLogin: (session: Session) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session = await api.login(username.trim(), password);
      onLogin(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  }

  const watchCaps = (e: React.KeyboardEvent<HTMLInputElement>) => setCapsLock(e.getModifierState('CapsLock'));

  return (
    <LoginBox message="Sign in to start your session">
      <form onSubmit={handleSubmit} noValidate={false}>
        <label className="sr-only" htmlFor="username">Username</label>
        <div className="input-group mb-3">
          <input
            id="username"
            className="form-control"
            placeholder="Username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoFocus
          />
          <div className="input-group-append">
            <div className="input-group-text"><Icon name="users" size={16} /></div>
          </div>
        </div>
        <label className="sr-only" htmlFor="password">Password</label>
        <div className="input-group mb-3">
          <input
            id="password"
            type={showPassword ? 'text' : 'password'}
            className="form-control"
            placeholder="Password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyUp={watchCaps}
            onKeyDown={watchCaps}
            onBlur={() => setCapsLock(false)}
            required
          />
          <div className="input-group-append">
            <button type="button" className="input-group-text login-reveal" onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword} aria-controls="password" aria-label={showPassword ? 'Hide password' : 'Show password'} title={showPassword ? 'Hide password' : 'Show password'}>
              <Icon name="lock" size={16} />
            </button>
          </div>
        </div>
        {capsLock && <p className="text-warning small mb-3" role="status"><Icon name="alert" size={14} /> Caps Lock is on</p>}

        {error && (
          <div className="alert alert-danger" role="alert">
            <div className="body">{error}</div>
          </div>
        )}

        <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
          {submitting && <span className="spinner-border spinner-border-sm" />}
          {submitting ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </LoginBox>
  );
}

// AdminLTE 3 login page: the seal and name above one outlined card.
function LoginBox({ message, children }: { message: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="login-page">
      <div className="login-box">
        <div className="login-logo">
          <img src={logoUrl} alt="City of Vigan seal" className="login-seal-img" />
        </div>
        <div className="card card-outline card-primary">
          <div className="card-header text-center">
            <span className="h1"><b>Vigan</b> City Records</span>
            <div className="text-muted small">Unified Central Record Management System</div>
          </div>
          <div className="card-body">
            <p className="login-box-msg">{message}</p>
            {children}
          </div>
        </div>
        <p className="text-center text-muted small mt-3 mb-0">City Government of Vigan, Ilocos Sur</p>
      </div>
    </div>
  );
}

// After signing in with a password someone else set (an administrator reset
// or a DPO activation): the backend allows nothing else until the person
// chooses their own (backend app.ts gate, routes/auth.ts).
export function ChangePasswordPage({ session, onDone, onSignOut }: { session: Session; onDone: () => void; onSignOut: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (next.length < 8) { setError('The new password must be at least 8 characters.'); return; }
    if (next !== confirm) { setError('The two new passwords do not match.'); return; }
    setSubmitting(true);
    try {
      await api.changePassword(current, next);
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change the password');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <LoginBox message={<>Signed in as <b>{session.fullName ?? session.username}</b>. Your password was set by someone else, so choose your own before continuing.</>}>
      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label htmlFor="cp-current">Password you signed in with</label>
          <input id="cp-current" type="password" className="form-control" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoFocus />
        </div>
        <div className="form-group">
          <label htmlFor="cp-new">New password</label>
          <input id="cp-new" type="password" className="form-control" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} required />
          <small className="form-text text-muted">At least 8 characters. Do not share it with anyone, the administrator included.</small>
        </div>
        <div className="form-group">
          <label htmlFor="cp-confirm">New password again</label>
          <input id="cp-confirm" type="password" className="form-control" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </div>
        {error && (
          <div className="alert alert-danger" role="alert">
            <div className="body">{error}</div>
          </div>
        )}
        <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
          {submitting && <span className="spinner-border spinner-border-sm" />}
          {submitting ? 'Saving...' : 'Save and continue'}
        </button>
      </form>
      <button type="button" className="btn btn-default btn-block mt-2" onClick={onSignOut}>Sign out instead</button>
    </LoginBox>
  );
}
