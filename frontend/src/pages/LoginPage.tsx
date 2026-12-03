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
    <div className="login">
      <CityPanel />

      <main className="login-main">
        <div className="login-card">
          <h2>Sign in</h2>
          <p className="login-sub">Use the account your office gave you.</p>

          <form onSubmit={handleSubmit} className="login-form" noValidate={false}>
            <div className="field">
              <label className="field-label" htmlFor="username">Username</label>
              <input
                id="username"
                className="input"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoFocus
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="password">Password</label>
              <div className="login-password">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  className="input"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={watchCaps}
                  onKeyDown={watchCaps}
                  onBlur={() => setCapsLock(false)}
                  required
                />
                <button type="button" className="login-reveal" onClick={() => setShowPassword((v) => !v)} aria-pressed={showPassword} aria-controls="password">
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              {capsLock && <p className="login-hint" role="status"><Icon name="alert" size={15} />Caps Lock is on</p>}
            </div>

            {error && (
              <div className="alert danger" role="alert">
                <div className="body">{error}</div>
              </div>
            )}

            <button type="submit" className="btn btn--primary login-submit" disabled={submitting}>
              {submitting && <span className="spinner sm" />}
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <p className="login-help">Forgot your password or locked out? Ask the system administrator to reset it.</p>
        </div>
      </main>
    </div>
  );
}

function CityPanel() {
  return (
  <aside className="login-city" aria-label="City Government of Vigan">
    <div className="login-seal">
      <img src={logoUrl} alt="City of Vigan seal" />
    </div>
    <p className="login-lgu">City Government of Vigan, Ilocos Sur</p>
    <h1 className="login-name">Vigan City Records</h1>
    <p className="login-full">Unified Central Record Management System</p>
    <ul className="login-facts">
      <li><Icon name="users" size={18} />One record for each resident, shared by every office</li>
      <li><Icon name="shield" size={18} />Every look at personal information is logged</li>
      <li><Icon name="building" size={18} />For city hall staff only</li>
    </ul>
  </aside>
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
    <div className="login">
      <CityPanel />
      <main className="login-main">
        <div className="login-card">
          <h2>Choose a new password</h2>
          <p className="login-sub">
            Signed in as <b>{session.fullName ?? session.username}</b>. Your password was set by someone else, so choose your own before continuing.
          </p>
          <form onSubmit={handleSubmit} className="login-form">
            <div className="field">
              <label className="field-label" htmlFor="cp-current">Password you signed in with</label>
              <input id="cp-current" type="password" className="input" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoFocus />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="cp-new">New password</label>
              <input id="cp-new" type="password" className="input" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} required />
              <p className="login-help" style={{ margin: '6px 0 0', textAlign: 'left' }}>At least 8 characters. Do not share it with anyone, the administrator included.</p>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="cp-confirm">New password again</label>
              <input id="cp-confirm" type="password" className="input" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            </div>
            {error && (
              <div className="alert danger" role="alert">
                <div className="body">{error}</div>
              </div>
            )}
            <button type="submit" className="btn btn--primary login-submit" disabled={submitting}>
              {submitting && <span className="spinner sm" />}
              {submitting ? 'Saving...' : 'Save and continue'}
            </button>
          </form>
          <p className="login-help"><button type="button" className="btn btn--ghost" onClick={onSignOut}>Sign out instead</button></p>
        </div>
      </main>
    </div>
  );
}
