import { useState } from 'react';
import { api, ApiError, type GapRuleInput, type GapRuleSummary } from '@/lib/api';

type Program = { id: string; name: string; officeName: string };

// Common rules the administrator can switch on with one click instead of
// filling in the rule form. Each needs its programs to exist (found by
// name); one already added (same name) is not offered again.
type Template = {
  name: string;
  why: string;
  kind: GapRuleInput['kind'];
  target: RegExp;
  source?: RegExp;
  minAge?: number;
  maxAge?: number;
};

const TEMPLATES: Template[] = [
  { name: 'Seniors not on the Senior Citizen list', why: 'Residents aged 60 or older who are not registered as senior citizens.', kind: 'missing', target: /senior/i, minAge: 60 },
  { name: 'Children aged 3 to 4 not in day care', why: 'Children of day care age with no day care record.', kind: 'missing', target: /day ?care/i, minAge: 3, maxAge: 4 },
  { name: 'Youth aged 15 to 30 not yet profiled', why: 'Young people with no youth profile record.', kind: 'missing', target: /youth/i, minAge: 15, maxAge: 30 },
  { name: 'Deceased still on the Senior Citizen list', why: 'People with a death record who are still listed as senior citizens. Check before the next payout.', kind: 'conflict', target: /senior/i, source: /death/i },
  { name: 'Deceased still on the PWD list', why: 'People with a death record who are still on the PWD list.', kind: 'conflict', target: /\bpwd\b|disab/i, source: /death/i },
  { name: 'Deceased still on the Solo Parent list', why: 'People with a death record who are still on the Solo Parent list.', kind: 'conflict', target: /solo parent/i, source: /death/i },
];

export function ReadyRules({ programs, rules, onAdded }: { programs: Program[]; rules: GapRuleSummary[]; onAdded: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const have = new Set(rules.map((r) => r.name.trim().toLowerCase()));
  const find = (re: RegExp) => programs.find((p) => re.test(p.name));
  const offer = TEMPLATES
    .filter((t) => !have.has(t.name.toLowerCase()))
    .map((t) => ({ t, target: find(t.target), source: t.source ? find(t.source) : undefined }))
    .filter((x) => x.target && (!x.t.source || x.source));

  async function add(x: (typeof offer)[number]) {
    setBusy(x.t.name);
    setError(null);
    try {
      await api.createProgramGapRule({
        name: x.t.name, description: x.t.why, kind: x.t.kind, targetModuleId: x.target!.id,
        sourceModuleIds: x.source ? [x.source.id] : [], minAge: x.t.minAge ?? null, maxAge: x.t.maxAge ?? null, sex: null, isActive: true,
      });
      onAdded();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add the rule');
    } finally {
      setBusy(null);
    }
  }

  if (offer.length === 0) return null;
  return (
    <section className="rr">
      <h3>Ready-made rules</h3>
      <p className="rr-muted">Common checks for Vigan's programs. Add one with a click; you can edit or switch it off later.</p>
      {error && <div className="alert alert-danger"><div className="body">{error}</div></div>}
      <ul className="rr-list">
        {offer.map((x) => (
          <li key={x.t.name}>
            <span>
              <strong>{x.t.name}</strong>
              <span className="rr-muted">{x.t.why} Program: {x.target!.officeName} · {x.target!.name}{x.source ? `; found in ${x.source.name}` : ''}.</span>
            </span>
            <button type="button" className="btn btn-default" disabled={busy !== null} onClick={() => add(x)}>{busy === x.t.name ? 'Adding...' : 'Add'}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
