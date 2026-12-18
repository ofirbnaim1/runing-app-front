import { useEffect } from 'react';
import { FixedLayer } from '../shell/FixedLayer';
import { t } from '../../i18n/i18n.ts';
import { Undo2, X } from 'lucide-react';

export type BoardToastState = {
  id: number;
  message: string;
  tone: 'success' | 'error';
  /** Shown as an "Undo" button when given. */
  onUndo?: () => void;
  /** Shown as a button with its own words (the athlete's "try sending again"). */
  action?: { label: string; onClick: () => void };
  busy?: boolean;
};

const AUTO_HIDE_MS = 8000;

/** B15: the board's toast after a drop, with "Undo"; it hides itself after a few seconds. */
export function BoardToast({ toast, onDismiss }: { toast: BoardToastState | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!toast || toast.busy) return undefined;
    const timer = setTimeout(onDismiss, AUTO_HIDE_MS);
    return () => clearTimeout(timer);
  }, [onDismiss, toast]);

  if (!toast) return null;
  return (
    <FixedLayer>
    <div
      className={`fixed inset-x-4 bottom-24 z-[70] mx-auto flex max-w-md min-w-0 items-center gap-2 rounded-g-md border border-g-hair bg-g-bg/95 px-4 py-2 shadow-lg backdrop-blur lg:bottom-6`}
      role={toast.tone === 'error' ? 'alert' : 'status'}
      data-testid="board-toast"
    >
      <span className={`min-w-0 flex-1 break-words text-sm ${toast.tone === 'error' ? 'text-missed' : 'text-g-text'}`}>{toast.message}</span>
      {toast.onUndo ? (
        <button type="button" className="g-btn shrink-0" onClick={toast.onUndo} disabled={toast.busy}>
          <Undo2 aria-hidden="true" />
          {toast.busy ? t('Undoing...') : t('Undo')}
        </button>
      ) : null}
      {toast.action ? (
        <button type="button" className="g-btn shrink-0" onClick={toast.action.onClick} data-testid="board-toast-action">{toast.action.label}</button>
      ) : null}
      <button type="button" className="g-icon-btn shrink-0" aria-label={t('Dismiss')} onClick={onDismiss}>
        <X aria-hidden="true" />
      </button>
    </div>
    </FixedLayer>
  );
}
