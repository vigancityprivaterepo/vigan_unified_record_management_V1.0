import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { api, ApiError, type AccessNotification, type NotificationKind, type WaitingAccount } from '@/lib/api';

// The DPO's bell in the top bar: who accessed personal data in a way the DPO
// should know about (backend services/accessNotifications.ts). The count is
// checked every minute; opening the panel marks everything as seen, while
// the items that were new stay highlighted until the panel closes. DPO and
// mayor accounts the administrator created wait here until the DPO
// switches them on (security review 2026-10-21); they count in the badge.
// The mayor has the same bell, without those accounts: it is how both hear
// that the administrator reset a DPO or mayor password (owner, 2026-10-22).
const KIND: Record<NotificationKind, string> = {
  export: 'Export or print', shared: 'Shared data', shown: 'Details shown', afterHours: 'After hours', large: 'Large list',
  passwordReset: 'Password reset',
};
const POLL_MS = 60_000;

function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  return new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function NotificationBell({ onOpenPrivacy }: { onOpenPrivacy: () => void }) {
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<AccessNotification[] | null>(null);
  const [accounts, setAccounts] = useState<WaitingAccount[]>([]);
  // The password just made for an account, shown once.
  const [issued, setIssued] = useState<{ id: string; password: string } | null>(null);
  const [activating, setActivating] = useState<string | null>(null);
  const [activateError, setActivateError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  const refresh = useCallback(() => {
    api.notifications().then((r) => { setUnread(r.unread); setItems(r.items); setAccounts(r.accounts); setFailed(false); }).catch(() => setFailed(true));
  }, []);
  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, POLL_MS);
    return () => window.clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  function toggle() {
    if (open) { setOpen(false); setIssued(null); refresh(); return; }
    setOpen(true);
    refresh();
    if (unread > 0) api.markNotificationsSeen().then(() => setUnread(0)).catch(() => undefined);
  }

  async function activate(a: WaitingAccount) {
    if (!window.confirm(`Switch on ${a.fullName || a.username} (${a.role === 'dpo' ? 'Data Protection Officer' : 'City Mayor'})? A new password will be shown once for you to hand over.`)) return;
    setActivating(a.id);
    setActivateError(null);
    try {
      const { oneTimePassword } = await api.activateOversightAccount(a.id);
      setIssued({ id: a.id, password: oneTimePassword });
    } catch (err) {
      setActivateError(err instanceof ApiError ? err.message : 'Could not switch the account on');
    } finally {
      setActivating(null);
    }
  }

  const badge = unread + accounts.length;
  return (
    <div className="nb" ref={wrap}>
      <button type="button" className="btn btn-default ws-topbar-btn nb-btn" aria-haspopup="dialog" aria-expanded={open}
        aria-label={badge ? `Notifications, ${badge} new` : 'Notifications'} onClick={toggle}>
        <Icon name="bell" size={17} />
        {badge > 0 && <span className="nb-count" aria-hidden="true">{badge > 99 ? '99+' : badge}</span>}
      </button>
      {open && (
        <div className="nb-panel" role="dialog" aria-label="Data access notifications">
          <div className="nb-head">
            <strong>Data access</strong>
            <span>Last 30 days</span>
          </div>
          {accounts.length > 0 && (
            <div className="nb-accounts">
              <div className="nb-sub">Waiting for you to switch on</div>
              {activateError && <p className="nb-err">{activateError}</p>}
              {accounts.map((a) => (
                <div key={a.id} className="nb-account">
                  <div>
                    <div className="nb-what">{a.fullName || a.username}</div>
                    <div className="nb-who">{a.role === 'dpo' ? 'Data Protection Officer' : 'City Mayor'} · <span className="mono">{a.username}</span></div>
                    {issued?.id === a.id && (
                      <div className="nb-pass">Password: <b className="mono">{issued.password}</b><br />Give it to the person directly. It will not be shown again.</div>
                    )}
                  </div>
                  {issued?.id !== a.id && (
                    <button type="button" className="btn btn-primary btn-sm" disabled={activating !== null} onClick={() => activate(a)}>
                      {activating === a.id ? 'Switching on...' : 'Activate'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {failed && <p className="nb-empty">Could not load notifications. They will be checked again in a minute.</p>}
          {!failed && items === null && <span className="spinner-border text-primary" />}
          {items?.length === 0 && <p className="nb-empty">Nothing to report. Exports, shared data, details shown, after-hours looks and large lists will show here.</p>}
          <ul className="nb-list">
            {items?.map((n) => (
              <li key={n.id} className={n.unread ? 'is-new' : undefined}>
                <div className="nb-what">{n.what}{n.rows != null && n.rows > 1 ? ` · ${n.rows.toLocaleString()} people` : ''}</div>
                <div className="nb-who"><b>{n.who}</b>{n.office ? ` · ${n.office}` : n.role ? ` · ${n.role}` : ''}</div>
                <div className="nb-meta">
                  {n.kinds.map((k) => <span key={k} className={`nb-kind is-${k}`}>{KIND[k]}</span>)}
                  <span className="nb-time">{ago(n.at)}</span>
                </div>
              </li>
            ))}
          </ul>
          <button type="button" className="nb-foot" onClick={() => { setOpen(false); onOpenPrivacy(); }}>Open the full access log in Privacy</button>
        </div>
      )}
    </div>
  );
}
