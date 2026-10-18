import { useEffect, useMemo, useState } from 'react';
import { Camera, Loader2, X } from 'lucide-react';
import { LoadingState } from '../components/LoadingState';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { CollapsibleCard, GlassAvatar, PageHeader, StatTile, ToneBadge } from '../components/glass';
import { AthleteProfileEditorSections, type AthleteProfileEditorValues } from '../components/profile/AthleteProfileEditorSections';
import { GoalsTimelineCard } from '../components/goals/GoalsTimelineCard';
import { CalendarEventDialog } from '../components/calendar-events/CalendarEventDialog';
import { toLocalIsoDay } from '../utils/coachGlass';
import { TrainingProfileSection, type TrainingProfileState } from '../components/profile/TrainingProfileSection';
import { UnsavedChangesBar, useUnsavedChangesGuard } from '../components/profile/UnsavedChanges';
import { isFormDirty } from '../components/profile/unsavedChangesState';
import { createMyProfileImageUploadUrl, fetchMyProfile, fetchMyTrainingProfile, removeMyProfileImage, updateMyGoal, updateMyProfile } from '../api/runcompare';
import { fetchMyMetrics, proposeMyMetric, type AthleteMetricKey, type AthleteMetricsDto } from '../api/athlete-metrics';
import { buildApiUrl } from '../api/client';
import { toApiError } from '../api/client';
import { resolveCoachOwnerRoleLabel, useSession } from '../session-provider';
import type { MyProfileDto } from '../api/contracts';
import { formatUserRole } from '../utils/formatters';
import { ProfileSaveFailure, uploadProfileImageIfNeeded } from '../utils/profileSave';
import { formatProfileTime, parseOptionalProfileTime, validateOptionalTargetTime } from '../utils/profileTimeValidation';
import {
  buildEditableProfilePayload,
  changedProfileFields,
  hasGoalChanges,
  type EditableProfilePayload,
  type ProfileParsedValues,
} from '../utils/profileUpdatePayload';
import { t, tk } from '../i18n/i18n.ts';
import { hasHeartRateErrors, isTrainingProfileUnavailable, validateHeartRateInputs, type HeartRateField } from '../utils/trainingProfile';
import { personalRecordStatuses } from '../utils/athleteMetrics';
import { formatMetricValue, metricLabel, metricRangeError, pendingByMetric, splitCoreMetricChanges } from '../utils/athleteMetrics';
import { isEndpointUnavailable } from '../utils/coachGlass';

const MAX_PROFILE_IMAGE_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_PROFILE_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function isAthleteRole(role: string) {
  return role.trim().toLowerCase() === 'athlete';
}

// D5 resting HR / LTHR are only edited once the server returns them (after the D5 deploy), so an
// older server never receives fields it would silently drop.
function supportsHeartRateTraining(profile: MyProfileDto | null) {
  return Boolean(profile && ('restingHr' in profile || 'lthr' in profile));
}

function parseOptionalInteger(value: string, label: string) {
  const normalized = value.trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(t('{label} must be a non-negative whole number.', { label: t(label) }));
  }
  return parsed;
}

// Where each training anchor shows its status on the form.
const METRIC_FORM_FIELD = {
  thresholdPaceSeconds: 'basePace',
  maxHr: 'maxHr',
  restingHr: 'restingHr',
  lthr: 'lthr',
} as const satisfies Record<AthleteMetricKey, string>;

/**
 * How the training anchors save. `proposals`: the server has the metrics endpoints, so an edit
 * goes to the coach for approval. `legacy`: an older server, so they still save with the profile.
 */
type MetricsState = { mode: 'unknown' } | { mode: 'legacy' } | { mode: 'proposals'; data: AthleteMetricsDto | null };

function toAbsoluteUrl(rawUrl: string) {
  const normalized = rawUrl.trim();
  if (!normalized) return '';
  if (/^https?:\/\//i.test(normalized) || normalized.startsWith('data:image/')) return normalized;
  return buildApiUrl(normalized);
}

function parseOrDefault<T>(parse: () => T, fallback: T) {
  try {
    return parse();
  } catch {
    return fallback;
  }
}

// Values as loaded, used as the baseline for detecting what the user changed.
function parseLoadedTimes(
  form: { basePace: string; maxHr: string; restingHr: string; lthr: string; pb5k: string; pb10k: string; pbHalf: string; pbMarathon: string; goalTargetTime: string },
  heartRateTraining: boolean,
): ProfileParsedValues {
  return {
    base10kPaceSeconds: parseOrDefault(() => parseOptionalProfileTime(form.basePace, 'mm:ss'), null),
    maxHr: parseOrDefault(() => parseOptionalInteger(form.maxHr, tk('Max HR')), null),
    ...(heartRateTraining ? {
      restingHr: parseOrDefault(() => parseOptionalInteger(form.restingHr, tk('Resting HR')), null),
      lthr: parseOrDefault(() => parseOptionalInteger(form.lthr, tk('LTHR')), null),
    } : {}),
    pb5k: parseOrDefault(() => parseOptionalProfileTime(form.pb5k, 'mm:ss'), null),
    pb10k: parseOrDefault(() => parseOptionalProfileTime(form.pb10k, 'mm:ss'), null),
    pbHalf: parseOrDefault(() => parseOptionalProfileTime(form.pbHalf, 'h:mm:ss'), null),
    pbMarathon: parseOrDefault(() => parseOptionalProfileTime(form.pbMarathon, 'h:mm:ss'), null),
    goalTargetTime: parseOrDefault(() => validateOptionalTargetTime(form.goalTargetTime), form.goalTargetTime.trim()),
  };
}

type ProfileFormValues = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  workplaceName: string;
  profileImageUrl: string;
  dateOfBirth: string;
  basePace: string;
  maxHr: string;
  restingHr: string;
  lthr: string;
  pb5k: string;
  pb10k: string;
  pbHalf: string;
  pbMarathon: string;
  pb5kDate: string;
  pb10kDate: string;
  pbHalfDate: string;
  pbMarathonDate: string;
  goalName: string;
  goalDate: string;
  goalTargetTime: string;
};

export function Profile() {
  const { refresh, authContext } = useSession();
  const [profile, setProfile] = useState<MyProfileDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [basePaceError, setBasePaceError] = useState('');
  const [personalBestErrors, setPersonalBestErrors] = useState<Record<string, string>>({});
  const [targetTimeError, setTargetTimeError] = useState('');
  const [heartRateErrors, setHeartRateErrors] = useState<Partial<Record<HeartRateField, string>>>({});
  const [baselinePayload, setBaselinePayload] = useState<EditableProfilePayload | null>(null);
  // null = hidden (not an athlete, or the endpoint is not available yet).
  const [goalDialogOpen, setGoalDialogOpen] = useState(false);
  const [goalsReload, setGoalsReload] = useState(0);
  const [training, setTraining] = useState<TrainingProfileState | null>(null);
  const [metrics, setMetrics] = useState<MetricsState>({ mode: 'unknown' });
  const [form, setForm] = useState<ProfileFormValues>({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    address: '',
    workplaceName: '',
    profileImageUrl: '',
    dateOfBirth: '',
    basePace: '',
    maxHr: '',
    restingHr: '',
    lthr: '',
    pb5k: '',
    pb10k: '',
    pbHalf: '',
    pbMarathon: '',
    pb5kDate: '',
    pb10kDate: '',
    pbHalfDate: '',
    pbMarathonDate: '',
    goalName: '',
    goalDate: '',
    goalTargetTime: '',
  });
  // The form as last loaded or saved; the unsaved-changes bar compares against it.
  const [baselineForm, setBaselineForm] = useState<ProfileFormValues | null>(null);

  const hydrateFromProfile = (current: MyProfileDto) => {
    setProfile(current);
    const heartRateTraining = supportsHeartRateTraining(current);
    const loadedForm: ProfileFormValues = {
      firstName: current.firstName || '',
      lastName: current.lastName || '',
      email: current.email || '',
      phone: current.phone || '',
      address: current.address || '',
      workplaceName: current.workplaceName || '',
      profileImageUrl: toAbsoluteUrl(current.profileImageUrl || ''),
      dateOfBirth: current.dateOfBirth || '',
      basePace: formatProfileTime(current.base10kPaceSeconds, 'mm:ss'),
      maxHr: current.maxHr == null ? '' : String(current.maxHr),
      restingHr: current.restingHr == null ? '' : String(current.restingHr),
      lthr: current.lthr == null ? '' : String(current.lthr),
      pb5k: formatProfileTime(current.personalBests.fiveKm, 'mm:ss'),
      pb10k: formatProfileTime(current.personalBests.tenKm, 'mm:ss'),
      pbHalf: formatProfileTime(current.personalBests.halfMarathon, 'h:mm:ss'),
      pbMarathon: formatProfileTime(current.personalBests.marathon, 'h:mm:ss'),
      pb5kDate: current.personalRecords?.fiveKm?.date || '',
      pb10kDate: current.personalRecords?.tenKm?.date || '',
      pbHalfDate: current.personalRecords?.halfMarathon?.date || '',
      pbMarathonDate: current.personalRecords?.marathon?.date || '',
      goalName: current.goalName || '',
      goalDate: current.goalDate || '',
      goalTargetTime: current.goalTargetTime || '',
    };
    setForm(loadedForm);
    setBaselineForm(loadedForm);
    setBaselinePayload(buildEditableProfilePayload({
      values: loadedForm,
      parsed: parseLoadedTimes(loadedForm, heartRateTraining),
      profileImageUrl: loadedForm.profileImageUrl,
      athleteMode: isAthleteRole(current.role || ''),
      personalRecords: current.personalRecords,
    }));
  };

  const athleteMode = isAthleteRole(profile?.role || '');
  const heartRateTraining = athleteMode && supportsHeartRateTraining(profile);

  const loadTraining = async () => {
    setTraining((current) => (current?.status === 'ready' ? current : { status: 'loading' }));
    try {
      const data = await fetchMyTrainingProfile();
      setTraining({ status: 'ready', data });
    } catch (err) {
      setTraining(isTrainingProfileUnavailable(err)
        ? null
        : { status: 'error', message: t('Training zones could not be loaded right now. Try again later.') });
    }
  };

  const loadMetrics = async () => {
    try {
      const data = await fetchMyMetrics();
      setMetrics({ mode: 'proposals', data });
    } catch (err) {
      // Any other failure keeps edits on the approval path; only an older server saves them directly.
      setMetrics(isEndpointUnavailable(err) ? { mode: 'legacy' } : { mode: 'proposals', data: null });
    }
  };

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const current = await fetchMyProfile();
        hydrateFromProfile(current);
        if (isAthleteRole(current.role || '')) {
          void loadTraining();
          void loadMetrics();
        }
      } catch (err) {
        setError(toApiError(err).message);
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, []);

  const setField = (key: keyof ProfileFormValues, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const dirty = isFormDirty(baselineForm, form, selectedImageFile != null);
  const leaveGuard = useUnsavedChangesGuard(dirty && !saving);

  const discardChanges = () => {
    if (baselineForm) setForm(baselineForm);
    setSelectedImageFile(null);
    setError('');
    setSuccess('');
    setBasePaceError('');
    setPersonalBestErrors({});
    setTargetTimeError('');
    setHeartRateErrors({});
  };

  const basePaceOptions = useMemo(() => {
    const options = new Set<number>();
    for (let seconds = 180; seconds <= 420; seconds += 5) {
      options.add(seconds);
    }
    const currentSeconds = Number(form.basePace);
    if (form.basePace.trim() && Number.isInteger(currentSeconds) && currentSeconds > 0) {
      options.add(currentSeconds);
    }
    return [...options].sort((a, b) => a - b);
  }, [form.basePace]);

  const editorValues: AthleteProfileEditorValues = {
    firstName: form.firstName,
    lastName: form.lastName,
    email: form.email,
    phone: form.phone,
    address: form.address,
    workplaceName: form.workplaceName,
    profileImageUrl: form.profileImageUrl,
    dateOfBirth: form.dateOfBirth,
    basePace: form.basePace,
    maxHr: form.maxHr,
    restingHr: form.restingHr,
    lthr: form.lthr,
    pb5k: form.pb5k,
    pb10k: form.pb10k,
    pbHalf: form.pbHalf,
    pbMarathon: form.pbMarathon,
    pb5kDate: form.pb5kDate,
    pb10kDate: form.pb10kDate,
    pbHalfDate: form.pbHalfDate,
    pbMarathonDate: form.pbMarathonDate,
    goalName: form.goalName,
    goalDate: form.goalDate,
    goalTargetTime: form.goalTargetTime,
  };

  const handleImageSelect = async (file?: File) => {
    if (!file) return;
    if (!ALLOWED_PROFILE_IMAGE_TYPES.has(file.type)) {
      setError(t('Please choose a JPEG, PNG, or WEBP image.'));
      return;
    }
    if (file.size > MAX_PROFILE_IMAGE_SIZE_BYTES) {
      setError(t('Profile images must be 2MB or smaller.'));
      return;
    }

    const preview = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error(t('Could not read selected image.')));
      reader.readAsDataURL(file);
    });

    setSelectedImageFile(file);
    setField('profileImageUrl', preview);
    setError('');
  };

  const uploadImageIfNeeded = async () => {
    return uploadProfileImageIfNeeded(
      selectedImageFile,
      form.profileImageUrl,
      createMyProfileImageUploadUrl,
      (uploadUrl) => fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': selectedImageFile?.type || '' },
        body: selectedImageFile,
      }),
    );
  };

  const submit = async () => {
    try {
      setSaving(true);
      setError('');
      setSuccess('');

      const normalizedEmail = form.email.trim().toLowerCase();
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new Error(t('Please enter a valid email address.'));
      }

      setBasePaceError('');
      setPersonalBestErrors({});
      setTargetTimeError('');
      setHeartRateErrors({});
      const nextPbErrors: Record<string, string> = {};
      let base10kPaceSeconds: number | null = null;
      let pb5k: number | null = null;
      let pb10k: number | null = null;
      let pbHalf: number | null = null;
      let pbMarathon: number | null = null;
      let goalTargetTime = form.goalTargetTime.trim();
      let targetTimeInvalid = false;

      try { base10kPaceSeconds = parseOptionalProfileTime(form.basePace, 'mm:ss'); } catch { setBasePaceError(t('Use mm:ss per km, for example 05:30.')); }
      try { pb5k = parseOptionalProfileTime(form.pb5k, 'mm:ss'); } catch (err) { nextPbErrors.pb5k = err instanceof Error && err.message === 'zero_time' ? t('0 is not a valid race time.') : t('Use mm:ss, for example 26:32.'); }
      try { pb10k = parseOptionalProfileTime(form.pb10k, 'mm:ss'); } catch (err) { nextPbErrors.pb10k = err instanceof Error && err.message === 'zero_time' ? t('0 is not a valid race time.') : t('Use mm:ss, for example 54:28.'); }
      try { pbHalf = parseOptionalProfileTime(form.pbHalf, 'h:mm:ss'); } catch (err) { nextPbErrors.pbHalf = err instanceof Error && err.message === 'zero_time' ? t('0 is not a valid race time.') : t('Use h:mm:ss, for example 2:05:56.'); }
      try { pbMarathon = parseOptionalProfileTime(form.pbMarathon, 'h:mm:ss'); } catch (err) { nextPbErrors.pbMarathon = err instanceof Error && err.message === 'zero_time' ? t('0 is not a valid race time.') : t('Use h:mm:ss, for example 4:30:00.'); }
      try { goalTargetTime = validateOptionalTargetTime(form.goalTargetTime); } catch { targetTimeInvalid = true; setTargetTimeError(t('Use h:mm:ss or mm:ss, for example 1:55:00.')); }

      if (Object.keys(nextPbErrors).length > 0) setPersonalBestErrors(nextPbErrors);
      const hasTimeErrors = Boolean(
        (form.basePace.trim() && base10kPaceSeconds == null)
        || Object.keys(nextPbErrors).length
        || targetTimeInvalid,
      );
      if (hasTimeErrors) return;

      // Resting HR / LTHR follow the server rules (ranges and resting < LTHR < max).
      const heartRate = heartRateTraining
        ? validateHeartRateInputs({ maxHr: form.maxHr, restingHr: form.restingHr, lthr: form.lthr })
        : null;
      if (heartRate && hasHeartRateErrors(heartRate)) {
        setHeartRateErrors(heartRate.errors);
        return;
      }

      // The training anchors need the coach's approval once the server supports it; check them
      // against the server ranges before anything is uploaded or saved.
      const viaCoach = athleteMode && metrics.mode === 'proposals';
      const parsedMaxHr = athleteMode ? parseOptionalInteger(form.maxHr, tk('Max HR')) : null;
      if (viaCoach) {
        const coreDraft = {
          base10kPaceSeconds,
          maxHr: parsedMaxHr,
          ...(heartRate ? { restingHr: heartRate.values.restingHr, lthr: heartRate.values.lthr } : {}),
        };
        const changedCore = Object.fromEntries(Object.entries(coreDraft)
          .filter(([key, value]) => (baselinePayload?.[key as keyof EditableProfilePayload] ?? null) !== value));
        const draft = splitCoreMetricChanges(changedCore);
        const nextHrErrors: Partial<Record<HeartRateField, string>> = {};
        let paceError = '';
        for (const metric of draft.cleared) {
          const message = t('Only your coach can clear this value.');
          if (metric === 'thresholdPaceSeconds') paceError = message;
          else nextHrErrors[metric] = message;
        }
        for (const edit of draft.edits) {
          const message = metricRangeError(edit.metric, edit.value);
          if (!message) continue;
          if (edit.metric === 'thresholdPaceSeconds') paceError = message;
          else nextHrErrors[edit.metric] = message;
        }
        if (paceError || Object.keys(nextHrErrors).length) {
          setBasePaceError(paceError);
          setHeartRateErrors(nextHrErrors);
          return;
        }
      }

      const profileImageUrl = await uploadImageIfNeeded();
      // Send only what the user changed; the server keeps every field that is omitted.
      const changes = changedProfileFields(baselinePayload, buildEditableProfilePayload({
        values: form,
        parsed: {
          base10kPaceSeconds,
          maxHr: parsedMaxHr,
          ...(heartRate ? { restingHr: heartRate.values.restingHr, lthr: heartRate.values.lthr } : {}),
          pb5k,
          pb10k,
          pbHalf,
          pbMarathon,
          goalTargetTime,
        },
        profileImageUrl,
        athleteMode,
        personalRecords: profile?.personalRecords,
      }));
      const split = viaCoach ? splitCoreMetricChanges(changes) : null;
      const directChanges = split ? split.rest : changes;
      const hasDirectChanges = Object.keys(directChanges).length > 0;
      let updated: MyProfileDto;
      let updatedGoal: Awaited<ReturnType<typeof updateMyGoal>> | null;
      try {
        if (hasDirectChanges || !profile) updated = await updateMyProfile(directChanges);
        else updated = profile;
        updatedGoal = athleteMode && hasGoalChanges(changes)
          ? await updateMyGoal({
            goalName: form.goalName.trim(),
            goalDate: form.goalDate.trim(),
            goalTargetTime,
          })
          : null;
      } catch (err) {
        throw new ProfileSaveFailure('profile_save_failed', toApiError(err).message);
      }

      hydrateFromProfile({
        ...updated,
        goalName: updatedGoal?.goalName ?? updated.goalName,
        goalDate: updatedGoal?.goalDate ?? updated.goalDate,
        goalTargetTime: updatedGoal?.goalTargetTime ?? updated.goalTargetTime,
      });
      setSelectedImageFile(null);

      // One proposal per anchor; the profile keeps its value until the coach approves.
      const failed: string[] = [];
      let proposalError = '';
      for (const edit of split?.edits ?? []) {
        try {
          await proposeMyMetric(edit.metric, edit.value);
        } catch (err) {
          failed.push(metricLabel(edit.metric));
          proposalError = toApiError(err).message;
        }
      }
      if (split?.edits.length) void loadMetrics();

      await refresh();
      if (athleteMode && training && hasDirectChanges) void loadTraining();
      const sent = (split?.edits.length ?? 0) - failed.length;
      const recordSent = athleteMode && 'personalRecords' in directChanges && Object.values(personalRecordStatuses(updated.personalRecords)).includes('pending');
      if (failed.length) {
        setError(t("Couldn't send {fields} to your coach. {message}", { fields: failed.join(', '), message: proposalError || t('Check your connection and try again.') }));
      }
      if (recordSent) {
        setSuccess(`${t('Profile updated.')} ${t('Your personal record was sent to your coach for approval. Your training paces will update once it is approved.')}`);
      } else if (sent > 0) {
        setSuccess(hasDirectChanges
          ? `${t('Profile updated.')} ${t('Your changes to the training values went to your coach for approval.')}`
          : t('Your changes to the training values went to your coach for approval.'));
      } else if (!failed.length || hasDirectChanges) {
        setSuccess(t('Profile updated.'));
      }
    } catch (err) {
      setError(err instanceof ProfileSaveFailure ? err.message : toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const removeImage = async () => {
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      const updated = await removeMyProfileImage();
      hydrateFromProfile(updated);
      setSelectedImageFile(null);
      await refresh();
      setSuccess(t('Profile image removed.'));
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingState />;
  }

  const sessionName = authContext?.user?.fullName?.trim() || authContext?.user?.displayName?.trim() || '';
  const displayName = profile
    ? `${form.firstName} ${form.lastName}`.trim() || form.email
    : sessionName || authContext?.user?.email || t('User');
  const displayEmail = profile ? form.email : authContext?.user?.email || '';
  const roleLabel = profile
    ? formatUserRole(profile.role, '-')
    : resolveCoachOwnerRoleLabel(authContext, '/settings') || formatUserRole(authContext?.role);
  const avatarUrl = profile ? form.profileImageUrl : authContext?.user?.profileImageUrl || '';
  const pendingMetrics = metrics.mode === 'proposals' && metrics.data ? pendingByMetric(metrics.data.pending ?? []) : {};
  const trainingFieldNotes: Partial<Record<(typeof METRIC_FORM_FIELD)[AthleteMetricKey], string>> = {};
  for (const [metric, proposal] of Object.entries(pendingMetrics) as [AthleteMetricKey, (typeof pendingMetrics)[AthleteMetricKey]][]) {
    if (!proposal) continue;
    trainingFieldNotes[METRIC_FORM_FIELD[metric]] = t('Waiting for your coach: {value}', { value: formatMetricValue(metric, proposal.proposedValue) });
  }
  const fieldErrors = {
    ...(targetTimeError ? { goalTargetTime: targetTimeError } : {}),
    ...heartRateErrors,
  };

  return (
    <div className={`flex w-full min-w-0 flex-col gap-5 px-4 pt-safe pt-6 lg:px-0 lg:pt-0 ${dirty ? 'pb-40 lg:pb-28' : 'pb-24 lg:pb-0'}`}>
      <PageHeader
        leading={<PageBackNavigation fallback={{ to: '/settings', label: t('Settings') }} />}
        title={t('Profile')}
        subtitle={[roleLabel, displayEmail].filter(Boolean).join(' · ')}
      />

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-start">
        {/* Identity and quick stats. Account settings live on /settings. */}
        <div className="flex min-w-0 flex-col gap-4">
          <CollapsibleCard cardId="profile-identity" storageId="profile.identity" title={displayName} defaultOpen className="items-stretch text-center">
            <div className="flex min-w-0 flex-col items-center gap-3">
            <GlassAvatar
              name={displayName}
              email={displayEmail}
              imageUrl={avatarUrl}
              size="lg"
              className="h-24 w-24 text-[30px] lg:h-[104px] lg:w-[104px]"
            />
            <div className="flex min-w-0 max-w-full flex-col gap-1">
              {displayEmail ? <p className="g-small g-muted m-0 break-all">{displayEmail}</p> : null}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <ToneBadge tone="neutral">{roleLabel}</ToneBadge>
              {athleteMode && form.goalName.trim() ? <ToneBadge tone="planned">{form.goalName.trim()}</ToneBadge> : null}
              {athleteMode && profile?.age != null ? <ToneBadge tone="neutral" plain>{t('Age {age}', { age: profile.age })}</ToneBadge> : null}
            </div>

            {profile ? (
              <div className="flex flex-col items-center gap-2">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <label className="g-btn g-btn-sm cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--g-accent)]">
                    <Camera aria-hidden="true" />
                    {t('Change photo')}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={saving}
                      onChange={(event) => {
                        void handleImageSelect(event.target.files?.[0]);
                        event.currentTarget.value = '';
                      }}
                    />
                  </label>
                  {form.profileImageUrl ? (
                    <button type="button" className="g-btn g-btn-sm" disabled={saving} onClick={() => void removeImage()}>
                      <X aria-hidden="true" />
                      {t('Remove photo')}
                    </button>
                  ) : null}
                </div>
                <p className="g-small g-muted m-0">{t('JPEG, PNG, or WEBP only. Maximum size: 2MB.')}</p>
              </div>
            ) : null}
            </div>
          </CollapsibleCard>

          {athleteMode ? (
            <div className="grid grid-cols-2 gap-3" aria-label={t('Training summary')}>
              <StatTile label={t('Goal')} value={form.goalTargetTime.trim() || '—'} size="sm" className="items-center text-center" />
              <StatTile label={t('Max HR')} value={form.maxHr.trim() || '—'} size="sm" className="items-center text-center" />
            </div>
          ) : null}
        </div>

        {/* Training zones and the profile form */}
        <div className="flex min-w-0 flex-col gap-4">
          {athleteMode ? (
            <GoalsTimelineCard
              source={{ role: 'athlete' }}
              reloadKey={goalsReload}
              action={<button type="button" className="g-btn g-btn-sm" onClick={() => setGoalDialogOpen(true)}>{t('Add goal')}</button>}
            />
          ) : null}
          {athleteMode ? (
            <CalendarEventDialog
              open={goalDialogOpen}
              onOpenChange={setGoalDialogOpen}
              mode="athlete"
              event={null}
              initialDate={toLocalIsoDay()}
              onSaved={() => setGoalsReload((value) => value + 1)}
              onDeleted={() => setGoalsReload((value) => value + 1)}
            />
          ) : null}
          {athleteMode && training ? <TrainingProfileSection state={training} collapsible /> : null}

          {profile ? (
            <form
              id="profile-form"
              className="flex min-w-0 flex-col gap-4"
              aria-labelledby="profile-details-title"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <h2 id="profile-details-title" className="g-label m-0">{t('Profile details')}</h2>
              <AthleteProfileEditorSections
                values={editorValues}
                onFieldChange={setField}
                onImageSelect={(file) => void handleImageSelect(file)}
                onRemoveImage={() => void removeImage()}
                basePaceOptions={basePaceOptions}
                basePaceInputMode="text"
                basePacePlaceholder="05:30"
                showAthleteFields={athleteMode}
                showDateOfBirth={athleteMode}
                showAddress
                showWorkplace={athleteMode}
                showGoalFields={athleteMode}
                showPersonalRecordDates={athleteMode}
                personalRecordStatuses={athleteMode ? personalRecordStatuses(profile?.personalRecords) : undefined}
                showHeartRateTrainingFields={heartRateTraining}
                showImageSection={false}
                showDisplayNamePreview={false}
                surface="glass"
                collapsibleCards
                emailNote={athleteMode ? t('This email must be the same email connected to Garmin.') : undefined}
                basePaceNote={athleteMode ? `${t('The pace you can hold for about 60 minutes at a controlled effort.')} ${t('Use mm:ss per km, for example 05:30.')}` : undefined}
                runningDetailsNote={athleteMode && metrics.mode === 'proposals' ? t('Changes to the threshold pace and heart rate go to your coach for approval.') : undefined}
                trainingFieldNotes={Object.keys(trainingFieldNotes).length ? trainingFieldNotes : undefined}
                basePaceError={basePaceError}
                personalBestErrors={personalBestErrors}
                fieldErrors={Object.keys(fieldErrors).length ? fieldErrors : undefined}
                imageNote={t('JPEG, PNG, or WEBP only. Maximum size: 2MB.')}
                saving={saving}
              />

              <div aria-live="polite" className="flex flex-col gap-3">
                {error ? (
                  <p role="alert" className="m-0 rounded-g-md border border-[rgba(255,122,92,0.35)] bg-[rgba(255,122,92,0.08)] p-3.5 text-sm text-[var(--g-negative)]">{error}</p>
                ) : null}
                {success ? (
                  <p role="status" className="m-0 rounded-g-md border border-[rgba(227,160,255,0.3)] bg-[rgba(227,160,255,0.08)] p-3.5 text-sm text-g-accent">{success}</p>
                ) : null}
              </div>

              <button type="submit" disabled={saving} className="g-btn g-btn-accent g-btn-block h-12 lg:w-auto lg:self-end lg:px-8">
                {saving ? (
                  <>
                    <Loader2 className="animate-spin" aria-hidden="true" />
                    {t('Saving...')}
                  </>
                ) : t('Save profile')}
              </button>
            </form>
          ) : error ? (
            <p role="alert" className="m-0 rounded-g-md border border-[rgba(255,122,92,0.35)] bg-[rgba(255,122,92,0.08)] p-3.5 text-sm text-[var(--g-negative)]">{error}</p>
          ) : null}
        </div>
      </div>

      <UnsavedChangesBar dirty={dirty} saving={saving} formId="profile-form" onDiscard={discardChanges} />
      {leaveGuard}
    </div>
  );
}
