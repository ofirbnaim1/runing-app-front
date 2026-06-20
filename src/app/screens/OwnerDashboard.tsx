import { useState } from 'react';
import { Building2, Loader2, Shield, Sparkles } from 'lucide-react';
import { BottomNav } from '../components/BottomNav';
import { SettingsDialog } from '../components/SettingsDialog';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { createOwnerClub } from '../api/runcompare';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';

export function OwnerDashboard() {
  const { authContext } = useSession();
  const [clubName, setClubName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleCreateClub = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const normalizedClubName = clubName.trim();
    if (!normalizedClubName) {
      setError('Club name is required.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      setSuccess('');
      const created = await createOwnerClub({ clubName: normalizedClubName });
      setSuccess(created.message?.trim() || `Club created: ${created.clubName} (${created.clubId})`);
      setClubName('');
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      <div className="px-4 pb-4 pt-8 pt-safe">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-200">
              <Shield className="h-3.5 w-3.5" />
              Global Owner
            </div>
            <h1 className="mt-3 text-2xl font-bold text-zinc-100">Owner Dashboard</h1>
            <p className="mt-2 text-sm text-zinc-400">
              System-level area for club creation. Athlete and coach training screens stay hidden from this account.
            </p>
            <p className="mt-1 text-xs text-zinc-500">{authContext?.user?.email || 'Owner account'}</p>
          </div>
          <div className="shrink-0">
            <SettingsDialog />
          </div>
        </div>
      </div>

      <div className="space-y-4 px-4">
        <Card className="border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-500/10 text-blue-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-zinc-100">Owner-only workflow</h2>
              <p className="mt-2 text-sm leading-6 text-zinc-400">
                This frontend assumes backend support for `POST /api/owner/clubs` and `isGlobalOwner` from `/api/auth/me`.
              </p>
            </div>
          </div>
        </Card>

        <Card className="border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-blue-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Create Club</h2>
          </div>
          <p className="mt-2 text-sm text-zinc-400">Create a new club without switching the owner into club-scoped coach flows.</p>

          <form className="mt-4 space-y-3" onSubmit={handleCreateClub}>
            <div className="space-y-2">
              <label className="text-sm font-medium text-zinc-300" htmlFor="owner-club-name">
                Club name
              </label>
              <Input
                id="owner-club-name"
                type="text"
                value={clubName}
                onChange={(event) => setClubName(event.target.value)}
                placeholder="Enter club name"
                className="h-12 border-zinc-800 bg-zinc-950 text-base text-white placeholder:text-zinc-500"
                disabled={submitting}
              />
            </div>

            {error ? <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</Card> : null}
            {success ? <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</Card> : null}

            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating club...
                </>
              ) : (
                'Create club'
              )}
            </Button>
          </form>
        </Card>
      </div>

      <BottomNav />
    </div>
  );
}
