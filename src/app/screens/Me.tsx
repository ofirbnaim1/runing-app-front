import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Calculator, ChevronRight, HeartPulse, Shield } from 'lucide-react';
import { BottomSheet, CardHeaderAction, GlassCard, GlassErrorState, GlassLoadingState, PageHeader } from '../components/glass';
import { GoalsTimelineCard } from '../components/goals/GoalsTimelineCard';
import { GoalsManageSheet } from '../components/goals/GoalsManageSheet';
import { CalendarEventDialog } from '../components/calendar-events/CalendarEventDialog';
import { ClubLogoCard } from '../components/club/ClubLogoCard';
import { AppNameCard } from '../components/club/AppNameCard';
import { MeClubSection } from '../components/me/MeClubSection';
import { PushNotificationsCard } from '../components/PushNotificationsCard';
import { ProfileEditor, type ProfileEditorScope } from '../components/me/ProfileEditor';
import { ME_FOOTER, MeAccountCard, MeAccountsCard, MeIdentityCard, MeRunnerCard, MeZonesCard } from '../components/me/MeSections';
import { fetchMyProfile, fetchMyTrainingProfile } from '../api/runcompare';
import { toApiError } from '../api/client';
import type { AthleteTrainingProfileDto, MyProfileDto } from '../api/contracts';
import type { CalendarEvent } from '../api/range-events-contracts';
import { isGlobalOwner, resolveCoachOwnerRoleLabel, useSession } from '../session-provider';
import { deviceAllowsSwitching } from '../saved-accounts';
import { formatUserRole } from '../utils/formatters';
import { toLocalIsoDay } from '../utils/coachGlass';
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
 * input; the threshold pace and training paces are the result), then folded rows for heart-rate zones, Garmin,
 * notifications, app, account and the guide. Editing happens in sheets, one concern at a time.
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
      {isGlobalOwner(authContext) ? (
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
            footerClassName={ME_FOOTER}
            action={<CardHeaderAction onClick={() => setGoalsManageOpen(true)} data-testid="me-edit-goals">{t('Edit')}</CardHeaderAction>}
          />
          {profile ? <MeRunnerCard profile={profile} training={trainingData} trainingLoading={trainingLoading} onEdit={openRunning} /> : null}
        </>
      ) : null}
      {!isAthlete && authContext?.club?.clubId ? (
        <GlassCard padding="sm">
          <Link to="/planning/race-calculator" state={withBackNavigation({}, { to: '/me', label: t('You') })} className="flex min-h-12 w-full min-w-0 items-center gap-3 text-start no-underline text-g-text hover:text-g-accent" data-testid="me-race-calculator-row">
            <Calculator className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1">{t('Race calculator')}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
          </Link>
          <Link to={COACH_HEALTH_DECLARATIONS_PATH} state={withBackNavigation({}, { to: '/me', label: t('You') })} className="flex min-h-12 w-full min-w-0 items-center gap-3 text-start no-underline text-g-text hover:text-g-accent" data-testid="me-health-declarations-row">
            <HeartPulse className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1">{t('Health declarations')}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
          </Link>
        </GlassCard>
      ) : null}
      {!isAthlete && authContext?.club?.clubId ? <MeClubSection /> : null}
    </div>
  );

  const side = (
    <div className="flex min-w-0 flex-col gap-[var(--g-space-section)]">
      {isAthlete ? <MeZonesCard training={trainingData} loading={trainingLoading} onEdit={openHeart} /> : null}
      <PushNotificationsCard audience={isAthlete ? 'athlete' : 'coach'} collapsible defaultOpen={false} />
      {(role === 'owner' || role === 'admin') && authContext?.club?.clubId ? <AppNameCard /> : null}
      {!isAthlete && authContext?.club?.clubId ? <ClubLogoCard /> : null}
      {authContext?.canSwitchAccounts || deviceAllowsSwitching() ? <MeAccountsCard currentEmail={authContext?.user?.email} onSwitch={switchAccount} onAdd={addAccount} /> : null}
      <MeAccountCard
        onSignOut={() => void handleSignOut()}
        showGarmin={isAthlete}
        healthDeclaration={isAthlete ? { status: authContext?.healthDeclaration?.status } : undefined}
      />
    </div>
  );

  return (
    <div className="g-page-stack flex w-full min-w-0 flex-col px-4 pb-24 pt-safe lg:px-0 lg:pb-0 lg:pt-0">
      <PageHeader title={t('You')} subtitle={t('My details, goals and settings')} />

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
          initialDate={toLocalIsoDay()}
          onSaved={() => setGoalsReload((value) => value + 1)}
          onDeleted={() => setGoalsReload((value) => value + 1)}
        />
      ) : null}
    </div>
  );
}
