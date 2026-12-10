import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';

export type RowMenuItem = { label: string; onSelect: () => void; danger?: boolean };

// "More" on a table row: the less common actions, each with its name. The
// menu is fixed to the screen so a scrolling table never clips it.
export function RowMenu({ items, label = 'More' }: { items: RowMenuItem[]; label?: string }) {
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!at) return;
    const close = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return;
      if (e.type === 'mousedown' && (menu.current?.contains(e.target as Node) || button.current?.contains(e.target as Node))) return;
      setAt(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    menu.current?.querySelector('button')?.focus();
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [at]);

  if (items.length === 0) return null;
  function toggle() {
    if (at) { setAt(null); return; }
    const r = button.current!.getBoundingClientRect();
    setAt({ top: r.bottom + 4, right: window.innerWidth - r.right });
  }

  return (
    <>
      <button ref={button} type="button" className="btn btn-default ws-row-btn" aria-haspopup="menu" aria-expanded={!!at} onClick={toggle}>
        {label}
        <Icon name="chevR" size={14} className="ws-row-chev" />
      </button>
      {at && (
        <div ref={menu} className="ws-rowmenu" role="menu" style={{ top: at.top, right: at.right }}>
          {items.map((i) => (
            <button key={i.label} type="button" role="menuitem" className={`ws-rowmenu-item${i.danger ? ' is-danger' : ''}`}
              onClick={() => { setAt(null); i.onSelect(); }}>
              {i.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
