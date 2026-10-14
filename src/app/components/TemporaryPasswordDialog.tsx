import { useState } from 'react';
import { Copy } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { copyText } from '../utils/memberPasswordReset';

export const TEMPORARY_PASSWORD_NOTICE =
  'This password is shown only once and expires in 24 hours. They sign in with their email and this password, then choose a new one.';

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
      <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
        <span className="select-all break-all font-mono text-lg tracking-widest text-emerald-100">{temporaryPassword}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onCopy}
          aria-label="Copy temporary password"
          title="Copy temporary password"
          className="shrink-0 text-emerald-200 hover:text-emerald-100"
        >
          <Copy className="h-4 w-4" />
        </Button>
      </div>
      <p className="text-xs text-amber-200">{TEMPORARY_PASSWORD_NOTICE}</p>
      <p className="min-h-4 text-xs text-zinc-400" aria-live="polite">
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
      <DialogContent className="border-zinc-800 bg-zinc-950 text-white sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="text-zinc-400">
            Give this temporary password to {result?.name || result?.email}.
          </DialogDescription>
        </DialogHeader>
        {result ? (
          <TemporaryPasswordPanel temporaryPassword={result.temporaryPassword} copyStatus={copyStatus} onCopy={() => void handleCopy()} />
        ) : null}
        <DialogFooter>
          <Button type="button" onClick={close}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
