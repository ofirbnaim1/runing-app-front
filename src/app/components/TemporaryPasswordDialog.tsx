import { useState } from 'react';
import { Copy } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { copyText } from '../utils/memberPasswordReset';
import { t, tk } from '../i18n/i18n.ts';

// English source; render with t().
export const TEMPORARY_PASSWORD_NOTICE =
  tk('This password is shown only once and expires in 24 hours. They sign in with their email and this password, then choose a new one.');

export interface TemporaryPasswordResult {
  name: string;
  email: string;
  temporaryPassword: string;
}

export function TemporaryPasswordPanel({
  temporaryPassword,
  copyStatus,
  onCopy,
}: {
  temporaryPassword: string;
  copyStatus: string;
  onCopy: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="g-tile flex items-center justify-between gap-3 px-3 py-2">
        <span dir="ltr" className="select-all break-all font-mono text-lg tracking-widest text-g-text">{temporaryPassword}</span>
        <button
          type="button"
          onClick={onCopy}
          aria-label={t('Copy temporary password')}
          title={t('Copy temporary password')}
          className="g-icon-btn"
        >
          <Copy aria-hidden="true" />
        </button>
      </div>
      <p className="g-tone-partial m-0 text-xs">{t(TEMPORARY_PASSWORD_NOTICE)}</p>
      <p className="min-h-4 text-xs text-g-muted" aria-live="polite">
        {copyStatus}
      </p>
    </div>
  );
}

// Holds the password only while open; closing it drops the only copy in the app.
export function TemporaryPasswordDialog({
  result,
  title,
  onClose,
}: {
  result: TemporaryPasswordResult | null;
  title: string;
  onClose: () => void;
}) {
  const [copyStatus, setCopyStatus] = useState('');

  const close = () => {
    setCopyStatus('');
    onClose();
  };

  const handleCopy = async () => {
    if (!result) return;
    setCopyStatus(await copyText(result.temporaryPassword, (value) => navigator.clipboard.writeText(value)));
  };

  return (
    <Dialog open={Boolean(result)} onOpenChange={(open) => (!open ? close() : null)}>
      <DialogContent className="g-solid border-g-hair text-g-text sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t(title)}</DialogTitle>
          <DialogDescription className="text-g-muted">
            {t('Give this temporary password to {name}.', { name: result?.name || result?.email || '' })}
          </DialogDescription>
        </DialogHeader>
        {result ? (
          <TemporaryPasswordPanel temporaryPassword={result.temporaryPassword} copyStatus={copyStatus} onCopy={() => void handleCopy()} />
        ) : null}
        <DialogFooter>
          <button type="button" className="g-btn g-btn-accent" onClick={close}>
            {t('Finish')}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
