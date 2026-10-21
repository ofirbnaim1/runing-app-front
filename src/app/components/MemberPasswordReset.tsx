import { useRef, useState } from 'react';
import { toApiError } from '../api/client';
import { t, tk } from '../i18n/i18n.ts';
import { createAsyncActionGate } from '../utils/asyncActionGate';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { EmailLinkResultDialog, type EmailLinkResult } from './EmailLinkResultDialog';
import { memberResetResult } from '../utils/passwordLink';

// English source; render with t().
export const RESET_PASSWORD_CONSEQUENCES =
  tk('We will email them a link to choose a new password (valid for 72 hours). Their current password stops working right away and they are signed out on every device.');

export interface PasswordResetTarget {
  userId: string;
  name: string;
  email: string;
}

export function ConfirmPasswordResetDialog({
  name,
  open,
  resetting,
  error,
  onCancel,
  onConfirm,
}: {
  name: string;
  open: boolean;
  resetting: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => (!next && !resetting ? onCancel() : null)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('Reset password for {name}?', { name })}</DialogTitle>
          <DialogDescription className="text-g-muted">{t(RESET_PASSWORD_CONSEQUENCES)}</DialogDescription>
        </DialogHeader>
        {error ? <p role="alert" className="g-tile g-tone-bad m-0 p-3 text-xs">{error}</p> : null}
        <DialogFooter>
          <button type="button" className="g-btn" onClick={onCancel} disabled={resetting}>
            {t('Cancel')}
          </button>
          <button type="button" className="g-btn g-btn-danger" onClick={onConfirm} disabled={resetting}>
            {resetting ? t('Resetting...') : t('Reset password')}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Each confirmed reset emails a new link, so a second click while one is running is ignored.
export function useMemberPasswordReset(reset: (target: PasswordResetTarget) => Promise<{ email: string; emailSent: boolean }>) {
  const gate = useRef(createAsyncActionGate());
  const [target, setTarget] = useState<PasswordResetTarget | null>(null);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<EmailLinkResult | null>(null);

  const confirm = () =>
    gate.current.run(async () => {
      if (!target) return;
      try {
        setResetting(true);
        setError('');
        const response = await reset(target);
        setResult({ name: target.name, ...memberResetResult({ email: response.email || target.email, emailSent: response.emailSent }) });
        setTarget(null);
      } catch (err) {
        setError(toApiError(err).message);
      } finally {
        setResetting(false);
      }
    });

  const request = (next: PasswordResetTarget) => {
    setError('');
    setTarget(next);
  };

  const dialogs = (
    <>
      <ConfirmPasswordResetDialog
        name={target?.name || target?.email || ''}
        open={Boolean(target)}
        resetting={resetting}
        error={error}
        onCancel={() => setTarget(null)}
        onConfirm={() => void confirm()}
      />
      <EmailLinkResultDialog result={result} title={t('Password reset')} onClose={() => setResult(null)} />
    </>
  );

  return { request, dialogs };
}
