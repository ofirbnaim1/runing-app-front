import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, KeyRound, Loader2, Shield, Sparkles, UserPlus, Users } from 'lucide-react';
import type { OwnerClubDetailDto, OwnerClubListItemDto } from '../api/contracts';
import { addOwnerClubCoach, createOwnerClub, fetchOwnerClubDetails, fetchOwnerClubs, resetOwnerClubCoachPassword } from '../api/runcompare';
import { toApiError } from '../api/client';
import { LoadingState } from '../components/LoadingState';
import { useMemberPasswordReset } from '../components/MemberPasswordReset';
import { SettingsDialog } from '../components/SettingsDialog';
import { TemporaryPasswordDialog, type TemporaryPasswordResult } from '../components/TemporaryPasswordDialog';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { useSession } from '../session-provider';
import { formatAppDateTime } from '../utils/formatters';

function formatCreatedAt(value: string) {
  return formatAppDateTime(value);
}

export function OwnerDashboard() {
  const { authContext } = useSession();
  const [clubs, setClubs] = useState<OwnerClubListItemDto[]>([]);
  const [clubsLoading, setClubsLoading] = useState(true);
  const [selectedClubId, setSelectedClubId] = useState('');
  const [selectedClub, setSelectedClub] = useState<OwnerClubDetailDto | null>(null);
  const [selectedClubLoading, setSelectedClubLoading] = useState(false);

  const [clubName, setClubName] = useState('');
  const [submittingClub, setSubmittingClub] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createSuccess, setCreateSuccess] = useState('');

  const [coachEmail, setCoachEmail] = useState('');
  const [coachFirstName, setCoachFirstName] = useState('');
  const [coachLastName, setCoachLastName] = useState('');
  const [submittingCoach, setSubmittingCoach] = useState(false);
  const [coachError, setCoachError] = useState('');
  const [coachSuccess, setCoachSuccess] = useState('');
  const [addedCoach, setAddedCoach] = useState<TemporaryPasswordResult | null>(null);
  const passwordReset = useMemberPasswordReset((target) => resetOwnerClubCoachPassword(selectedClubId, target.userId));

  const loadClubs = useCallback(async () => {
    try {
      setClubsLoading(true);
      const next = await fetchOwnerClubs();
      setClubs(next);
      setSelectedClubId((current) => {
        if (current && next.some((club) => club.clubId === current)) {
          return current;
        }
        return next[0]?.clubId ?? '';
      });
    } catch (err) {
      setCreateError(toApiError(err).message);
    } finally {
      setClubsLoading(false);
    }
  }, []);

  const loadClubDetails = useCallback(async (clubId: string) => {
    if (!clubId) {
      setSelectedClub(null);
      return;
    }

    try {
      setSelectedClubLoading(true);
      setCoachError('');
      setCoachSuccess('');
      const next = await fetchOwnerClubDetails(clubId);
      setSelectedClub(next);
    } catch (err) {
      setCoachError(toApiError(err).message);
      setSelectedClub(null);
    } finally {
      setSelectedClubLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClubs();
  }, [loadClubs]);

  useEffect(() => {
    if (selectedClubId) {
      loadClubDetails(selectedClubId);
    }
  }, [loadClubDetails, selectedClubId]);

  const selectedClubSummary = useMemo(
    () => clubs.find((club) => club.clubId === selectedClubId) ?? null,
    [clubs, selectedClubId],
  );

  const handleCreateClub = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const normalizedClubName = clubName.trim();
    if (!normalizedClubName) {
      setCreateError('Club name is required.');
      return;
    }

    try {
      setSubmittingClub(true);
      setCreateError('');
      setCreateSuccess('');
      const created = await createOwnerClub({ clubName: normalizedClubName });
      setCreateSuccess(`Club created: ${created.clubName}`);
      setClubName('');
      await loadClubs();
      setSelectedClubId(created.clubId);
    } catch (err) {
      setCreateError(toApiError(err).message);
    } finally {
      setSubmittingClub(false);
    }
  };

  const handleAddCoach = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!selectedClubId) {
      setCoachError('Select a club first.');
      return;
    }

    const normalizedEmail = coachEmail.trim();
    if (!normalizedEmail) {
      setCoachError('Coach email is required.');
      return;
    }

    try {
      setSubmittingCoach(true);
      setCoachError('');
      setCoachSuccess('');
      const created = await addOwnerClubCoach(selectedClubId, {
        email: normalizedEmail,
        firstName: coachFirstName.trim(),
        lastName: coachLastName.trim(),
      });
      setCoachEmail('');
      setCoachFirstName('');
      setCoachLastName('');
      if (created.temporaryPassword) {
        setAddedCoach({ name: created.fullName || created.email, email: created.email, temporaryPassword: created.temporaryPassword });
      }
      await loadClubs();
      await loadClubDetails(selectedClubId);
      // Set after the reload, which clears the message.
      setCoachSuccess(
        created.temporaryPassword
          ? `Coach added: ${created.fullName || created.email}`
          : `Coach added: ${created.fullName || created.email}. This email already has a password. If the coach cannot sign in, reset their password.`,
      );
    } catch (err) {
      setCoachError(toApiError(err).message);
    } finally {
      setSubmittingCoach(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      <div className="px-4 pb-6 pt-10 pt-safe sm:pt-12">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-200">
              <Shield className="h-3.5 w-3.5" />
              Global Owner
            </div>
            <h1 className="mt-3 text-2xl font-bold text-zinc-100">Owner Dashboard</h1>
            <p className="mt-2 text-sm text-zinc-400">
              Dedicated system management area for clubs and first-coach setup.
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
                Create clubs, review club inventory, and attach the first coach without opening athlete or coach training screens.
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
                disabled={submittingClub}
              />
            </div>

            {createError ? <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{createError}</Card> : null}
            {createSuccess ? <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{createSuccess}</Card> : null}

            <Button type="submit" disabled={submittingClub} className="w-full">
              {submittingClub ? (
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

        <Card className="border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-blue-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Clubs</h2>
          </div>
          <p className="mt-2 text-sm text-zinc-400">Select a club to review its current overview and add the first coach.</p>

          {clubsLoading ? (
            <div className="mt-4">
              <LoadingState variant="inline" />
            </div>
          ) : clubs.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-500">No clubs yet.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {clubs.map((club) => {
                const selected = club.clubId === selectedClubId;
                return (
                  <button
                    key={club.clubId}
                    type="button"
                    onClick={() => setSelectedClubId(club.clubId)}
                    className={`w-full rounded-xl border p-4 text-left transition ${
                      selected ? 'border-blue-500/50 bg-blue-500/10' : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-zinc-100">{club.clubName}</p>
                        <p className="mt-1 text-xs text-zinc-500">Created {formatCreatedAt(club.createdAt)}</p>
                      </div>
                      <div className="text-right text-xs text-zinc-400">
                        <p>{club.coachCount} coaches</p>
                        <p>{club.athleteCount} athletes</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-blue-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Club Management</h2>
          </div>

          {!selectedClubId ? (
            <p className="mt-3 text-sm text-zinc-500">Select a club to manage it.</p>
          ) : selectedClubLoading ? (
            <div className="mt-4">
              <LoadingState variant="inline" />
            </div>
          ) : selectedClub ? (
            <div className="mt-4 space-y-4">
              <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                <p className="text-base font-semibold text-zinc-100">{selectedClub.clubName}</p>
                <p className="mt-1 text-xs text-zinc-500">{selectedClubSummary?.clubId || selectedClub.clubId}</p>
                <div className="mt-3 flex gap-4 text-sm text-zinc-300">
                  <span>{selectedClub.coachCount} coaches</span>
                  <span>{selectedClub.athleteCount} athletes</span>
                </div>
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                <h3 className="text-sm font-semibold text-zinc-100">Current coaches</h3>
                {selectedClub.coaches.length === 0 ? (
                  <p className="mt-3 text-sm text-zinc-500">No coaches assigned yet.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {selectedClub.coaches.map((coach) => (
                      <div key={coach.userId} className="flex items-center gap-2 rounded-lg border border-zinc-800 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-zinc-100">{coach.fullName || coach.email}</p>
                          <p className="truncate text-xs text-zinc-400">{coach.email}</p>
                        </div>
                        {coach.userId !== authContext?.user?.userId ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="Reset password"
                            aria-label={`Reset password for ${coach.fullName || coach.email}`}
                            onClick={() => passwordReset.request({ userId: coach.userId, name: coach.fullName || coach.email, email: coach.email })}
                          >
                            <KeyRound className="h-4 w-4" />
                          </Button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <form className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4" onSubmit={handleAddCoach}>
                <h3 className="text-sm font-semibold text-zinc-100">Add Coach</h3>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-zinc-300" htmlFor="owner-coach-email">
                    Email
                  </label>
                  <Input
                    id="owner-coach-email"
                    type="email"
                    value={coachEmail}
                    onChange={(event) => setCoachEmail(event.target.value)}
                    placeholder="coach@example.com"
                    className="h-12 border-zinc-800 bg-zinc-900 text-white placeholder:text-zinc-500"
                    disabled={submittingCoach}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-zinc-300" htmlFor="owner-coach-first-name">
                      First name
                    </label>
                    <Input
                      id="owner-coach-first-name"
                      type="text"
                      value={coachFirstName}
                      onChange={(event) => setCoachFirstName(event.target.value)}
                      placeholder="First"
                      className="h-12 border-zinc-800 bg-zinc-900 text-white placeholder:text-zinc-500"
                      disabled={submittingCoach}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-zinc-300" htmlFor="owner-coach-last-name">
                      Last name
                    </label>
                    <Input
                      id="owner-coach-last-name"
                      type="text"
                      value={coachLastName}
                      onChange={(event) => setCoachLastName(event.target.value)}
                      placeholder="Last"
                      className="h-12 border-zinc-800 bg-zinc-900 text-white placeholder:text-zinc-500"
                      disabled={submittingCoach}
                    />
                  </div>
                </div>

                {coachError ? <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{coachError}</Card> : null}
                {coachSuccess ? <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{coachSuccess}</Card> : null}

                <Button type="submit" disabled={submittingCoach} className="w-full">
                  {submittingCoach ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Adding coach...
                    </>
                  ) : (
                    'Add coach'
                  )}
                </Button>
              </form>
            </div>
          ) : (
            <p className="mt-3 text-sm text-zinc-500">Could not load club details.</p>
          )}
        </Card>
      </div>

      {passwordReset.dialogs}
      <TemporaryPasswordDialog result={addedCoach} title="Coach added" onClose={() => setAddedCoach(null)} />
    </div>
  );
}
