# DESIGN.md: Vigan City Records (VUCRMS)

Design direction for the Vigan Unified Central Record Management System frontend.
Everything below was decided by the product owner during development; the source of each decision is noted. Items marked **[OWNER TO SET]** have not been decided yet and must not be filled in by an agent.

## Identity

- **Product:** the City Government of Vigan's central record system. Office staff register and correct citizen records; the administrator sees the whole city.
- **Audience:** city hall staff across offices, including older and non-technical users; one city administrator.
- **Personality:** plain, official, trustworthy. A working tool, not a showcase.
- **Mark:** the real City of Vigan seal. No invented logo.
- **Brand color: emerald green** (#047857; #34D399 on dark surfaces), replacing the Vigan brick of 2026-10-01. Used for primary buttons, the active navigation marker, chips that are on, badges, the admin sidebar (deep emerald #0B2E24) and the sign-in screen. The overview-style pages keep a warm red (#9A3B22) only for numbers that need action, so urgent items stay apart from the brand. Charts keep sea blue for data. *Source: owner, 2026-10-20.*

## Dials

- **Dial: ENERGY 1 / RHYTHM 1 / MOTION 1** *(source: owner, 2026-10-01, "calm public-service")*
- ENERGY 1: calm, plain, no attention-seeking visuals; one clear focal point per screen.
- RHYTHM 1: predictable, uniform layouts on purpose, so staff find things in the same place on every screen.
- MOTION 1: hover and focus states only; no scroll reveals, parallax or looping animation.

## Color

- **One chrome color**, not a color per office: buttons, active navigation, badges and focus rings use emerald in both modes; status pills and card surfaces stay neutral. *Source: owner asked to simplify the "AI slop colors" (2026-10-01), then chose emerald green over charcoal (2026-10-20).*
- **Color only where it carries meaning:** office icon tiles identify the office; charts use color to separate series. *Source: owner, "at visualization and icons we still need colors".*
- **Office hue stays on icon tiles, not bare dots.** With 30 to 40 offices the 16 hues repeat, so a colored dot alone cannot name an office; the icon plus its accessible name can. Where a label already names the office (filter chips, the office dropdown), no color mark is added. Lists show at most 4 office marks, then "+N". *Source: owner, 2026-10-01 (audit 001 #12).*
- **Charts:** colorblind-safe Okabe-Ito set, teal first, no purple; at most 4 colored series, the rest muted grey; donuts capped at 5 slices. *Source: owner approved the Anti-AI-UI chart guide fixes.*
- **Dark mode:** neutral charcoal surfaces (#121417 page, #1A1D21 cards, grey borders and text), with a working light/dark toggle. Emerald appears only as the accent (buttons, active marker, badges, focus ring); the admin sidebar is near-black (#0F1113). *Source: owner, 2026-10-20 (a green dark mode repeated the emerald brand); replaces the earlier emerald-tinted dark mode.*
- **Semantic colors:** red for errors and delete, green for success. Nothing else.
- **Contrast:** all text at least 4.5:1 (WCAG AA). Measured values live next to the tokens in `frontend/src/styles/workspace.css`.

## Typography

- **One typeface: Public Sans** for headings, body and tables. **IDs and codes only:** JetBrains Mono (`.mono`). *Source: owner, 2026-10-20 ("global fonts are not balanced"); replaces Libre Franklin + Source Sans 3.*
- Weights 400, 500, 600 only. Page titles 22px / 600.
- **Uppercase is used in two places only, on purpose:** sidebar group labels (they group navigation, not content) and table column headers (short, scannable column names). Both at 11 to 11.5px, 600 weight, 0.06 to 0.08em tracking. Everything else is sentence case. *Source: owner approved audit 001 #8.*
- **Sidebar and overview-style pages (City overview, Program gaps, Disaster lists, Business renewals):** 14px body, weights 400 to 500 for body and numbers (600 only for titles); page titles 20px, section titles 16px, key numbers 24px. Sidebar items 14px regular with 18px icons and 38px rows; group labels ("Offices", "Manage") in sentence case at 12px semibold, replacing the small uppercase labels; table headers on those pages also sentence case at 14px. *Source: owner, 2026-10-20 ("side navigation fonts are too minimalist").*
- Body text 14px. *Source: owner, 2026-10-20 ("too big"); was 15px.*
- **Type scale:** whole pixels, nothing under 12px except the two uppercase labels below. 12 tags, chart axes, footnotes; 13 help text, error messages, secondary text; 14 table cells and buttons; 15 body; 17 to 18 card titles; 22 page titles (tokens `--fs-*` in `workspace.css`). Every page title uses one style, in sentence case, and matches its sidebar entry. *Source: owner approved audit 002.*
- Fonts are self-hosted (offline server).

## Layout and components

- Fixed sidebar plus top bar; content scrolls.
- One sidebar entry, "Office workspaces", opens a searchable directory of offices, so the sidebar does not grow with 30 to 40 offices. *Source: owner request.*
- Detail views (citizen profile, household, chart) open as popup cards from a full-width list. *Source: owner request.*
- Radius tokens: `--r-sm` 6px (status pills, badges, counts, office marks), `--r-md` 10px (cards), `--r-lg` 12px (popups), `--r-pill` only for things you press to filter (chips, segmented controls, legend toggles). *Source: owner approved audit 001 #13.*
- **Icons:** one hand-drawn 24px set (`lib/officeTheme.ts` ICONS), 1.8 to 1.9px rounded strokes, kept on purpose: thin rounded strokes stay clear at 15 to 18px for older staff and match the light Source Sans body. Office icons name what each office does: sprout (Agriculture: crops), sprout2 (Livelihood and Cooperatives: growing a business), heart (CSWD: social care), cross (Health: medical), scroll (Civil Registry: certificates), coins (Treasurer: payments), paw (Veterinary: animals), store (BPLO: businesses), building (Assessor: property), clipboard (Planning and Development: plans and clearances), map (Tourism: places to visit), hammer (Engineering: building permits), leaf (CENRO: environment), alert (CDRRMO: disasters), briefcase (PESO: jobs), grad (Scholarship: students); building is also the fallback. No text glyphs (check marks, arrows, x) as icons; the set's SVGs are used instead. *Source: owner, 2026-10-01 (audit 001 #9, #10).*
- **City overview's job:** show what changed and what to do first. Order: four key numbers with boxed trend badges (arrow + change, compared with last month); a "To do" list ranked by people affected next to the monthly entries trend (dotted forecast); the registry-to-programs funnel next to citizens by group (horizontal bars); barangay coverage by office as a matrix, lowest coverage first. One period selector for the page, no per-widget dropdowns. Each section sits in a flat panel (1px border, no shadow); key number tiles carry a small chart (sparkline, meter, or one square per barangay) instead of an icon circle. Public Sans only, 16px minimum, tabular numbers. Sea blue for data; warm red only for items needing action. No donut. Styles in `frontend/src/styles/overview.css`. *Source: owner, 2026-10-20 (replaces audit 001 #11).*
- **Sign-in screen:** two parts. Left, the city on the admin rail's deep emerald (#0B2E24) with a faint pattern of brick courses (7% opacity), the seal, the product name in emerald, and three plain facts (no compliance claims). Right, the form: Show/Hide password, a Caps Lock notice, and who to ask for a reset. On phones the left part shrinks to a seal-and-name bar. *Source: owner, 2026-10-20.*
- **Office Home (every office, one template):** greeting and date on one line; one filled main button (the program set as the office’s “Main action on Home” by the administrator, or a program chooser) next to search; Follow up (a count and one sentence per issue, labeled View list); Recently added (name, record type, barangay, date); charts only when the office pinned some. Programs and their counts live in the sidebar only, not repeated on Home. One filled accent per screen; New registration is not repeated in the sidebar. *Source: owner, 2026-10-20.*
- Sample data is always labelled "Sample" / "Sample data".
- **Visual style:** clean, grid-based, high contrast, crisp shadows, subtle hover; emerald is the only accent. Panels: 10px radius, hairline border (#DCE0E6), a shadow that reads as an edge (1px offset, no glow). Page header: title 22px, one line of context, a hairline under it. Tables: a muted header band, 14px rows with tabular numbers, row hover tints the row and marks it with a 2px emerald edge. Clickable panels and rows change within 150ms (border, background or edge), never by moving. Empty states are a quiet dashed note, not blank space. Accessibility floor: text 4.5:1, keyboard focus visible, popups hold focus, rejected answers shown under their field, reduce-motion respected, buttons 36px (44px on touch screens). The light grey (`--t-light`) is for borders and icons only, never text. Styles at the end of `frontend/src/styles/workspace.css`. *Source: owner, 2026-10-21 (ui-ux-pro-max review; its blue palette and 16px body were declined).*

## Open decisions

- None from audit 001.
