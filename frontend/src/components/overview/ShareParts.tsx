import type { DataShare, ShareState } from '@/lib/api';

// Shared by the DPO's Data sharing page and an office's own.

const STATE_LABEL: Record<ShareState, string> = {
  pending: 'Waiting for the DPO',
  approved: 'Approved',
  refused: 'Refused',
  revoked: 'Ended by the DPO',
  expired: 'Ended',
};
const STATE_PILL: Record<ShareState, string> = {
  pending: 'ws-pill--review',
  approved: 'ws-pill--linked',
  refused: 'ws-pill--muted',
  revoked: 'ws-pill--muted',
  expired: 'ws-pill--muted',
};

export function SharePill({ share }: { share: DataShare }) {
  return <span className={`ws-pill ${STATE_PILL[share.state]}`}>{STATE_LABEL[share.state]}</span>;
}

export const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' });

// "Access in the system for 30 days" / "A file from the DPO", plus the end
// date once access is running.
export function shareTerms(s: DataShare): string {
  if (s.mode === 'export') return 'A file from the DPO';
  if (s.state === 'approved' && s.expiresAt) return `Access in the system until ${longDate(s.expiresAt)}`;
  return `Access in the system for ${s.days} ${s.days === 1 ? 'day' : 'days'}`;
}

export function shareScope(s: DataShare): string {
  return `${s.program.name} (${s.program.office.name}), ${s.barangay ? s.barangay.name : 'all barangays'}`;
}
