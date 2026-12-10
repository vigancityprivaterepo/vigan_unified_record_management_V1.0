import { ICONS } from '@/lib/officeTheme';

// Font Awesome Free (solid) icon by this app's icon name; unknown names fall
// back to the records icon. Drawn as inline SVG at `size` px (Font Awesome
// glyphs vary in width, so the box is square and the glyph centred).
// strokeWidth is accepted for older callers and ignored: these are filled shapes.
export function Icon({ name, size = 18, className }: { name: string; size?: number; strokeWidth?: number; className?: string }) {
  const def = ICONS[name] ?? ICONS.records!;
  const [w, h, , , path] = def.icon;
  const box = Math.max(w, h);
  const d = Array.isArray(path) ? path : [path];
  return (
    <svg className={className} width={size} height={size} viewBox={`${(w - box) / 2} ${(h - box) / 2} ${box} ${box}`} fill="currentColor" aria-hidden="true" focusable="false">
      {d.map((p, i) => <path key={i} d={p} />)}
    </svg>
  );
}
