import {
  faArrowDown,
  faArrowLeft,
  faArrowRight,
  faArrowTrendDown,
  faArrowTrendUp,
  faArrowUp,
  faArrowsRotate,
  faBaby,
  faBars,
  faBell,
  faBriefcase,
  faBuilding,
  faBullseye,
  faChartColumn,
  faChartLine,
  faChartPie,
  faCheck,
  faChevronRight,
  faCircleQuestion,
  faClipboardList,
  faCoins,
  faComment,
  faCompress,
  faDove,
  faDownload,
  faExpand,
  faFileLines,
  faFolder,
  faFolderOpen,
  faGraduationCap,
  faHammer,
  faHandHoldingHeart,
  faHospital,
  faHouse,
  faLeaf,
  faLink,
  faList,
  faListCheck,
  faLocationDot,
  faLock,
  faMagnifyingGlass,
  faMap,
  faMinus,
  faMoon,
  faPaw,
  faPen,
  faPeopleRoof,
  faPersonCane,
  faPlus,
  faRightFromBracket,
  faSchool,
  faScroll,
  faSeedling,
  faShieldHalved,
  faSliders,
  faStore,
  faSun,
  faTableCells,
  faTableColumns,
  faTicket,
  faTrashCan,
  faTriangleExclamation,
  faUpRightAndDownLeftFromCenter,
  faUpload,
  faUserTie,
  faUsers,
  faWheatAwn,
  faWheelchair,
  faXmark,
  type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import type { Office, OfficeModule } from '@/lib/api';

// Every office's visual identity is one hue (0-359) + one icon key, stored on
// the Office row (accent_hue / icon). workspace.css turns the hue into the
// full --primary* token set via oklch(), so every existing component that
// already uses --primary recolors per office with no per-component work.

// Icons are Font Awesome Free (solid), https://fontawesome.com -- icons
// CC BY 4.0, code MIT. Bundled from npm, so the offline server needs no CDN.
// Keys are this app's own names: offices store one of them in office.icon,
// so a key must never be renamed or dropped.
export const ICONS: Record<string, IconDefinition> = {
  home: faHouse,
  plus: faPlus,
  list: faList,
  chart: faChartColumn,
  insights: faChartPie,
  viz: faChartLine,
  users: faUsers,
  queue: faListCheck,
  building: faBuilding,
  staff: faUserTie,
  sliders: faSliders,
  download: faDownload,
  upload: faUpload,
  folder: faFolder,
  files: faFolderOpen,
  shield: faShieldHalved,
  lock: faLock,
  check: faCheck,
  x: faXmark,
  chevR: faChevronRight,
  pencil: faPen,
  trash: faTrashCan,
  panel: faTableColumns,
  menu: faBars,
  minus: faMinus,
  maximize: faExpand,
  minimize: faCompress,
  arrowUp: faArrowUp,
  arrowDown: faArrowDown,
  refresh: faArrowsRotate,
  expand: faUpRightAndDownLeftFromCenter,
  logout: faRightFromBracket,
  grid: faTableCells,
  alert: faTriangleExclamation,
  briefcase: faBriefcase,
  map: faMap,
  pin: faLocationDot,
  hammer: faHammer,
  coins: faCoins,
  paw: faPaw,
  leaf: faLeaf,
  grad: faGraduationCap,
  sprout2: faSeedling,
  store: faStore,
  arrowL: faArrowLeft,
  arrowR: faArrowRight,
  target: faBullseye,
  trendUp: faArrowTrendUp,
  trendDown: faArrowTrendDown,
  search: faMagnifyingGlass,
  link: faLink,
  bell: faBell,
  help: faCircleQuestion,
  moon: faMoon,
  sun: faSun,
  sprout: faSeedling,
  heart: faHandHoldingHeart,
  scroll: faScroll,
  clipboard: faClipboardList,
  cross: faHospital,
  school: faSchool,
  senior: faPersonCane,
  pwd: faWheelchair,
  family: faPeopleRoof,
  wheat: faWheatAwn,
  birth: faBaby,
  death: faDove,
  ticket: faTicket,
  message: faComment,
  records: faFileLines,
};

export const OFFICE_ICON_CHOICES = ['cross', 'building', 'school', 'shield', 'home', 'sprout', 'heart', 'scroll', 'clipboard', 'store', 'alert', 'briefcase', 'map', 'hammer', 'coins', 'paw', 'leaf', 'grad', 'sprout2'];

// Spread ~45-90 degrees apart so adjacent offices never look alike.
export const HUE_CHOICES: Array<{ hue: number; label: string }> = [
  { hue: 145, label: 'Green' }, { hue: 350, label: 'Magenta' }, { hue: 255, label: 'Blue' }, { hue: 65, label: 'Amber' },
  { hue: 20, label: 'Red' }, { hue: 195, label: 'Teal' }, { hue: 300, label: 'Violet' }, { hue: 110, label: 'Olive' },
];

export const ADMIN_HUE = 160; // emerald -- the admin console's own accent (was 35, Vigan brick)

// Used only until the accent_hue/icon migration has run, so the UI still
// looks right against an older backend.
const FALLBACK: Record<string, { hue: number; icon: string }> = {
  agriculture: { hue: 145, icon: 'sprout' },
  cswd: { hue: 350, icon: 'heart' },
  civil_registry: { hue: 255, icon: 'scroll' },
  citizens_charter: { hue: 65, icon: 'clipboard' },
};

const MODULE_ICON_BY_SLUG: Record<string, string> = {
  senior: 'senior', pwd: 'pwd', solo_parent: 'family', farmer: 'wheat', birth: 'birth', death: 'death',
  request: 'ticket', service_request: 'ticket', feedback: 'message', client_feedback: 'message',
  senior_citizen: 'senior', farmers: 'wheat',
  lots: 'building', buildings: 'building', egaps_property_owners: 'users',
  zoning_clearance: 'clipboard', development_projects: 'chart',
  business_permits: 'store', occupational_permits: 'staff',
  aics: 'cross',
  consultations: 'cross', immunization: 'check', prenatal: 'family', incidents: 'alert', evacuees: 'home',
  jobseekers: 'briefcase', placements: 'briefcase', spes: 'grad', visitor_arrivals: 'map', tour_guides: 'users',
  building_permits: 'hammer', occupancy_permits: 'building', rpt_payments: 'coins', business_tax_payments: 'coins',
  animal_registration: 'paw', animal_bites: 'alert', environmental_violations: 'leaf', tree_planting: 'sprout2',
  scholars: 'grad', livelihood_beneficiaries: 'sprout2',
  day_care: 'family', nutrition: 'heart', disease_cases: 'alert', fisherfolk: 'users', farm_assistance: 'sprout',
  marriage: 'heart', relief_distribution: 'shield', waste_collection: 'leaf',
  traffic_violations: 'ticket', tricycle_franchise: 'clipboard', market_stalls: 'store', market_collections: 'coins',
  citizen_requests: 'message', youth_profile: 'users',
};

export function officeAppearance(office: Pick<Office, 'slug'> & { accentHue?: number | null; icon?: string | null } | null | undefined) {
  if (!office) return { hue: ADMIN_HUE, icon: 'building' };
  const fb = FALLBACK[office.slug];
  return { hue: office.accentHue ?? fb?.hue ?? 255, icon: office.icon && ICONS[office.icon] ? office.icon : fb?.icon ?? 'building' };
}

export function moduleIcon(m: Pick<OfficeModule, 'slug'>): string {
  return MODULE_ICON_BY_SLUG[m.slug] ?? 'records';
}

// Same formulas as workspace.css, for places that need several offices'
// colors on one screen (admin charts, office chips) where a single --hue on
// the shell can't express it.
// Monochrome UI chrome: buttons, pills, card surfaces and borders are
// emerald accent; grey surfaces in dark mode. Color is kept only where it
// carries meaning -- office icon tiles/dots ('acc') and charts ('chart').
// Set to false to bring back each office's tinted surfaces too.
export const MONOCHROME = true;

const MONO = {
  light: { acc: '#2F3744', soft: '#F2F3F5', line: '#D9DCE1', deep: '#1B2230', chart: '#3A4353' },
  dark: { acc: '#2F6E5E', soft: '#202328', line: '#2E3238', deep: '#ECEEF1', chart: '#C9CED6' },
};

// Distinct series in charts without hue: alternating dark/light greys so
// neighbouring bars and donut slices stay tell-apart-able.
const RAMP = {
  light: ['#1B2230', '#8A93A3', '#4B5563', '#B8BEC8', '#2F3744', '#6B7280', '#D5D9DF', '#3E4757'],
  dark: ['#ECEEF1', '#7E8592', '#C9CED6', '#5B616B', '#A6ADB8', '#3E434B', '#DDE1E6', '#8F96A1'],
};
export function chartColor(i: number, dark = document.documentElement.getAttribute('data-theme') === 'dark'): string {
  const r = dark ? RAMP.dark : RAMP.light;
  return r[((i % r.length) + r.length) % r.length]!;
}

export function officeColor(hue: number, kind: 'acc' | 'soft' | 'line' | 'deep' | 'chart', dark = document.documentElement.getAttribute('data-theme') === 'dark') {
  if (MONOCHROME && kind !== 'acc' && kind !== 'chart') return (dark ? MONO.dark : MONO.light)[kind];
  if (dark) {
    return { acc: `oklch(0.62 0.14 ${hue})`, soft: `oklch(0.25 0.04 ${hue})`, line: `oklch(0.37 0.06 ${hue})`, deep: `oklch(0.86 0.08 ${hue})`, chart: `oklch(0.66 0.14 ${hue})` }[kind];
  }
  return { acc: `oklch(0.50 0.14 ${hue})`, soft: `oklch(0.968 0.03 ${hue})`, line: `oklch(0.88 0.06 ${hue})`, deep: `oklch(0.36 0.11 ${hue})`, chart: `oklch(0.62 0.14 ${hue})` }[kind];
}

export function initials(name: string): string {
  const w = name.trim().split(/\s+/);
  return ((w[0]?.[0] ?? '') + (w.length > 1 ? w[w.length - 1]?.[0] ?? '' : w[0]?.[1] ?? '')).toUpperCase();
}
