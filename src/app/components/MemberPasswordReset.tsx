import { useRef, useState } from 'react';
import { toApiError } from '../api/client';
import { createAsyncActionGate } from '../utils/asyncActionGate';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { TemporaryPasswordDialog, type TemporaryPasswordResult } from './TemporaryPasswordDialog';

export const RESET_PASSWORD_CONSEQUENCES =
  'Their current password stops working and they are signed out on every device. You will get a temporary password to give them.';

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
      <DialogContent className="border-zinc-800 bg-zinc-950 text-white sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reset password for {name}?</DialogTitle>
          <DialogDescription className="text-zinc-400">{RESET_PASSWORD_CONSEQUENCES}</DialogDescription>
        </DialogHeader>
        {error ? <p className="rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-300">{error}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" className="border-zinc-700" onClick={onCancel} disabled={resetting}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" onClick={onConfirm} disabled={resetting}>
            {resetting ? 'Resetting...' : 'Reset password'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Each confirmed reset issues a new password, so a second click while one is running is ignored.
export function useMemberPasswordReset(reset: (target: PasswordResetTarget) => Promise<{ temporaryPassword: string }>) {
  const gate = useRef(createAsyncActionGate());
  const [target, setTarget] = useState<PasswordResetTarget | null>(null);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<TemporaryPasswordResult | null>(null);

  const confirm = () =>
    gate.current.run(async () => {
      if (!target) return;
      try {
        setResetting(true);
        setError('');
        const response = await reset(target);
        setResult({ name: target.name, email: target.email, temporaryPassword: response.temporaryPassword });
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
      <TemporaryPasswordDialog result={result} title="Password reset" onClose={() => setResult(null)} />
    </>
  );

  return { request, dialogs };
}
