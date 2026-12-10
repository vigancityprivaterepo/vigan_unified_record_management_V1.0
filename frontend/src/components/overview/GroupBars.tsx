import { useState } from 'react';
import { Icon } from '@/components/Icon';
import type { CityOverview } from '@/lib/api';
import { ICONS, officeColor } from '@/lib/officeTheme';

const SHOWN = 7;

// Citizens per program, largest first. The office's own icon tile names
// who runs it (DESIGN.md: office color on icon tiles only); the bar is
// scaled to the largest group and the number is printed beside it.
export function GroupBars({ groups, registered }: { groups: CityOverview['groups']; registered: number }) {
  const [all, setAll] = useState(false);
  if (groups.length === 0) return <p className="text-muted" style={{ margin: 0 }}>No one is in a program yet.</p>;
  const max = Math.max(1, ...groups.map((g) => g.citizens));
  const shown = all ? groups : groups.slice(0, SHOWN);
  return (
    <>
      <ul className="ov-bars">
        {shown.map((g) => (
          <li key={g.moduleId} className="ov-bar-row">
            <span className="ov-bar-tile" role="img" aria-label={g.office} title={g.office} style={{ background: officeColor(g.officeHue, 'acc') }}>
              <Icon name={ICONS[g.officeIcon] ? g.officeIcon : 'building'} size={20} />
            </span>
            <span className="ov-bar-name">{g.name}<span>{g.office}</span></span>
            <span className="ov-track" aria-hidden="true"><span style={{ width: `${(g.citizens / max) * 100}%` }} /></span>
            <strong title={`${((g.citizens / Math.max(1, registered)) * 100).toFixed(1)}% of the registry`}>{g.citizens.toLocaleString()}</strong>
          </li>
        ))}
      </ul>
      {groups.length > SHOWN && (
        <button type="button" className="ov-more" onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show all ${groups.length} programs`}
        </button>
      )}
    </>
  );
}
