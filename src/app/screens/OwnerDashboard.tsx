import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { t } from '../i18n/i18n.ts';
import { ChevronRight, KeyRound, Loader2, Plus } from 'lucide-react';
import type { OwnerClubDetailDto, OwnerClubListItemDto } from '../api/contracts';
import { addOwnerClubCoach, createOwnerClub, fetchOwnerClubDetails, fetchOwnerClubs, resetOwnerClubCoachPassword } from '../api/runcompare';
import { toApiError } from '../api/client';
import { BottomSheet, GlassAvatar, GlassCard, GlassErrorState, GlassLoadingState, PageHeader, StatTile, ToneBadge } from '../components/glass';
import { useMemberPasswordReset } from '../components/MemberPasswordReset';
import { TemporaryPasswordDialog, type TemporaryPasswordResult } from '../components/TemporaryPasswordDialog';
import { hasCoachWorkspace, useSession } from '../session-provider';
import { formatAppDateTime, formatUserRole } from '../utils/formatters';
import { getMemberRoleTone, pluralize, summarizeOwnerClubs } from '../utils/groupsMembers';
import { FitOneLine } from '../components/brand/FitOneLine';

function formatCreatedAt(value: string) {
  return formatAppDateTime(value);
}

export function OwnerDashboard() {
  const { authContext } = useSession();
  const [clubs, setClubs] = useState<OwnerClubListItemDto[]>([]);
  const [clubsLoading, setClubsLoading] = useState(true);
  const [clubsLoaded, setClubsLoaded] = useState(false);
  // The club whose sheet is open ('' = closed): tapping a club opens its sheet, nothing is auto-selected.
  const [selectedClubId, setSelectedClubId] = useState('');
  const [listError, setListError] = useState('');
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
      setListError('');
      const next = await fetchOwnerClubs();
      setClubs(next);
      setClubsLoaded(true);
      setSelectedClubId((current) => (current && next.some((club) => club.clubId === current) ? current : ''));
    } catch (err) {
      setListError(toApiError(err).message);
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
    setSelectedClub(null);
    setCoachError('');
    setCoachSuccess('');
    setSelectedClubId(clubId);
  };

  const closeClub = () => setSelectedClubId('');

  const handleCreateClub = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const normalizedClubName = clubName.trim();
    if (!normalizedClubName) {
      setCreateError(t('Club name is required.'));
      return;
    }

    try {
      setSubmittingClub(true);
      setCreateError('');
      setCreateSuccess('');
      const created = await createOwnerClub({ clubName: normalizedClubName });
      setCreateSuccess(t('Club created: {name}', { name: created.clubName }));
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
      setCoachError(t('Select a club first.'));
      return;
    }

    const normalizedEmail = coachEmail.trim();
    if (!normalizedEmail) {
      setCoachError(t('Coach email is required.'));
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
          ? t('Coach added: {name}', { name: created.fullName || created.email })
          : t('Coach added: {name}. This email already has a password. If the coach cannot sign in, reset their password.', { name: created.fullName || created.email }),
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
        <label htmlFor="owner-club-name">{t('Club name')}</label>
        <input
          id="owner-club-name"
          type="text"
          value={clubName}
          onChange={(event) => setClubName(event.target.value)}
          placeholder={t('Enter club name')}
          disabled={submittingClub}
        />
      </div>

      {createError ? <p className="g-small m-0 text-missed" role="alert">{createError}</p> : null}

      <button type="submit" disabled={submittingClub} className="g-btn g-btn-accent g-btn-block">
        {submittingClub ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {t('Creating club...')}
          </>
        ) : (
          t('Create club')
        )}
      </button>
    </form>
  );

  const showCoachWorkspace = hasCoachWorkspace(authContext);

  return (
    <div className="g-page-stack flex w-full min-w-0 flex-col px-4 pb-24 pt-6 pt-safe lg:px-0 lg:pb-0 lg:pt-0">
      <PageHeader
        eyebrow={t('Global owner')}
        title={t('System management')}
        subtitle={[authContext?.user?.email || t('Owner account'), clubsLoaded ? pluralize(clubs.length, 'club') : null].filter(Boolean).join(' · ')}
        actions={(
          <>
            <ToneBadge tone="partial" className="hidden lg:inline-flex">{t('Only you can see this')}</ToneBadge>
            {showCoachWorkspace ? <Link to="/coach" className="g-btn g-btn-sm hidden lg:inline-flex">{t('Open coach workspace')}</Link> : null}
            <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={() => setCreateClubOpen(true)} data-testid="owner-create-club">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('Create club')}
            </button>
          </>
        )}
      />

      {clubsLoaded ? (
        <section aria-label={t('Totals')} className="grid min-w-0 grid-cols-3 gap-3 lg:gap-4">
          <StatTile label={t('Clubs')} value={<span className="g-num">{totals.clubs}</span>} />
          <StatTile label={t('Coaches')} value={<span className="g-num">{totals.coaches}</span>} />
          <StatTile label={t('Athletes')} value={<span className="g-num">{totals.athletes}</span>} />
        </section>
      ) : null}

      {listError && !clubsLoaded ? (
        <GlassErrorState title={t('Could not load clubs.')} description={listError} onRetry={() => void loadClubs()} retrying={clubsLoading} />
      ) : (
        <GlassCard as="section" aria-labelledby="owner-clubs-title" className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="g-label m-0" id="owner-clubs-title">{t('Clubs')}</h2>
            <span className="g-small g-muted">{t('Tap a club to see its coaches')}</span>
          </div>

          {createSuccess ? <p className="g-small m-0 text-actual" role="status">{createSuccess}</p> : null}

          {clubsLoading && clubs.length === 0 ? (
            <GlassLoadingState variant="inline" />
          ) : clubs.length === 0 ? (
            <p className="g-small g-muted m-0">{t('No clubs yet.')}</p>
          ) : (
            <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 lg:grid-cols-2">
              {clubs.map((club) => (
                <li key={club.clubId} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => selectClub(club.clubId)}
                    data-testid="owner-club-row"
                    className="g-tile flex min-h-14 w-full min-w-0 items-center gap-3 p-3.5 text-start transition hover:bg-white/5"
                  >
                    <span className="min-w-0 flex-1">
                      <FitOneLine className="g-h3"><bdi>{club.clubName}</bdi></FitOneLine>
                      <span className="g-small g-muted block">
                        {pluralize(club.coachCount, 'coach', 'coaches')} · {pluralize(club.athleteCount, 'athlete')}
                      </span>
                      <span className="g-small g-muted block">{t('Created {date}', { date: formatCreatedAt(club.createdAt) })}</span>
                    </span>
                    {club.coachCount === 0 ? <ToneBadge tone="partial">{t('No coach')}</ToneBadge> : null}
                    <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
      )}

      {showCoachWorkspace ? (
        <Link to="/coach" className="g-btn g-btn-block lg:hidden">{t('Open coach workspace')}</Link>
      ) : null}

      <BottomSheet
        open={Boolean(selectedClubId)}
        onOpenChange={(open) => { if (!open) closeClub(); }}
        size="lg"
        title={<FitOneLine><bdi>{selectedClub?.clubName || selectedClubSummary?.clubName || t('Club management')}</bdi></FitOneLine>}
        description={selectedClub ? `${pluralize(selectedClub.coachCount, 'coach', 'coaches')} · ${pluralize(selectedClub.athleteCount, 'athlete')}` : undefined}
        data-testid="owner-club-sheet"
      >
        {selectedClubLoading ? (
          <GlassLoadingState variant="inline" />
        ) : selectedClub ? (
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex min-w-0 flex-col gap-1">
              <h3 className="g-h3 m-0">{t('Current coaches')}</h3>
              {selectedClub.coaches.length === 0 ? (
                <p className="g-small g-muted m-0">{t('No coaches assigned yet.')}</p>
              ) : (
                <ul className="m-0 flex list-none flex-col p-0">
                  {selectedClub.coaches.map((coach) => (
                    <li key={coach.userId} className="flex min-w-0 items-center gap-3 border-t border-g-hair py-2.5 first:border-t-0">
                      <GlassAvatar name={coach.fullName} email={coach.email} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="t-body block break-words">{coach.fullName || coach.email}</span>
                        <bdi className="g-small g-muted block break-all">{coach.email}</bdi>
                      </span>
                      <ToneBadge tone={getMemberRoleTone(coach.role || 'coach')}>{formatUserRole(coach.role, t('Coach'))}</ToneBadge>
                      {coach.userId !== authContext?.user?.userId ? (
                        <button
                          type="button"
                          className="g-icon-btn"
                          title={t('Reset password')}
                          aria-label={t('Reset password for {name}', { name: coach.fullName || coach.email })}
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
              <h3 className="g-h3 m-0">{t('Add coach')}</h3>
              <div className="g-field">
                <label htmlFor="owner-coach-email">{t('Coach email')}</label>
                <input
                  id="owner-coach-email"
                  type="email"
                  value={coachEmail}
                  onChange={(event) => setCoachEmail(event.target.value)}
                  placeholder="coach@example.com"
                  dir="ltr"
                  disabled={submittingCoach}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="g-field">
                  <label htmlFor="owner-coach-first-name">{t('First name')}</label>
                  <input
                    id="owner-coach-first-name"
                    type="text"
                    value={coachFirstName}
                    onChange={(event) => setCoachFirstName(event.target.value)}
                    placeholder={t('First')}
                    disabled={submittingCoach}
                  />
                </div>
                <div className="g-field">
                  <label htmlFor="owner-coach-last-name">{t('Last name')}</label>
                  <input
                    id="owner-coach-last-name"
                    type="text"
                    value={coachLastName}
                    onChange={(event) => setCoachLastName(event.target.value)}
                    placeholder={t('Last')}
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
                    {t('Adding coach...')}
                  </>
                ) : (
                  <span>{t('Add coach to {name}', { name: selectedClub.clubName })}</span>
                )}
              </button>
            </form>
          </div>
        ) : (
          <>
            {coachError ? <p className="g-small m-0 text-missed" role="alert">{coachError}</p> : null}
            <p className="g-small g-muted m-0">{t('Could not load club details.')}</p>
          </>
        )}
      </BottomSheet>

      <BottomSheet
        open={createClubOpen}
        onOpenChange={setCreateClubOpen}
        size="md"
        title={t('Create club')}
        description={t('Create a new club without switching the owner into club-scoped coach flows.')}
      >
        {createClubForm}
      </BottomSheet>

      {passwordReset.dialogs}
      <TemporaryPasswordDialog result={addedCoach} title={t('Coach added')} onClose={() => setAddedCoach(null)} />
    </div>
  );
}
