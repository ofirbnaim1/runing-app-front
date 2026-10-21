import { AlertTriangle, MailCheck } from 'lucide-react';
import { t } from '../i18n/i18n.ts';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import type { LinkResult } from '../utils/passwordLink';

export interface EmailLinkResult extends LinkResult {
  name: string;
}

/** Outcome of an invite or reset email: a polite status when it went out, an alert when it did not. */
export function EmailLinkResultPanel({ tone, message }: LinkResult) {
  const warning = tone === 'warning';
  const Icon = warning ? AlertTriangle : MailCheck;
  return (
    <p
      role={warning ? 'alert' : 'status'}
      className={`g-tile m-0 flex items-start gap-3 p-3 text-sm ${warning ? 'g-tone-partial' : 'g-tone-good'}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 text-g-text">{message}</span>
    </p>
  );
}

// Result of an invite or a password reset: the member gets an emailed link, nothing to hand over.
export function EmailLinkResultDialog({
  result,
  title,
  onClose,
}: {
  result: EmailLinkResult | null;
  title: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={Boolean(result)} onOpenChange={(open) => (!open ? onClose() : null)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="text-g-muted">{result?.name}</DialogDescription>
        </DialogHeader>
        {result ? <EmailLinkResultPanel tone={result.tone} message={result.message} /> : null}
        <DialogFooter>
          <button type="button" className="g-btn g-btn-accent" onClick={onClose}>
            {t('Finish')}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
