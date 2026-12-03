import type { CityOverview } from '@/lib/api';

// Registered -> in a program -> in 2+ programs, drawn as a funnel: each band
export function ProgramFunnel({ funnel }: { funnel: CityOverview['funnel'] }) {
  const base = Math.max(1, funnel.registered);
  const steps = [
    { label: 'Registered', value: funnel.registered, fill: 'var(--ov-f1)', ink: 'var(--ov-f-ink)' },
    { label: 'In a program', value: funnel.inProgram, fill: 'var(--ov-f2)', ink: 'var(--ov-f-ink)' },
    { label: 'In 2 or more programs', value: funnel.inTwoPlus, fill: 'var(--ov-f3)', ink: 'var(--ov-f3-ink)' },
  ];
  const w = (v: number) => Math.max(8, (v / base) * 100);
  const band = 100 / steps.length;
  return (
    <div className="ov-funnel">
      <div className="ov-funnel-shape" aria-hidden="true">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          {steps.map((s, i) => {
            const top = w(s.value);
            const bottom = w(steps[i + 1]?.value ?? s.value * 0.6);
            const y0 = i * band + (i ? 1 : 0), y1 = (i + 1) * band;
            return <polygon key={s.label} fill={s.fill} points={`${50 - top / 2},${y0} ${50 + top / 2},${y0} ${50 + bottom / 2},${y1} ${50 - bottom / 2},${y1}`} />;
          })}
        </svg>
        {steps.map((s, i) => (
          <span key={s.label} className="ov-funnel-pct" style={{ top: `${(i + 0.5) * band}%`, color: s.ink }}>{((s.value / base) * 100).toFixed(1)}%</span>
        ))}
      </div>
      <div className="ov-funnel-labels">
        {steps.map((s, i) => {
          const prev = steps[i - 1];
          return (
            <div key={s.label}>
              <span>{s.label}</span>
              <strong>{s.value.toLocaleString()}</strong>
              {prev && <p className="ov-funnel-drop">{(prev.value - s.value).toLocaleString()} not yet</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
