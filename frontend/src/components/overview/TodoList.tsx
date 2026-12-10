import { Icon } from '@/components/Icon';
import type { AdminTab } from '@/components/shell/AdminSidebar';
import type { CityAttention } from '@/lib/api';
import type { Access } from '@/lib/viewOnly';

type Item = { key: string; tab: AdminTab; icon: string; what: string; detail: string; count: number; unit: string };

// Follow-up lists from the other pages, biggest first. Each row opens the
// page that holds the names. Finished items sink to the bottom as "Done".
export function todoItems(attention: CityAttention, duplicates: number | null): Item[] {
  const relief = attention.disaster.relief;
  const items: Item[] = [
    { key: 'gaps', tab: 'gaps', icon: 'target', what: 'Qualify for a program but not in it', detail: 'Program gaps', count: attention.gaps.notServed, unit: 'people' },
    relief
      ? { key: 'relief', tab: 'disaster', icon: 'alert', what: 'Households without relief', detail: relief.label, count: relief.notReached, unit: 'households' }
      : { key: 'evac', tab: 'disaster', icon: 'alert', what: 'Need help, now in an evacuation center', detail: 'Disaster lists', count: attention.disaster.evacuatedNow, unit: 'people' },
    { key: 'renewals', tab: 'renewals', icon: 'store', what: 'Business permits not renewed', detail: `For ${attention.renewals.year}`, count: attention.renewals.notRenewed, unit: 'businesses' },
    { key: 'cleanup', tab: 'gaps', icon: 'list', what: 'On a program list they should not be on', detail: 'Program gaps', count: attention.gaps.cleanup, unit: 'people' },
    {
      key: 'privacy', tab: 'privacy', icon: 'shield', what: 'Data requests waiting for an answer',
      detail: attention.privacy.oldestDays != null ? `Oldest is ${attention.privacy.oldestDays} ${attention.privacy.oldestDays === 1 ? 'day' : 'days'} old` : 'Privacy',
      count: attention.privacy.open, unit: 'requests',
    },
  ];
  if (duplicates != null) items.push({ key: 'dupes', tab: 'queue', icon: 'users', what: 'Possible duplicate citizens', detail: 'Duplicate review', count: duplicates, unit: 'to review' });
  return [...items.filter((i) => i.count > 0).sort((a, b) => b.count - a.count), ...items.filter((i) => i.count === 0)];
}

export function TodoList({ items, access, onNavigate }: {
  items: Item[];
  access: Access;
  onNavigate?: (tab: AdminTab) => void;
}) {
  // Duplicate review is the administrator's; Privacy the DPO's and mayor's;
  // a viewer opens Program gaps only (counts).
  const canOpen = (tab: AdminTab) => !!onNavigate && (
    tab === 'queue' ? access.edit : tab === 'privacy' ? access.names : access.names || access.edit || tab === 'gaps');
  // AdminLTE Dashboard v3 "Online Store Overview": an icon on the left, the
  // figure and what it counts on the right, one rule between rows.
  return (
    <div className="lte-overview">
      {items.map((i) => {
        const isDone = i.count === 0;
        const enabled = !isDone && canOpen(i.tab);
        return (
          <button key={i.key} type="button" className="lte-overview-row" disabled={!enabled} onClick={() => onNavigate?.(i.tab)}>
            <span className={`lte-overview-icon ${isDone ? 'text-success' : 'text-danger'}`} aria-hidden="true"><Icon name={isDone ? 'check' : i.icon} size={26} /></span>
            <span className="d-flex flex-column text-right">
              <span className="font-weight-bold">
                {!isDone && <Icon name="arrowUp" size={13} strokeWidth={2.4} className="text-danger mr-1" />}
                {i.count.toLocaleString()} <small className="text-muted font-weight-normal">{i.unit}</small>
              </span>
              <span className="text-muted text-uppercase small">{i.what}</span>
              <span className="text-muted small">{isDone ? 'Done' : i.detail}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
