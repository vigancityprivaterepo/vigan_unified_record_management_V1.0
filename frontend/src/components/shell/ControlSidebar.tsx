import { createContext, useContext, useEffect, useState } from 'react';

// AdminLTE 3 "Customize AdminLTE" control sidebar: the layout options from the
// AdminLTE demo, kept in localStorage and applied as AdminLTE classes.
export type LayoutOptions = {
  navbarFixed: boolean;
  sidebarFixed: boolean;
  footerFixed: boolean;
  bodySmall: boolean;
  navbarSmall: boolean;
  brandSmall: boolean;
  sidebarSmall: boolean;
  footerSmall: boolean;
  navFlat: boolean;
  navLegacy: boolean;
  navCompact: boolean;
  navChildIndent: boolean;
  navbarNoBorder: boolean;
  navbar: string; // e.g. 'navbar-white navbar-light', 'navbar-primary navbar-dark'
  accent: string; // '' or 'accent-primary'...
  sidebar: string; // 'sidebar-dark-primary', 'sidebar-light-info'...
  brand: string; // '' or 'navbar-primary'...
};

export const DEFAULT_LAYOUT: LayoutOptions = {
  navbarFixed: true, sidebarFixed: true, footerFixed: false,
  bodySmall: false, navbarSmall: false, brandSmall: false, sidebarSmall: false, footerSmall: false,
  navFlat: false, navLegacy: false, navCompact: false, navChildIndent: false, navbarNoBorder: false,
  navbar: 'navbar-white navbar-light', accent: '', sidebar: 'sidebar-dark-primary', brand: '',
};

const KEY = 'vigan-layout';

export function useLayoutOptions(): [LayoutOptions, (patch: Partial<LayoutOptions>) => void, () => void] {
  const [opts, setOpts] = useState<LayoutOptions>(() => {
    try { return { ...DEFAULT_LAYOUT, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return DEFAULT_LAYOUT; }
  });
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(opts)); } catch { /* storage disabled */ } }, [opts]);
  return [opts, (patch) => setOpts((o) => ({ ...o, ...patch })), () => setOpts(DEFAULT_LAYOUT)];
}

export const LayoutContext = createContext<LayoutOptions>(DEFAULT_LAYOUT);
export const useLayout = () => useContext(LayoutContext);

// Classes for the sidebar parts, read by SidebarFrame.
export function sidebarClasses(o: LayoutOptions) {
  const sm = (v: boolean) => (v ? ' text-sm' : '');
  return {
    aside: `main-sidebar ${o.sidebar} elevation-4`,
    brand: `brand-link${o.brand ? ` ${o.brand}` : ''}${sm(o.brandSmall)}`,
    nav: ['nav nav-pills nav-sidebar flex-column', o.navFlat && 'nav-flat', o.navLegacy && 'nav-legacy', o.navCompact && 'nav-compact', o.navChildIndent && 'nav-child-indent', o.sidebarSmall && 'text-sm'].filter(Boolean).join(' '),
  };
}

const COLORS = ['primary', 'secondary', 'info', 'success', 'danger', 'indigo', 'purple', 'pink', 'navy', 'lightblue', 'teal', 'cyan', 'dark', 'gray-dark', 'gray', 'light', 'warning', 'white', 'orange'];
const DARK_TEXT = new Set(['light', 'warning', 'white', 'orange']);
const SIDEBAR_COLORS = ['primary', 'warning', 'info', 'danger', 'success', 'indigo', 'lightblue', 'navy', 'purple', 'fuchsia', 'pink', 'maroon', 'orange', 'lime', 'teal', 'olive'];

function Swatches({ label, value, options, onPick }: { label: string; value: string; options: Array<{ value: string; bg: string; name: string }>; onPick: (v: string) => void }) {
  return (
    <>
      <h6>{label}</h6>
      <div className="lte-swatches" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.value || 'none'} type="button" className={`lte-swatch ${o.bg}`} aria-pressed={value === o.value} title={o.name} aria-label={o.name} onClick={() => onPick(o.value)} />
        ))}
      </div>
    </>
  );
}

export function ControlSidebar({ opts, set, reset, theme, onTheme, collapsed, onCollapse }: {
  opts: LayoutOptions;
  set: (patch: Partial<LayoutOptions>) => void;
  reset: () => void;
  theme: string;
  onTheme: () => void;
  collapsed: boolean;
  onCollapse: () => void;
}) {
  const check = (id: string, label: string, checked: boolean, onChange: () => void) => (
    <div className="custom-control custom-checkbox">
      <input type="checkbox" className="custom-control-input" id={id} checked={checked} onChange={onChange} />
      <label className="custom-control-label font-weight-normal" htmlFor={id}>{label}</label>
    </div>
  );
  const flag = (k: keyof LayoutOptions, id: string, label: string) => check(id, label, opts[k] as boolean, () => set({ [k]: !opts[k] } as Partial<LayoutOptions>));

  return (
    <aside className="control-sidebar control-sidebar-dark" aria-label="Customize layout">
      <div className="control-sidebar-content">
        <h5>Customize layout</h5>
        <hr className="mb-2" />
        {check('cs-dark', 'Dark mode', theme === 'dark', onTheme)}
        <h6>Header options</h6>
        {flag('navbarFixed', 'cs-nfix', 'Fixed')}
        {flag('navbarNoBorder', 'cs-nborder', 'No border')}
        <h6>Sidebar options</h6>
        {check('cs-collapse', 'Collapsed', collapsed, onCollapse)}
        {flag('sidebarFixed', 'cs-sfix', 'Fixed')}
        {flag('navFlat', 'cs-flat', 'Nav flat style')}
        {flag('navLegacy', 'cs-legacy', 'Nav legacy style')}
        {flag('navCompact', 'cs-compact', 'Nav compact')}
        {flag('navChildIndent', 'cs-indent', 'Nav child indent')}
        <h6>Footer options</h6>
        {flag('footerFixed', 'cs-ffix', 'Fixed')}
        <h6>Small text options</h6>
        {flag('bodySmall', 'cs-sm-body', 'Body')}
        {flag('navbarSmall', 'cs-sm-nav', 'Navbar')}
        {flag('brandSmall', 'cs-sm-brand', 'Brand')}
        {flag('sidebarSmall', 'cs-sm-side', 'Sidebar nav')}
        {flag('footerSmall', 'cs-sm-foot', 'Footer')}

        <Swatches label="Navbar variants" value={opts.navbar} onPick={(v) => set({ navbar: v })}
          options={COLORS.map((c) => ({ value: `navbar-${c} ${DARK_TEXT.has(c) ? 'navbar-light' : 'navbar-dark'}`, bg: `bg-${c}`, name: `Navbar ${c}` }))} />
        <Swatches label="Accent color" value={opts.accent} onPick={(v) => set({ accent: v })}
          options={[{ value: '', bg: 'bg-light', name: 'No accent' }, ...SIDEBAR_COLORS.map((c) => ({ value: `accent-${c}`, bg: `bg-${c}`, name: `Accent ${c}` }))]} />
        <Swatches label="Dark sidebar variants" value={opts.sidebar} onPick={(v) => set({ sidebar: v })}
          options={SIDEBAR_COLORS.map((c) => ({ value: `sidebar-dark-${c}`, bg: `bg-${c}`, name: `Dark sidebar, ${c}` }))} />
        <Swatches label="Light sidebar variants" value={opts.sidebar} onPick={(v) => set({ sidebar: v })}
          options={SIDEBAR_COLORS.map((c) => ({ value: `sidebar-light-${c}`, bg: `bg-${c}`, name: `Light sidebar, ${c}` }))} />
        <Swatches label="Brand logo variants" value={opts.brand} onPick={(v) => set({ brand: v })}
          options={[{ value: '', bg: 'bg-gray-dark', name: 'Default brand' }, ...COLORS.map((c) => ({ value: `navbar-${c}`, bg: `bg-${c}`, name: `Brand ${c}` }))]} />

        <button type="button" className="btn btn-sm btn-outline-light btn-block mt-3" onClick={reset}>Reset to defaults</button>
      </div>
    </aside>
  );
}
