import type { OfficeModule, StaffRole } from '@/lib/api';

// Help: one line per page or task, describing what the app does today.
// Office staff only see entries for pages their office has (Program gaps,
// Disaster lists, Business renewals, Link to registry).
type Item = [string, string];

const OFFICE_BASE: Item[] = [
  ['Home', 'The main button registers into your office’s main program, with search next to it. Follow up lists what needs action, one line each with View list. Recently added shows the latest records. Each program or module, with its count, is under Programs / Modules in the sidebar.'],
  ['Register someone', 'Use the main button on Home, or open a program or module under Programs / Modules and use its New registration button. Step 1 checks the city registry for the person first, so nobody gets entered twice.'],
  ['Status', '“Matched to a resident” means the person was already in the city registry. “New resident” means this registration added them. “Admin checking” means the name was close to someone else’s and the administrator will decide. “Needs matching” means the record is not yet tied to a resident: use Link to registry.'],
  ['Find a record', 'Use the search box at the top, or open Records and filter by status.'],
  ['Follow up on a program', 'Each program’s page shows Follow up above its records: records not yet tied to a resident (with Link to registry where the program allows it) and the Program gaps lists for that program, each with View list.'],
  ['Open a record', 'Click a name in Records. You see the record’s answers, the person’s other records in your office, and its history (who added or changed it, when and why), with Edit, Print and Archive. A record that Needs matching lists the residents it may be: choose This is the person.'],
  ['Correct a record', 'Use Edit on the record’s row and give a reason. The old and new values are saved to the audit trail. To fix the name or birthdate of a registered citizen, ask an administrator.'],
  ['Remove a mistake', 'Open More on the record’s row, choose Archive, and give a reason. Archived records stay under the Archived filter, where Restore brings them back.'],
  ['Import from a spreadsheet', 'On Records, choose Import and pick a CSV file. Match its columns to the form, then Check rows: nothing is saved until you import. Rows with problems are skipped and can be downloaded to fix.'],
  ['Charts', 'Build charts from your office’s programs on Charts. Pin to Home shows a chart on your Home page. Open a chart and click a bar, slice or point to list the records it counts. History shows the same numbers month by month, and Data used shows what each program collects and how completely it is filled in. Opening the records is recorded in the audit log.'],
  ['Certificates and IDs', 'A certification or program ID carries personal information, so the Data Protection Officer prints it. Ask through Data sharing.'],
  ['Report', 'On Records, Report counts a program’s registrations for any period by sex, age group, barangay and month. Print it or export it as CSV.'],
];

const OFFICE_FILES: Item = ['Personal information stays on screen', 'Offices see their records on screen but do not download or print lists of people, certificates or IDs. For those, ask the Data Protection Officer under Data sharing. Reports with counts only can still be printed and exported.'];
const OFFICE_GAPS: Item = ['Program gaps', 'People who qualify for your programs but are not in them yet, and lists that need cleanup, such as deceased people still on a list. The city administrator sets the rules. On a Not yet served list, set what came of contacting each person and show only who is not yet contacted. Opening a list is recorded in the audit log.'];
const OFFICE_DISASTER: Item = ['Disaster lists', 'Residents who may need help to evacuate (seniors, children under 5, PWD, pregnant women, solo parents) by barangay and household, on screen. Choose a relief event to see who has not received relief yet, and use Mark received as each household gets it. Each household can claim once per event. For a printed rescue list, ask the Data Protection Officer.'];
const OFFICE_RENEWALS: Item = ['Business renewals', 'Businesses whose latest permit is older than this year, by barangay and line of business. Filter the list to follow up with owners.'];
const OFFICE_SHARING: Item = ['Data sharing', 'To use another office\u2019s records, ask the Data Protection Officer under Data sharing: which program, which barangay, what it is for, and whether you need to read the records here for some days or a file. The DPO may approve, give less, or refuse with a reason. Approved access opens the records read only until its end date; every page you open is logged. While it lasts, the shared program is also listed under Data sources on Charts (only the approved barangay is counted, the people behind the chart stay closed, and it counts 0 once the access ends).'];
const OFFICE_LINK: Item = ['Link to registry', 'For programs where the registry link is optional, Records has Link to registry. Compare each saved name with the possible citizen (birthdate, barangay) and link only when sure. Matches with the same name and birthdate can be linked all at once.'];

const ADMIN_HELP: Item[] = [
  ['What this account sees', 'The administrator runs the system: offices, programs and forms, staff accounts, rules and charts, all counts. Names and records (Citizens, Households, the people behind a list or a chart, exports) are for the Data Protection Officer and the mayor only (RA 10173). Duplicate review stays with you, and every look there is logged.'],
  ['Overview', 'Key numbers with the change since last month, the to-do lists by people affected, the monthly trend with a forecast, and which barangays each office reaches. Choose a barangay to filter the page.'],
  ['Visualizations', 'Build charts from any office’s programs. Add to dashboard shows a chart on the dashboard. Open a chart and click a bar, slice or point to list the records it counts. History shows the same numbers month by month, and Data used shows what each program collects and how completely it is filled in. Opening or exporting the records is recorded in the audit log.'],
  ['Overview, Details tab', 'Charts across all offices: program combinations, barangay ranking, underserved barangays, households by number of programs, registrations over time, and what each office must fix in its data. Click a bar or a point to filter the page.'],
  ['Citizens and Households (DPO and mayor)', 'Look up a person or a household. A citizen’s profile shows their records in every office, and under Privacy, who viewed or changed the record. When Civil Registry records a death, the person leaves their household (the spouse, or else the oldest adult, becomes head if they headed it), is taken off every list that has a “Deceased still on the list” rule in Program gaps, and no longer shows in Citizens. The death record stays in the Death program; archiving it undoes the changes. A household also has Living conditions (water, toilet, electricity, house and lot, internet): open the household and choose Record or Edit.'],
  ['Program gaps', 'People who qualify for a program but are not in it, and lists that need cleanup. Manage rules adds, edits or switches off a rule; Ready-made rules add common checks (seniors not listed, deceased still on a list) with one click. Each office sees the rules for its own programs. On a Not yet served list, set what came of contacting each person (will come in, does not want it, could not be found, no longer lives here), show only who is not yet contacted, and print the list for a barangay to bring along. A person leaves the list once they are registered.'],
  ['Assistance', 'What households received from every office in a period: households assisted, assisted four or more times, and not assisted at all, by program and by barangay. Click a count or a barangay to list the households. A program is counted once “Counts as assistance” is ticked in its settings (Offices, Manage, the program); each of its records is then one release, valued by the amount field chosen there. A household’s page lists what it has received. Where the server is connected to the AICS system, assistance released there is pulled in on its own every few minutes (Pull now does it at once): each release is matched to the citizen by name and birthdate, a new citizen is added when there is none, and a name that is only close goes to Duplicate review. Opening and exporting the list is recorded in the audit log.'],
  ['Disaster lists', 'Residents who may need help to evacuate, by barangay and household, and who has received relief for an event. CDRRMO records relief from its own Disaster lists.'],
  ['Business renewals', 'Businesses whose latest permit is older than this year, from BPLO’s Business Permits records.'],
  ['Heritage zone', 'Businesses, building and occupancy permits and zoning clearances inside the barangays you mark as the heritage zone. Choose barangays sets which ones count.'],
  ['Duplicate review', 'Registrations whose name and birthdate were close to an existing citizen wait here until you approve (same person) or reject (different person). Below them, citizens already in the registry who look like the same person: keep one, or mark them as different people.'],
  ['Office workspaces', 'Open any office\u2019s charts. When an office hands you a spreadsheet, pick the program and use Import to bulk import it for them: the same steps as the office\u2019s own Import, and logged under your name. The saved records are for the DPO and the mayor, read only.'],
  ['Offices', 'Create offices. Manage opens the office’s own page with tabs: Details (names, and the main action on its Home), Programs & forms, Color & icon, and Staff. Deactivate and Delete are at the top.'],
  ['Staff accounts', 'Add staff accounts, reset passwords, and deactivate accounts that are no longer used. Deactivating keeps the person\u2019s name in the audit log. A new DPO or mayor account starts switched off: the Data Protection Officer switches it on from the bell and gives the person their password. For a DPO or mayor account you can correct the name and position, reset a forgotten password and switch it off. Switch on sets a password and turns a switched-off account back on, for when no DPO is there to do it. After either, the person must choose a new password at their next sign-in, and every DPO and the mayor are told.'],
  ['Matching settings (in Duplicate review)', 'How close two registrations must be before they are treated as the same citizen.'],
];

// The Data Protection Officer (RA 10173).
const DPO_HELP: Item[] = [
  ['What this account sees', 'Everything, names included, in every office. Every record you open is logged like anyone else\u2019s, and the mayor can read the log.'],
  ['New DPO or mayor accounts', 'An account the administrator creates for a DPO or the mayor waits under the bell, switched off. Choose Activate to switch it on: a new password is shown once for you to hand to the person, who chooses their own at the first sign-in. If the administrator resets a DPO or mayor password, the bell tells you.'],
  ['Notifications (the bell)', 'Tells you who accessed personal data in a way you should know about: exports and prints, records opened through Data sharing, hidden details shown in Who needs help, any look before 7 AM, after 7 PM or on a weekend, and lists of 100 people or more. Your own activity is left out. The number is what is new since you last opened it; opening the bell marks it as seen. The last 30 days are listed; the full log is under Privacy.'],
  ['Privacy', 'Who viewed and exported citizens\u2019 data each month, and citizens\u2019 requests to see, correct or delete their data. Record a request, then update it when it is answered.'],
  ['Data sharing', 'Offices asking for another office\u2019s records. Approve (you may give one barangay instead of the city, or fewer days), refuse with a reason, or end access early. For an approved file, download it and hand it over; the download lists every person in it in their access history.'],
  ['Who needs help', 'The mayor’s dashboard, open to you as well: residents who qualify for help but received none in the last 12 months. Every list, profile and Show is recorded in the residents’ access history.'],
  ['Corrections', 'Citizens and Households: correct government IDs, household members and living conditions when a request calls for it. Office records stay with their offices.'],
  ['Exports', 'Export masterlist and the program lists are CSV files with personal data. Every export is recorded in the audit log.'],
  ['What it does not do', 'Set up offices, rules, charts or staff accounts, and approve duplicate merges: those stay with the administrator.'],
];

// The city mayor: everything, read only.
const MAYOR_HELP: Item[] = [
  ['Who needs help', 'Your first page. Residents who qualify for help but received none in the last 12 months, most urgent first: a vulnerable group (60+, PWD, solo parent, 4Ps), poor living conditions, income below the poverty line, or open requests at PACC. Search a name or pick a barangay; Show more loads the next ones. Tap a resident to see why they were flagged and what their household received. Birthdate and street stay hidden until you tap Show; every look is recorded.'],
  ['What this account sees', 'Everything, names included, in every office, but nothing can be changed, exported or printed. Every record you open is logged.'],
  ['Privacy and Data sharing', 'Read the data requests and the data sharing decisions the Data Protection Officer makes, to consult with the DPO.'],
  ['Notifications (the bell)', 'The same feed the DPO gets: exports and prints, shared data, after-hours looks and large lists, and any time the administrator resets a DPO or mayor password. If the administrator resets yours, you choose a new one at your next sign-in.'],
  ['Overview', 'Key numbers with the change since last month, the to-do lists, the monthly trend and barangay coverage. Click a to-do line to open the list.'],
];

// A view-only account (councilors, other city officials).
const VIEWER_HELP: Item[] = [
  ['What this account sees', 'The city as counts and charts. It does not show names or records, cannot export, and cannot change anything. For a list of people, ask the office concerned or the administrator.'],
  ['Overview', 'Which barangays the city\u2019s programs reach, entries per month by office, citizens in more than one program, and the follow-up counts under Needs attention. Click a barangay to filter the page.'],
  ['Visualizations', 'Charts built from every office\u2019s programs. Pick an office, or Cross-office for charts that combine several. Open a chart and click a bar, slice or point: History shows the same numbers month by month, and Data used shows what each program collects.'],
  ['Overview, Details tab', 'Which barangays are least reached, households by number of programs, whether programs are keeping up, and what each office must fix in its data.'],
  ['Program gaps', 'How many people qualify for a program but are not in it yet, how many of them have been contacted, and lists that need cleanup.'],
  ['Assistance', 'How many households received help from any office in a period, how many were helped four or more times, how many not at all, and the value released by program.'],
  ['Sample data', 'Anything tagged Sample is example data, not real records.'],
];

export function HelpContent({ role, lists, modules = [] }: {
  role: StaffRole;
  // Office staff: which shared lists their office has (GET /offices/:id/lists).
  lists?: { programGaps: number; disasterLists: boolean; businessRenewals?: boolean } | null;
  modules?: OfficeModule[];
}) {
  const items = role === 'admin'
    ? ADMIN_HELP
    : role === 'viewer'
      ? VIEWER_HELP
      : role === 'dpo'
        ? DPO_HELP
        : role === 'mayor'
          ? MAYOR_HELP
          : [
        ...OFFICE_BASE,
        ...(modules.some((m) => m.collectPersonInfo && !m.requiresCitizenLink) ? [OFFICE_LINK] : []),
        ...(lists?.programGaps ? [OFFICE_GAPS] : []),
        ...(lists?.disasterLists ? [OFFICE_DISASTER] : []),
        ...(lists?.businessRenewals ? [OFFICE_RENEWALS] : []),
        OFFICE_SHARING,
        OFFICE_FILES,
      ];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {items.map(([title, body], i) => (
        <div key={title} className="ws-steps-help">
          <b>{i + 1}</b>
          <div>
            <div style={{ fontWeight: 600 }}>{title}</div>
            <div style={{ color: 'var(--t-muted)' }}>{body}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
