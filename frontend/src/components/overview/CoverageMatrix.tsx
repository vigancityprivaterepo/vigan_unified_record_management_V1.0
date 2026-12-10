import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { shortName } from '@/components/shell/OfficeSidebar';
import type { CityOverview } from '@/lib/api';

const SHOWN = 12;

// Share of a barangay's residents in an office's programs -> shade step 1-5.
// Every cell also prints its number, so the shade is never the only cue.
function step(n: number, residents: number): number {
  if (!n || !residents) return 0;
  const s = n / residents;
  return s < 0.05 ? 1 : s < 0.15 ? 2 : s < 0.3 ? 3 : s < 0.5 ? 4 : 5;
}

// Barangays down the side (lowest coverage first), offices across. Choosing
// a barangay filters the rest of the page to it.
export function CoverageMatrix({ coverage, selected, onSelect }: {
  coverage: CityOverview['coverage'];
  selected: string | null;
  onSelect: (b: { code: string; name: string } | null) => void;
}) {
  const [all, setAll] = useState(false);
  const rows = all ? coverage.barangays : coverage.barangays.slice(0, SHOWN);
  return (
    <>
      <div className="ov-scale" aria-hidden="true">
        <span>Share of residents in the office's programs:</span>
        {[1, 2, 3, 4, 5].map((s) => <i key={s} style={{ background: `var(--ov-cell-${s})`, outline: s === 1 ? '1px solid var(--border)' : undefined }} />)}
        <span>under 5% to 50% or more</span>
      </div>
      <div className="ov-matrix-wrap">
        <table className="ov-matrix">
          <caption className="ov-sr">Residents in programs, by barangay and office. Lowest coverage first.</caption>
          <thead>
            <tr>
              <th scope="col">Barangay</th>
              <th scope="col" className="cov">In any program</th>
              <th scope="col">Residents</th>
              {coverage.offices.map((o) => <th key={o.id} scope="col" title={o.name}>{o.shortName ?? shortName(o.name)}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => {
              const on = selected === b.code;
              const share = b.residents ? (b.served / b.residents) * 100 : 0;
              return (
                <tr key={b.code} className={on ? 'is-on' : undefined}>
                  <th scope="row">
                    <button type="button" aria-pressed={on} onClick={() => onSelect(on ? null : { code: b.code, name: b.name })}>{b.name}</button>
                  </th>
                  <td className="cov">
                    {b.residents === 0
                      ? <span className="ov-flag"><Icon name="alert" size={16} />No residents registered</span>
                      : (
                        <span className="cov-line">
                          <span className="ov-track" aria-hidden="true"><span style={{ width: `${share}%` }} /></span>
                          <span>{share.toFixed(0)}% <span className="text-muted">({b.served.toLocaleString()})</span></span>
                        </span>
                      )}
                  </td>
                  <td>{b.residents.toLocaleString()}</td>
                  {coverage.offices.map((o) => {
                    const n = b.byOffice[o.id] ?? 0;
                    return (
                      <td key={o.id} title={b.residents ? `${o.name}: ${n.toLocaleString()} of ${b.residents.toLocaleString()} residents` : undefined}>
                        <span className="ov-cell" data-step={step(n, b.residents)}>{n.toLocaleString()}</span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {coverage.barangays.length > SHOWN && (
        <button type="button" className="ov-more" onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show all ${coverage.barangays.length} barangays`}
        </button>
      )}
    </>
  );
}
