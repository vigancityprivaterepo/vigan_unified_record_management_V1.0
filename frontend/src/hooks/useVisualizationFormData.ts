import { useEffect, useState } from 'react';
import { api, type Office, type OfficeModule } from '@/lib/api';

// Shared by CreateVisualizationPage and AllVisualizationsPage (its edit
// modal) -- both need the same offices/modules/barangays lookups to feed
// VisualizationForm, and neither should have to fetch it twice.
// office: an office staff board -- only that office and its programs (the
// admin office/module lists aren't available to office staff).
export function useVisualizationFormData(office?: { office: Office; modules: OfficeModule[] }) {
  const [offices, setOffices] = useState<Office[]>([]);
  const [modulesByOffice, setModulesByOffice] = useState<Record<string, OfficeModule[]>>({});
  const [barangays, setBarangays] = useState<Array<{ code: string; name: string }>>([]);

  useEffect(() => {
    api.barangays().then(setBarangays).catch(() => setBarangays([]));
    if (office) {
      setOffices([office.office]);
      setModulesByOffice({ [office.office.id]: office.modules });
      // Programs other offices shared with this one through the DPO (read
      // access, still open) can be chart sources too, listed under their
      // own office. The server limits them to the approved barangay.
      api
        .officeDataShares(office.office.id)
        .then(({ shares }) => {
          const open = shares.filter((s) => s.state === 'approved' && s.mode === 'access');
          if (open.length === 0) return;
          const from = new Map<string, { office: Office; modules: OfficeModule[] }>();
          for (const s of open) {
            const src = s.program.office;
            const entry = from.get(src.id) ?? { office: { id: src.id, name: `${src.name} (shared with you)`, slug: '', description: null, isActive: true }, modules: [] };
            if (!entry.modules.some((m) => m.id === s.program.id)) {
              entry.modules.push({ id: s.program.id, name: s.barangay ? `${s.program.name} (${s.barangay.name} only)` : s.program.name } as OfficeModule);
            }
            from.set(src.id, entry);
          }
          setOffices([office.office, ...[...from.values()].map((e) => e.office)]);
          setModulesByOffice({ [office.office.id]: office.modules, ...Object.fromEntries([...from].map(([id, e]) => [id, e.modules])) });
        })
        .catch(() => {});
      return;
    }
    api
      .listOffices()
      .then(async (offs) => {
        setOffices(offs);
        const entries = await Promise.all(
          offs.map(async (o) => [o.id, await api.listOfficeModules(o.id).catch(() => [])] as const),
        );
        setModulesByOffice(Object.fromEntries(entries));
      })
      .catch(() => {
        setOffices([]);
        setModulesByOffice({});
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [office?.office.id, office?.modules]);

  return { offices, modulesByOffice, barangays };
}
