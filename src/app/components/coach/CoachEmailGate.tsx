import { useEffect, useState } from 'react';
import { Mail, RotateCcw, Users } from 'lucide-react';
import { Card } from '../ui/card';
import { Input } from '../ui/input';
import { Button } from '../ui/button';

type CoachEmailGateProps = {
  currentCoachEmail: string;
  onSave: (email: string) => void | Promise<void>;
  onClear: () => void;
};

export function CoachEmailGate({ currentCoachEmail, onSave, onClear }: CoachEmailGateProps) {
  const [draftEmail, setDraftEmail] = useState(currentCoachEmail);
  const [editing, setEditing] = useState(!currentCoachEmail);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setDraftEmail(currentCoachEmail);
    setEditing(!currentCoachEmail);
    setError('');
  }, [currentCoachEmail]);

  const handleSubmit = async () => {
    const normalized = draftEmail.trim();
    if (!normalized) {
      setError('Coach email is required before loading coach APIs.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      await onSave(normalized);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save coach email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClear = () => {
    onClear();
    setDraftEmail('');
    setEditing(true);
    setError('');
  };

  if (currentCoachEmail && !editing) {
    return (
      <Card className="p-4 bg-zinc-900/60 border-zinc-800 mb-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <Users className="w-4 h-4 text-blue-400" />
              <p className="text-sm font-medium text-white">Coach session</p>
            </div>
            <p className="text-sm text-zinc-300 break-all">{currentCoachEmail}</p>
            <p className="text-xs text-zinc-500 mt-1">Temporary local Phase 1 identity for coach APIs.</p>
          </div>
          <div className="flex flex-col gap-2 shrink-0">
            <Button type="button" variant="outline" size="sm" className="border-zinc-700 bg-zinc-950/60 text-zinc-200" onClick={() => setEditing(true)}>
              Switch
            </Button>
            <Button type="button" variant="ghost" size="sm" className="text-zinc-400 hover:text-white" onClick={handleClear}>
              Clear
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-5 bg-zinc-900/60 border-zinc-800 mb-4">
      <div className="flex items-center gap-2 mb-3">
        <Mail className="w-4 h-4 text-blue-400" />
        <h2 className="text-sm font-semibold text-white">
          {currentCoachEmail ? 'Switch coach session' : 'Enter coach email'}
        </h2>
      </div>
      <p className="text-sm text-zinc-400 mb-4">
        Coach routes are local-first in Phase 1, so they use a temporary stored <span className="font-mono text-zinc-300">coachEmail</span> instead of Garmin auth.
      </p>
      <div className="space-y-3">
        <div className="relative">
          <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            type="email"
            value={draftEmail}
            onChange={(event) => setDraftEmail(event.target.value)}
            placeholder="coach@example.com"
            className="pl-9 border-zinc-700 bg-zinc-950/60 text-white"
          />
        </div>
        {error && (
          <p className="text-sm text-red-400">{error}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Saving...' : currentCoachEmail ? 'Switch coach' : 'Continue'}
          </Button>
          {currentCoachEmail && (
            <>
              <Button
                type="button"
                variant="outline"
                className="border-zinc-700 bg-zinc-950/60 text-zinc-200"
                onClick={() => {
                  setDraftEmail(currentCoachEmail);
                  setEditing(false);
                  setError('');
                }}
              >
                Cancel
              </Button>
              <Button type="button" variant="ghost" className="text-zinc-400 hover:text-white" onClick={handleClear}>
                <RotateCcw className="w-4 h-4 mr-1" />
                Clear current coach
              </Button>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
