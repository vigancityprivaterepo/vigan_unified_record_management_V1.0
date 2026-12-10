import { useEffect, useId, useRef, useState } from 'react';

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
  // Bootstrap stacks one modal at z-index 1050 over its backdrop at 1040;
  // each nested one goes 20 higher so it covers the one under it.
  const [depth] = useState(() => openStack.length);
  useEffect(() => {
    const me = token.current;
    openStack.push(me);
    document.body.classList.add('modal-open');
    const opener = document.activeElement as HTMLElement | null;
    const el = panel.current;
    if (el && !el.contains(document.activeElement)) {
      (el.querySelector<HTMLElement>(`.modal-body :is(${FOCUSABLE})`) ?? el).focus();
    }
    return () => {
      const i = openStack.lastIndexOf(me);
      if (i >= 0) openStack.splice(i, 1);
      if (openStack.length === 0) document.body.classList.remove('modal-open');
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

  const size = full ? ' modal-full' : wide ? ' modal-xl' : ' modal-lg';
  return (
    <>
      <div className="modal-backdrop fade show" style={{ zIndex: 1040 + depth * 20 }} />
      <div className="modal fade show d-block" style={{ zIndex: 1050 + depth * 20 }} onClick={onClose}>
        <div className={`modal-dialog modal-dialog-scrollable${size}`} onClick={(e) => e.stopPropagation()}>
          <div ref={panel} className="modal-content" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
            <div className="modal-header">
              <div>
                {eyebrow && <span className="eyebrow">{eyebrow}</span>}
                <h4 className="modal-title" id={titleId}>{title}</h4>
              </div>
              <button type="button" className="close" aria-label="Close" onClick={onClose}>
                <span aria-hidden="true">&times;</span>
              </button>
            </div>
            <div className="modal-body">{children}</div>
          </div>
        </div>
      </div>
    </>
  );
}
