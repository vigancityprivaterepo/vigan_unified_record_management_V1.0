import { useEffect } from 'react';
import { Icon } from '@/components/Icon';

// AdminLTE-style toast in the top-right corner. Success and info toasts close
// themselves after a few seconds; error toasts stay until closed, so a
// failure is never missed.
export function Toast({ kind, text, onClose, autoHideMs = 4000 }: {
  kind: 'success' | 'danger' | 'info' | 'warning';
  text: string;
  onClose: () => void;
  autoHideMs?: number;
}) {
  const sticky = kind === 'danger';
  useEffect(() => {
    if (sticky) return;
    const t = window.setTimeout(onClose, autoHideMs);
    return () => window.clearTimeout(t);
    // A new message (new text) restarts the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onClose is usually an inline arrow
  }, [text, kind, autoHideMs, sticky]);

  const icon = kind === 'success' ? 'check' : kind === 'danger' ? 'alert' : 'help';
  return (
    <div className="lte-toasts">
      <div className={`toast show bg-${kind}`} role={sticky ? 'alert' : 'status'} aria-live={sticky ? 'assertive' : 'polite'}>
        <div className="toast-body d-flex align-items-center">
          <Icon name={icon} size={16} className="mr-2 flex-none" />
          <span className="mr-auto">{text}</span>
          <button type="button" className="close ml-3" onClick={onClose} aria-label="Close">
            <span aria-hidden="true">&times;</span>
          </button>
        </div>
        {!sticky && <div className="lte-toast-timer" style={{ animationDuration: `${autoHideMs}ms` }} />}
      </div>
    </div>
  );
}
