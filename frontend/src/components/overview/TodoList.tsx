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
  return (
    <ol className="ov-todo">
      {items.map((i, n) => {
        const isDone = i.count === 0;
        const enabled = !isDone && canOpen(i.tab);
        return (
          <li key={i.key}>
            <button type="button" className={`ov-todo-row${isDone ? ' is-done' : ''}`} disabled={!enabled} onClick={() => onNavigate?.(i.tab)}>
              <span className="ov-todo-rank">{String(n + 1).padStart(2, '0')}.</span>
              <span className="ov-todo-tile" aria-hidden="true"><Icon name={isDone ? 'check' : i.icon} size={20} /></span>
              <span className="ov-todo-what">{i.what}<span>{isDone ? 'Done' : i.detail}</span></span>
              <span className="ov-todo-count">{i.count.toLocaleString()}<small>{i.unit}</small></span>
              <span className="ov-todo-go" aria-hidden="true">{enabled && <Icon name="chevR" size={18} />}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
