import { createContext, useContext } from 'react';
import type { StaffRole } from '@/lib/api';

// What the signed-in account may do on the shared admin-console pages. The
// backend enforces all of it (middleware/auth.ts); this only keeps screens
// from offering what would be refused. Owner decision 2026-10-20 (RA 10173):
//  - administrator: runs the system (offices, accounts, rules, charts) but
//    sees no personal information;
//  - DPO: sees everything, may export, answers data requests, decides data
//    sharing and makes the registry corrections those lead to;
//  - mayor: sees everything, changes, exports and prints nothing;
//  - viewer (councilors): counts and charts only;
//  - office staff: everything within their own office on screen, but no
//    files or printouts of people (owner decisions 2026-10-20/21: only the
//    DPO exports and prints, so data sharing cannot be bypassed). Reports
//    with counts only can still be printed and exported.
export type Access = {
  names: boolean;   // people: names, records, the lists behind a count
  edit: boolean;    // system setup: offices, rules, charts, accounts
  exports: boolean; // download files (CSV) of people
  prints: boolean;  // print people: lists, call sheets, certificates, IDs
  privacy: boolean; // data requests, data sharing, registry corrections
};

const OFFICE: Access = { names: true, edit: true, exports: false, prints: false, privacy: false };

export function accessFor(role: StaffRole): Access {
  switch (role) {
    case 'admin': return { names: false, edit: true, exports: false, prints: false, privacy: false };
    case 'dpo': return { names: true, edit: false, exports: true, prints: true, privacy: true };
    case 'mayor': return { names: true, edit: false, exports: false, prints: false, privacy: false };
    case 'viewer': return { names: false, edit: false, exports: false, prints: false, privacy: false };
    default: return OFFICE;
  }
}

export const AccessContext = createContext<Access>(OFFICE);
export const useAccess = () => useContext(AccessContext);
// True when nothing in the system setup can be changed (viewer, DPO, mayor).
export const useViewOnly = () => !useContext(AccessContext).edit;
