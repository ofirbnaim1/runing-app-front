import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Calculator, ChevronRight, HeartPulse, History, Shield, Target } from 'lucide-react';
import { usePastRunsStatus } from '../components/past-runs/usePastRunsStatus';
import { PAST_RUNS_PATH, isPastRunsCardShown } from '../utils/historyImport';
import { fetchHealthDeclarationStatuses } from '../api/health-declaration';
import { BottomSheet, CardHeaderAction, GlassCard, GlassErrorState, GlassLoadingState, PageHeader, ToneBadge } from '../components/glass';
import { GoalsTimelineCard } from '../components/goals/GoalsTimelineCard';
import { GoalsManageSheet } from '../components/goals/GoalsManageSheet';
import { CalendarEventDialog } from '../components/calendar-events/CalendarEventDialog';
import { coachRowClass, MeClubSection } from '../components/me/MeClubSection';
import { PushNotificationsCard } from '../components/PushNotificationsCard';
import { ProfileEditor, type ProfileEditorScope } from '../components/me/ProfileEditor';
import { MeAccountCard, MeAccountsCard, MeCoachSettings, MeIdentityCard, MeRunnerCard, MeZonesCard } from '../components/me/MeSections';
import { fetchMyProfile, fetchMyTrainingProfile } from '../api/runcompare';
import { toApiError } from '../api/client';
import type { AthleteTrainingProfileDto, MyProfileDto } from '../api/contracts';
import type { CalendarEvent } from '../api/range-events-contracts';
import { isGlobalOwner, resolveCoachOwnerRoleLabel, useSession } from '../session-provider';
import { deviceAllowsSwitching } from '../saved-accounts';
import { formatUserRole } from '../utils/formatters';
import { withBackNavigation } from '../navigation/backNavigation';
import { t } from '../i18n/i18n.ts';
import { COACH_HEALTH_DECLARATIONS_PATH } from '../utils/healthDeclaration.ts';

type ProfileState =
  | { status: 'loading' }
  | { status: 'ready'; profile: MyProfileDto }
  // The profile could not be read (for example an owner without an athlete profile): the screen still shows the session identity.
  | { status: 'error'; message: string };

type TrainingState = { status: 'loading' } | { status: 'ready'; data: AthleteTrainingProfileDto } | { status: 'unavailable' };

/**
 * "אני": the profile and the settings in one screen. Identity, goals, the runner section (personal bests are the
 * input; the threshold pace and training paces are the result), then the side column: heart-rate zones,
 * notifications, saved accounts and the account card (Garmin, language, health declaration, sign out) for an
 * athlete; the club, notifications and coach settings for a coach. Editing happens in sheets, one concern at a time.
 */
export function Me() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { authContext, logout, switchAccount, addAccount } = useSession();
  const role = (authContext?.role || '').trim().toLowerCase();
  const isAthlete = role === 'athlete';

  const [state, setState] = useState<ProfileState>({ status: 'loading' });
  const [training, setTraining] = useState<TrainingState>({ status: 'loading' });
  const [editing, setEditing] = useState<ProfileEditorScope | null>(null);
  const [editorDirty, setEditorDirty] = useState(false);
  const [notice, setNotice] = useState('');
  const [goalDialogOpen, setGoalDialogOpen] = useState(false);
  const [goalEvent, setGoalEvent] = useState<CalendarEvent | null>(null);
  const [goalsManageOpen, setGoalsManageOpen] = useState(false);
  const [goalsReload, setGoalsReload] = useState(0);
  // Coach tools: how many athletes' health declarations are not valid (missing, waiting, rejected or expired).
  const [healthOpenCount, setHealthOpenCount] = useState<number | null>(null);
  const hasClub = Boolean(authContext?.club?.clubId);
  const { status: pastRuns } = usePastRunsStatus(isAthlete);

  useEffect(() => {
    if (isAthlete || !hasClub) return undefined;
    let alive = true;
    fetchHealthDeclarationStatuses()
      .then((rows) => { if (alive) setHealthOpenCount(rows.filter((row) => row.status !== 'valid').length); })
      .catch(() => { /* the row still opens the declarations screen */ });
    return () => { alive = false; };
  }, [isAthlete, hasClub]);

  const loadTraining = useCallback(async () => {
    try {
      const data = await fetchMyTrainingProfile();
      setTraining({ status: 'ready', data });
    } catch {
      // No training profile on this server or account (or it failed to load): the rows explain what to add.
      setTraining({ status: 'unavailable' });
    }
  }, []);

  const loadProfile = useCallback(async () => {
    setState((current) => (current.status === 'ready' ? current : { status: 'loading' }));
    try {
      const profile = await fetchMyProfile();
      setState({ status: 'ready', profile });
      if ((profile.role || '').trim().toLowerCase() === 'athlete') void loadTraining();
    } catch (err) {
      setState({ status: 'error', message: toApiError(err).message });
    }
  }, [loadTraining]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const profile = state.status === 'ready' ? state.profile : null;

  // A link can open an editor directly: /me?edit=running (for example "add a personal best").
  const editParam = searchParams.get('edit');
  useEffect(() => {
    if (!profile || (editParam !== 'identity' && editParam !== 'running' && editParam !== 'heart')) return;
    setEditing(editParam);
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('edit');
      return next;
    }, { replace: true });
  }, [profile, editParam, setSearchParams]);
  const sessionName = authContext?.user?.fullName?.trim() || authContext?.user?.displayName?.trim() || '';
  const name = profile ? `${profile.firstName} ${profile.lastName}`.trim() || profile.email : sessionName || authContext?.user?.email || t('User');
  const email = profile?.email || authContext?.user?.email || '';
  const imageUrl = profile?.profileImageUrl || authContext?.user?.profileImageUrl || '';
  const roleLabel = profile
    ? formatUserRole(profile.role, '-')
    : resolveCoachOwnerRoleLabel(authContext, '/me') || formatUserRole(authContext?.role);
  const clubName = authContext?.club?.clubName || '';

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const closeEditor = () => {
    setEditing(null);
    setEditorDirty(false);
  };

  const handleSaved = (updated: MyProfileDto, message: string) => {
    setState({ status: 'ready', profile: updated });
    setNotice(message);
    closeEditor();
    // The paces follow the saved values at once.
    if (isAthlete) void loadTraining();
  };

  const trainingData = training.status === 'ready' ? training.data : null;
  const trainingLoading = training.status === 'loading';
  const openRunning = () => setEditing('running');
  const openGoalSheet = (event: CalendarEvent | null) => {
    setGoalEvent(event);
    setGoalsManageOpen(false);
    setGoalDialogOpen(true);
  };
  const openHeart = () => setEditing('heart');

  const main = (
    <div className="flex min-w-0 flex-col gap-[var(--g-space-section)]">
      <MeIdentityCard
        name={name}
        email={email}
        imageUrl={imageUrl}
        roleLabel={roleLabel}
        clubName={clubName}
        age={isAthlete ? profile?.age : null}
        onEdit={profile ? () => setEditing('identity') : undefined}
      />
      {isAthlete && isGlobalOwner(authContext) ? (
        <GlassCard padding="sm">
          <Link to="/owner" className="flex min-h-12 w-full min-w-0 items-center gap-3 text-start no-underline text-g-text hover:text-g-accent" data-testid="me-owner-row">
            <Shield className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1">{t('System management')}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
          </Link>
        </GlassCard>
      ) : null}
      {isAthlete ? (
        <>
          <GoalsTimelineCard
            source={{ role: 'athlete' }}
            titleClassName="g-h3"
            reloadKey={goalsReload}
            action={<CardHeaderAction onClick={() => setGoalsManageOpen(true)} data-testid="me-edit-goals">{t('Edit')}</CardHeaderAction>}
          />
          {profile ? <MeRunnerCard profile={profile} training={trainingData} trainingLoading={trainingLoading} onEdit={openRunning} /> : null}
          {/* Like the Home card: once the runs are in there is nothing left to do here (2026-12-17). */}
          {isPastRunsCardShown(pastRuns) ? (
            <GlassCard padding="sm">
              <Link
                to={PAST_RUNS_PATH}
                state={withBackNavigation({}, { to: '/me', label: t('You') })}
                className="flex min-h-12 w-full min-w-0 items-center gap-3 text-start no-underline text-g-text hover:text-g-accent"
                data-testid="me-past-runs-row"
              >
                <History className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1">{t('Your past runs')}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
              </Link>
            </GlassCard>
          ) : null}
        </>
      ) : null}
      {!isAthlete && hasClub ? <MeClubSection canEditAppName={role === 'owner' || role === 'admin'} /> : null}
      {!isAthlete && hasClub ? (
        <GlassCard as="section" padding="sm" aria-labelledby="me-tools-title" className="flex min-w-0 flex-col" data-testid="me-tools">
          <h2 id="me-tools-title" className="g-label m-0 pt-1">{t('Tools')}</h2>
          <div className="g-list flex min-w-0 flex-col">
            <Link to="/planning/race-calculator" state={withBackNavigation({}, { to: '/me', label: t('You') })} className={`${coachRowClass} text-g-text hover:text-g-accent`} data-testid="me-race-calculator-row">
              <Calculator className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1">{t('Race calculator')}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
            </Link>
            <Link to="/planning/race-forecasts" state={withBackNavigation({}, { to: '/me', label: t('You') })} className={`${coachRowClass} text-g-text hover:text-g-accent`} data-testid="me-race-forecasts-row">
              <Target className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1">{t('Forecast accuracy')}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
            </Link>
            <Link to={COACH_HEALTH_DECLARATIONS_PATH} state={withBackNavigation({}, { to: '/me', label: t('You') })} className={`${coachRowClass} text-g-text hover:text-g-accent`} data-testid="me-health-declarations-row">
              <HeartPulse className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1">{t('Health declarations')}</span>
              {healthOpenCount ? <span className="shrink-0" data-testid="me-health-declarations-badge"><ToneBadge tone="missed">{t('{count} missing', { count: healthOpenCount })}</ToneBadge></span> : null}
              <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
            </Link>
          </div>
        </GlassCard>
      ) : null}
    </div>
  );

  const showAccounts = Boolean(authContext?.canSwitchAccounts || deviceAllowsSwitching());

  const side = isAthlete ? (
    <div className="flex min-w-0 flex-col gap-[var(--g-space-section)]">
      <MeZonesCard training={trainingData} loading={trainingLoading} onEdit={openHeart} />
      <PushNotificationsCard audience="athlete" collapsible defaultOpen={false} />
      {showAccounts ? <MeAccountsCard currentEmail={authContext?.user?.email} onSwitch={switchAccount} onAdd={addAccount} /> : null}
      <MeAccountCard
        onSignOut={() => void handleSignOut()}
        showGarmin
        healthDeclaration={{ status: authContext?.healthDeclaration?.status }}
      />
    </div>
  ) : (
    <div className="flex min-w-0 flex-col gap-[var(--g-space-section)]">
      {showAccounts ? <MeAccountsCard pinned currentEmail={authContext?.user?.email} onSwitch={switchAccount} onAdd={addAccount} /> : null}
      <PushNotificationsCard audience="coach" layout="row" />
      <MeCoachSettings
        rowClass={coachRowClass}
        showOwner={isGlobalOwner(authContext)}
        onSignOut={() => void handleSignOut()}
      />
    </div>
  );

  return (
    <div className="g-page-stack flex w-full min-w-0 flex-col px-4 pb-24 pt-safe lg:px-0 lg:pb-0 lg:pt-0">
      <PageHeader title={t('You')} subtitle={isAthlete ? t('My details, goals and settings') : t('My details, the club and settings')} />

      {notice ? (
        <p role="status" className="m-0 rounded-g-md border border-[rgba(227,160,255,0.3)] bg-[rgba(227,160,255,0.08)] p-3.5 text-sm text-g-accent" data-testid="me-notice">
          {notice}
        </p>
      ) : null}

      {state.status === 'loading' ? <GlassLoadingState label={t('Loading your profile...')} /> : null}
      {state.status === 'error' && isAthlete ? (
        <GlassErrorState title={t('Your profile could not be loaded')} description={state.message} onRetry={() => void loadProfile()} />
      ) : null}

      {state.status !== 'loading' && !(state.status === 'error' && isAthlete) ? (
        <div className="grid min-w-0 grid-cols-1 gap-[var(--g-space-section)] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
          {main}
          {side}
        </div>
      ) : null}

      {profile ? (
        <BottomSheet
          open={editing !== null}
          onOpenChange={(open) => { if (!open) closeEditor(); }}
          dismissible={!editorDirty}
          size="lg"
          title={editing === 'running' ? t('Edit my running details') : editing === 'heart' ? t('Edit my heart rate') : t('Edit my details')}
          description={editing === 'running' ? t('A personal best with its date sets your training paces') : editing === 'heart' ? t('Beats per minute · you can leave a value empty') : undefined}
          data-testid="me-edit-sheet"
        >
          {editing ? (
            <ProfileEditor
              key={editing}
              profile={profile}
              scope={editing}
              onSaved={handleSaved}
              onProfileUpdated={(updated) => setState({ status: 'ready', profile: updated })}
              onCancel={closeEditor}
              onDirtyChange={setEditorDirty}
            />
          ) : null}
        </BottomSheet>
      ) : null}

      {isAthlete ? (
        <GoalsManageSheet
          open={goalsManageOpen}
          onOpenChange={setGoalsManageOpen}
          reloadKey={goalsReload}
          onEdit={(event) => openGoalSheet(event)}
          onAdd={() => openGoalSheet(null)}
        />
      ) : null}

      {isAthlete ? (
        <CalendarEventDialog
          open={goalDialogOpen}
          onOpenChange={(open) => {
            setGoalDialogOpen(open);
            // Closing one goal returns to the list of goals.
            if (!open) setGoalsManageOpen(true);
          }}
          mode="athlete"
          variant="goal"
          event={goalEvent}
          initialDate=""
          onSaved={() => setGoalsReload((value) => value + 1)}
          onDeleted={() => setGoalsReload((value) => value + 1)}
        />
      ) : null}
    </div>
  );
}
