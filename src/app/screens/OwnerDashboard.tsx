import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Building2, ChevronRight, KeyRound, Loader2, Plus } from 'lucide-react';
import type { OwnerClubDetailDto, OwnerClubListItemDto } from '../api/contracts';
import { addOwnerClubCoach, createOwnerClub, fetchOwnerClubDetails, fetchOwnerClubs, resetOwnerClubCoachPassword } from '../api/runcompare';
import { toApiError } from '../api/client';
import { GlassAvatar, GlassCard, GlassLoadingState, PageHeader, StatTile, ToneBadge } from '../components/glass';
import { useIsDesktopShell } from '../components/shell/ShellSlots';
import { useMemberPasswordReset } from '../components/MemberPasswordReset';
import { SettingsDialog } from '../components/SettingsDialog';
import { TemporaryPasswordDialog, type TemporaryPasswordResult } from '../components/TemporaryPasswordDialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { hasCoachWorkspace, useSession } from '../session-provider';
import { formatAppDateTime, formatUserRole } from '../utils/formatters';
import { getMemberRoleTone, pluralize, summarizeOwnerClubs } from '../utils/groupsMembers';

function formatCreatedAt(value: string) {
  return formatAppDateTime(value);
}

export function OwnerDashboard() {
  const { authContext } = useSession();
  const isDesktop = useIsDesktopShell();
  const managementRef = useRef<HTMLDivElement | null>(null);
  const [clubs, setClubs] = useState<OwnerClubListItemDto[]>([]);
  const [clubsLoading, setClubsLoading] = useState(true);
  const [clubsLoaded, setClubsLoaded] = useState(false);
  const [selectedClubId, setSelectedClubId] = useState('');
  const [selectedClub, setSelectedClub] = useState<OwnerClubDetailDto | null>(null);
  const [selectedClubLoading, setSelectedClubLoading] = useState(false);

  const [clubName, setClubName] = useState('');
  const [submittingClub, setSubmittingClub] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createSuccess, setCreateSuccess] = useState('');
  const [createClubOpen, setCreateClubOpen] = useState(false);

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
      setClubsLoaded(true);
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

  // Real totals only: the tiles are hidden until the club list has loaded.
  const totals = useMemo(() => summarizeOwnerClubs(clubs), [clubs]);

  const selectClub = (clubId: string) => {
    setSelectedClubId(clubId);
    if (!isDesktop) {
      managementRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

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
      setCreateClubOpen(false);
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

  const createClubForm = (
    <form className="flex flex-col gap-3" onSubmit={handleCreateClub}>
      <div className="g-field">
        <label htmlFor="owner-club-name">Club name</label>
        <input
          id="owner-club-name"
          type="text"
          value={clubName}
          onChange={(event) => setClubName(event.target.value)}
          placeholder="Enter club name"
          disabled={submittingClub}
        />
      </div>

      {createError ? <p className="g-small m-0 text-missed" role="alert">{createError}</p> : null}

      <button type="submit" disabled={submittingClub} className="g-btn g-btn-accent g-btn-block">
        {submittingClub ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Creating club...
          </>
        ) : (
          'Create club'
        )}
      </button>
    </form>
  );

  const showCoachWorkspace = hasCoachWorkspace(authContext);

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 px-4 pb-24 pt-6 pt-safe lg:px-0 lg:pb-0 lg:pt-0">
      <PageHeader
        eyebrow="Global owner"
        title="Owner dashboard"
        subtitle={[authContext?.user?.email || 'Owner account', clubsLoaded ? pluralize(clubs.length, 'club') : null].filter(Boolean).join(' · ')}
        actions={(
          <>
            <ToneBadge tone="partial" className="hidden lg:inline-flex">Only you can see this</ToneBadge>
            {showCoachWorkspace ? <Link to="/coach" className="g-btn g-btn-sm hidden lg:inline-flex">Open coach workspace</Link> : null}
            <SettingsDialog />
          </>
        )}
      />

      {clubsLoaded ? (
        <section aria-label="Totals" className="grid min-w-0 grid-cols-3 gap-3 lg:gap-4">
          <StatTile label="Clubs" value={<span className="g-num">{totals.clubs}</span>} />
          <StatTile label="Coaches" value={<span className="g-num">{totals.coaches}</span>} />
          <StatTile label="Athletes" value={<span className="g-num">{totals.athletes}</span>} />
        </section>
      ) : null}

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3">
        <GlassCard as="section" aria-labelledby="owner-clubs-title" className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="g-label m-0" id="owner-clubs-title">Clubs</h2>
            <span className="g-small g-muted hidden lg:inline">select to manage</span>
            <button type="button" className="g-btn g-btn-accent g-btn-sm lg:hidden" onClick={() => setCreateClubOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Club
            </button>
          </div>

          {createSuccess ? <p className="g-small m-0 text-actual" role="status">{createSuccess}</p> : null}
          {!isDesktop && createError && !createClubOpen ? <p className="g-small m-0 text-missed" role="alert">{createError}</p> : null}

          {clubsLoading && clubs.length === 0 ? (
            <GlassLoadingState variant="inline" />
          ) : clubs.length === 0 ? (
            <p className="g-small g-muted m-0">No clubs yet.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {clubs.map((club) => {
                const selected = club.clubId === selectedClubId;
                return (
                  <li key={club.clubId}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => selectClub(club.clubId)}
                      className={`g-tile flex w-full min-w-0 items-center gap-3 p-3.5 text-start transition ${selected ? 'ring-1 ring-g-accent/60' : 'hover:bg-white/5'}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="g-h3 block truncate">{club.clubName}</span>
                        <span className="g-small g-muted block truncate">
                          {pluralize(club.coachCount, 'coach', 'coaches')} · {pluralize(club.athleteCount, 'athlete')}
                        </span>
                        <span className="g-small g-muted block truncate">Created {formatCreatedAt(club.createdAt)}</span>
                      </span>
                      {club.coachCount === 0 ? <ToneBadge tone="partial">No coach</ToneBadge> : null}
                      <ChevronRight className="h-4 w-4 shrink-0 text-g-muted lg:hidden rtl:rotate-180" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </GlassCard>

        <div ref={managementRef} className="min-w-0 scroll-mt-20">
        <GlassCard
          as="section"
          aria-labelledby="owner-club-management-title"
          className="flex h-full min-w-0 flex-col gap-4"
        >
          <h2 className="g-label m-0" id="owner-club-management-title">
            Club management{selectedClub ? ` · ${selectedClub.clubName}` : ''}
          </h2>

          {!selectedClubId ? (
            <p className="g-small g-muted m-0">Select a club to manage it.</p>
          ) : selectedClubLoading ? (
            <GlassLoadingState variant="inline" />
          ) : selectedClub ? (
            <>
              <div className="min-w-0">
                <p className="g-h2 m-0 break-words">{selectedClub.clubName}</p>
                <p className="g-small g-muted m-0 break-all">{selectedClubSummary?.clubId || selectedClub.clubId}</p>
                <p className="g-small g-sub m-0 mt-1">
                  {pluralize(selectedClub.coachCount, 'coach', 'coaches')} · {pluralize(selectedClub.athleteCount, 'athlete')}
                </p>
              </div>

              <div className="flex min-w-0 flex-col gap-1">
                <h3 className="g-h3 m-0">Current coaches</h3>
                {selectedClub.coaches.length === 0 ? (
                  <p className="g-small g-muted m-0">No coaches assigned yet.</p>
                ) : (
                  <ul className="m-0 flex list-none flex-col p-0">
                    {selectedClub.coaches.map((coach) => (
                      <li key={coach.userId} className="flex min-w-0 items-center gap-3 border-t border-g-hair py-2.5 first:border-t-0">
                        <GlassAvatar name={coach.fullName} email={coach.email} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{coach.fullName || coach.email}</span>
                          <span className="g-small g-muted block truncate">{coach.email}</span>
                        </span>
                        <ToneBadge tone={getMemberRoleTone(coach.role || 'coach')}>{formatUserRole(coach.role, 'Coach')}</ToneBadge>
                        {coach.userId !== authContext?.user?.userId ? (
                          <button
                            type="button"
                            className="g-icon-btn"
                            title="Reset password"
                            aria-label={`Reset password for ${coach.fullName || coach.email}`}
                            onClick={() => passwordReset.request({ userId: coach.userId, name: coach.fullName || coach.email, email: coach.email })}
                          >
                            <KeyRound />
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <form className="flex flex-col gap-3 border-t border-g-hair pt-4" onSubmit={handleAddCoach}>
                <h3 className="g-h3 m-0">Add coach</h3>
                <div className="g-field">
                  <label htmlFor="owner-coach-email">Coach email</label>
                  <input
                    id="owner-coach-email"
                    type="email"
                    value={coachEmail}
                    onChange={(event) => setCoachEmail(event.target.value)}
                    placeholder="coach@example.com"
                    disabled={submittingCoach}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="g-field">
                    <label htmlFor="owner-coach-first-name">First name</label>
                    <input
                      id="owner-coach-first-name"
                      type="text"
                      value={coachFirstName}
                      onChange={(event) => setCoachFirstName(event.target.value)}
                      placeholder="First"
                      disabled={submittingCoach}
                    />
                  </div>
                  <div className="g-field">
                    <label htmlFor="owner-coach-last-name">Last name</label>
                    <input
                      id="owner-coach-last-name"
                      type="text"
                      value={coachLastName}
                      onChange={(event) => setCoachLastName(event.target.value)}
                      placeholder="Last"
                      disabled={submittingCoach}
                    />
                  </div>
                </div>

                {coachError ? <p className="g-small m-0 text-missed" role="alert">{coachError}</p> : null}
                {coachSuccess ? <p className="g-small m-0 text-actual" role="status">{coachSuccess}</p> : null}

                <button type="submit" disabled={submittingCoach} className="g-btn g-btn-accent g-btn-block">
                  {submittingCoach ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Adding coach...
                    </>
                  ) : (
                    <span className="truncate">Add coach to {selectedClub.clubName}</span>
                  )}
                </button>
              </form>
            </>
          ) : (
            <>
              {coachError ? <p className="g-small m-0 text-missed" role="alert">{coachError}</p> : null}
              <p className="g-small g-muted m-0">Could not load club details.</p>
            </>
          )}
        </GlassCard>
        </div>

        {isDesktop ? (
          <GlassCard as="section" aria-labelledby="owner-create-club-title" className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-g-accent" aria-hidden="true" />
              <h2 className="g-label m-0" id="owner-create-club-title">Create club</h2>
            </div>
            <p className="g-small g-muted m-0">Create a new club without switching the owner into club-scoped coach flows.</p>
            {createClubForm}
          </GlassCard>
        ) : null}
      </div>

      {showCoachWorkspace ? (
        <Link to="/coach" className="g-btn g-btn-block lg:hidden">Open coach workspace</Link>
      ) : null}

      {!isDesktop ? (
        <Dialog open={createClubOpen} onOpenChange={setCreateClubOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Create club</DialogTitle>
              <DialogDescription>Create a new club without switching the owner into club-scoped coach flows.</DialogDescription>
            </DialogHeader>
            {createClubForm}
          </DialogContent>
        </Dialog>
      ) : null}

      {passwordReset.dialogs}
      <TemporaryPasswordDialog result={addedCoach} title="Coach added" onClose={() => setAddedCoach(null)} />
    </div>
  );
}
