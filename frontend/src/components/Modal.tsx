import { useEffect, useId, useRef } from 'react';

const openStack: object[] = [];
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Generic popup shell -- backdrop click, Escape, and the corner X all close
// it via the same onClose callback. Nests fine (a modal opened from inside
// another modal just stacks on top, each with its own backdrop).
// Keyboard: opening moves focus into the popup (a field that grabbed focus
// itself keeps it), Tab stays inside the topmost popup, and closing gives
// focus back to whatever opened it.
export function Modal({
  title,
  eyebrow,
  onClose,
  children,
  wide = false,
  full = false,
}: {
  title: string;
  eyebrow?: string;
  onClose: () => void;
  children: React.ReactNode;
  // Detail views (a household) get more room than a form.
  wide?: boolean;
  // Nearly the whole screen, for reading a chart and the records behind it.
  full?: boolean;
}) {
  // Escape closes only the topmost popup: each open Modal pushes a token on
  // a shared stack and reacts only while its token is on top.
  const token = useRef({});
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const me = token.current;
    openStack.push(me);
    const opener = document.activeElement as HTMLElement | null;
    const el = panel.current;
    if (el && !el.contains(document.activeElement)) {
      (el.querySelector<HTMLElement>(`.modal-body :is(${FOCUSABLE})`) ?? el).focus();
    }
    return () => {
      const i = openStack.lastIndexOf(me);
      if (i >= 0) openStack.splice(i, 1);
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (openStack[openStack.length - 1] !== token.current) return;
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const at = document.activeElement;
      if (e.shiftKey && (at === first || !panel.current.contains(at))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (at === last || !panel.current.contains(at))) { e.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className={`modal-backdrop${full ? ' is-full' : ''}`} onClick={onClose}>
      <div ref={panel} className={`modal-panel${full ? ' is-full' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        style={wide && !full ? { maxWidth: 980 } : undefined} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="card-title-wrap">
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            <h3 className="card-title" id={titleId}>{title}</h3>
          </div>
          <button type="button" className="modal-close" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
