// "Marked as paid · {name} · {amount}" with Undo, after a one-tap mark (payments tab and the coach's Home).
// Undo voids the payments that tap created. Same look as the "Needs you" toast (portaled, floats above the dock).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { voidPayment } from '../../api/payments';
import { toApiError } from '../../api/client';
import { t } from '../../i18n/i18n.ts';

const TOAST_MS = 8000;

export type PaidToast = { text: string; paymentIds: string[] };

export function PaidUndoToast({ toast, onClose, onUndone }: {
  toast: PaidToast | null;
  onClose: () => void;
  /** After the payments were voided (reload the data). */
  onUndone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    setError('');
    if (!toast) return undefined;
    const timer = window.setTimeout(() => closeRef.current(), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  const undo = async () => {
    try {
      setBusy(true);
      for (const paymentId of toast.paymentIds) await voidPayment(paymentId, t('Cancelled by the coach'));
      onClose();
      onUndone();
    } catch (err) {
      setError(toApiError(err).message || t('Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="g-solid g-dock-floating flex w-[min(28rem,calc(100vw-32px))] flex-wrap items-center gap-2 rounded-g-lg py-1.5 ps-4 pe-1.5"
      role="status"
      aria-live="polite"
      data-testid="paid-toast"
    >
      <span className="g-small min-w-0 flex-1 text-g-text">{error || toast.text}</span>
      <button type="button" className="g-btn g-btn-sm h-11 shrink-0" disabled={busy} onClick={() => void undo()} data-testid="paid-undo">{t('Undo')}</button>
      <button type="button" className="g-icon-btn shrink-0" onClick={onClose} aria-label={t('Dismiss')}>
        <X aria-hidden="true" />
      </button>
    </div>,
    document.body,
  );
}
