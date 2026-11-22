import { useEffect, useMemo, useState } from 'react';
import { Camera, Loader2, X } from 'lucide-react';
import { GlassAvatar, SheetFooterStatus } from '../glass';
import { HeartRows, RunningRows } from './ProfileEditorRows';
import { AthleteProfileEditorSections, type AthleteProfileEditorValues, type EditorSection } from '../profile/AthleteProfileEditorSections';
import { useUnsavedChangesGuard } from '../profile/UnsavedChanges';
import { isFormDirty } from '../profile/unsavedChangesState';
import { GenderField } from './GenderField';
import { createMyProfileImageUploadUrl, removeMyProfileImage, updateMyProfile } from '../../api/runcompare';
import { fetchMyMetrics, proposeMyMetric, type AthleteMetricKey, type AthleteMetricsDto } from '../../api/athlete-metrics';
import { buildApiUrl, toApiError } from '../../api/client';
import { useSession } from '../../session-provider';
import type { Gender, MyProfileDto } from '../../api/contracts';
import { ProfileImageCropper } from './ProfileImageCropper';
import type { CroppedProfileImage } from './ProfileImageCropper';
import { PROFILE_IMAGE_ACCEPT, validatePickedImage } from '../../utils/profileImage';
import { ProfileSaveFailure, uploadProfileImageIfNeeded } from '../../utils/profileSave';
import { formatProfileTime, parseOptionalProfileTime } from '../../utils/profileTimeValidation';
import {
  buildEditableProfilePayload,
  changedProfileFields,
  type EditableProfilePayload,
  type ProfileParsedValues,
} from '../../utils/profileUpdatePayload';
import { t, tk } from '../../i18n/i18n.ts';
import { hasHeartRateErrors, validateHeartRateInputs, type HeartRateField } from '../../utils/trainingProfile';
import { personalRecordStatuses, formatMetricValue, metricLabel, metricRangeError, pendingByMetric, splitCoreMetricChanges } from '../../utils/athleteMetrics';
import { isEndpointUnavailable } from '../../utils/coachGlass';
import { normalizeGender } from '../../utils/me';
import { changeCountLabel, countChangedFields } from '../../utils/editSheets.ts';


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
  pb15k: string;
  pbHalf: string;
  pbMarathon: string;
  pb5kDate: string;
  pb10kDate: string;
  pb15kDate: string;
  pbHalfDate: string;
  pbMarathonDate: string;
  goalName: string;
  goalDate: string;
  goalTargetTime: string;
  gender: Gender;
};

// Values as loaded, used as the baseline for detecting what the user changed.
function parseLoadedTimes(form: ProfileFormValues, heartRateTraining: boolean): ProfileParsedValues {
  return {
    base10kPaceSeconds: parseOrDefault(() => parseOptionalProfileTime(form.basePace, 'mm:ss'), null),
    maxHr: parseOrDefault(() => parseOptionalInteger(form.maxHr, tk('Max HR')), null),
    ...(heartRateTraining ? {
      restingHr: parseOrDefault(() => parseOptionalInteger(form.restingHr, tk('Resting HR')), null),
      lthr: parseOrDefault(() => parseOptionalInteger(form.lthr, tk('LTHR')), null),
    } : {}),
    pb5k: parseOrDefault(() => parseOptionalProfileTime(form.pb5k, 'mm:ss'), null),
    pb10k: parseOrDefault(() => parseOptionalProfileTime(form.pb10k, 'mm:ss'), null),
    pb15k: parseOrDefault(() => parseOptionalProfileTime(form.pb15k, 'h:mm:ss'), null),
    pbHalf: parseOrDefault(() => parseOptionalProfileTime(form.pbHalf, 'h:mm:ss'), null),
    pbMarathon: parseOrDefault(() => parseOptionalProfileTime(form.pbMarathon, 'h:mm:ss'), null),
    // The single-goal form is gone from this screen (goals are a timeline now): the stored value passes through untouched.
    goalTargetTime: form.goalTargetTime.trim(),
  };
}

export type ProfileEditorScope = 'identity' | 'running' | 'heart';

const SCOPE_SECTIONS: Record<ProfileEditorScope, ReadonlyArray<EditorSection>> = {
  identity: ['personal'],
  running: ['running', 'bests'],
  heart: ['running'],
};

// The fields each sheet edits, for the change counter in the footer.
const SCOPE_FIELDS: Record<ProfileEditorScope, ReadonlyArray<keyof ProfileFormValues>> = {
  identity: ['firstName', 'lastName', 'email', 'phone', 'address', 'workplaceName', 'dateOfBirth', 'gender', 'profileImageUrl'],
  running: ['basePace', 'pb5k', 'pb10k', 'pb15k', 'pbHalf', 'pbMarathon', 'pb5kDate', 'pb10kDate', 'pb15kDate', 'pbHalfDate', 'pbMarathonDate'],
  heart: ['maxHr', 'restingHr', 'lthr'],
};

export type ProfileEditorProps = {
  /** The profile as loaded; the editor edits a copy and reports the saved one. */
  profile: MyProfileDto;
  /** identity: photo, personal details, gender. running: threshold pace and personal bests. heart: max, resting and threshold HR. */
  scope: ProfileEditorScope;
  /** After a successful save. `notice` is the sentence to show on the screen (may mention the coach's approval). */
  onSaved: (profile: MyProfileDto, notice: string) => void;
  /** The profile changed without closing the editor (photo removed, or a value did not reach the coach). */
  onProfileUpdated?: (profile: MyProfileDto) => void;
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
};

function formFromProfile(current: MyProfileDto): ProfileFormValues {
  return {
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
    pb15k: formatProfileTime(current.personalBests.fifteenKm, 'h:mm:ss'),
    pbHalf: formatProfileTime(current.personalBests.halfMarathon, 'h:mm:ss'),
    pbMarathon: formatProfileTime(current.personalBests.marathon, 'h:mm:ss'),
    pb5kDate: current.personalRecords?.fiveKm?.date || '',
    pb10kDate: current.personalRecords?.tenKm?.date || '',
    pb15kDate: current.personalRecords?.fifteenKm?.date || '',
    pbHalfDate: current.personalRecords?.halfMarathon?.date || '',
    pbMarathonDate: current.personalRecords?.marathon?.date || '',
    goalName: current.goalName || '',
    goalDate: current.goalDate || '',
    goalTargetTime: current.goalTargetTime || '',
    gender: normalizeGender(current.gender),
  };
}

/**
 * The profile form of the "You" screen, opened in a sheet. The screen shows the values; this edits them.
 * Save sends only what changed. The training anchors (threshold pace, heart rate) and personal records go to
 * the coach for approval when the server supports it; everything else saves at once.
 */
export function ProfileEditor({ profile: initialProfile, scope, onSaved, onProfileUpdated, onCancel, onDirtyChange }: ProfileEditorProps) {
  const { refresh } = useSession();
  const [profile, setProfile] = useState<MyProfileDto>(initialProfile);
  const [saving, setSaving] = useState(false);
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [basePaceError, setBasePaceError] = useState('');
  const [personalBestErrors, setPersonalBestErrors] = useState<Record<string, string>>({});
  const [heartRateErrors, setHeartRateErrors] = useState<Partial<Record<HeartRateField, string>>>({});
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [metrics, setMetrics] = useState<MetricsState>({ mode: 'unknown' });
  const [form, setForm] = useState<ProfileFormValues>(() => formFromProfile(initialProfile));
  // The form as last loaded or saved; the dirty check compares against it.
  const [baselineForm, setBaselineForm] = useState<ProfileFormValues | null>(() => formFromProfile(initialProfile));
  const [baselinePayload, setBaselinePayload] = useState<EditableProfilePayload | null>(() => {
    const loaded = formFromProfile(initialProfile);
    return buildEditableProfilePayload({
      values: loaded,
      parsed: parseLoadedTimes(loaded, supportsHeartRateTraining(initialProfile)),
      profileImageUrl: loaded.profileImageUrl,
      athleteMode: isAthleteRole(initialProfile.role || ''),
      personalRecords: initialProfile.personalRecords,
    });
  });

  const athleteMode = isAthleteRole(profile.role || '');
  const heartRateTraining = athleteMode && supportsHeartRateTraining(profile);

  const hydrateFromProfile = (current: MyProfileDto) => {
    setProfile(current);
    const loadedForm = formFromProfile(current);
    setForm(loadedForm);
    setBaselineForm(loadedForm);
    setBaselinePayload(buildEditableProfilePayload({
      values: loadedForm,
      parsed: parseLoadedTimes(loadedForm, supportsHeartRateTraining(current)),
      profileImageUrl: loadedForm.profileImageUrl,
      athleteMode: isAthleteRole(current.role || ''),
      personalRecords: current.personalRecords,
    }));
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
    if (isAthleteRole(initialProfile.role || '')) void loadMetrics();
    // Once per opening: the sheet mounts a fresh editor each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setField = (key: keyof ProfileFormValues, value: string) => {
    setForm((current) => ({ ...current, [key]: value }) as ProfileFormValues);
  };

  const dirty = isFormDirty(baselineForm, form, selectedImageFile != null);
  const leaveGuard = useUnsavedChangesGuard(dirty && !saving);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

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
    pb15k: form.pb15k,
    pbHalf: form.pbHalf,
    pbMarathon: form.pbMarathon,
    pb5kDate: form.pb5kDate,
    pb10kDate: form.pb10kDate,
    pb15kDate: form.pb15kDate,
    pbHalfDate: form.pbHalfDate,
    pbMarathonDate: form.pbMarathonDate,
    goalName: form.goalName,
    goalDate: form.goalDate,
    goalTargetTime: form.goalTargetTime,
  };

  // Picking a photo opens the crop sheet; only the cropped square (a small JPEG) is ever uploaded.
  const handleImageSelect = (file?: File) => {
    if (!file) return;
    const problem = validatePickedImage(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setPendingCropFile(file);
  };

  const handleCropConfirmed = ({ file, previewUrl }: CroppedProfileImage) => {
    setPendingCropFile(null);
    setSelectedImageFile(file);
    setField('profileImageUrl', previewUrl);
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

      const normalizedEmail = form.email.trim().toLowerCase();
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new Error(t('Please enter a valid email address.'));
      }

      setBasePaceError('');
      setPersonalBestErrors({});
      setHeartRateErrors({});
      const nextPbErrors: Record<string, string> = {};
      let base10kPaceSeconds: number | null = null;
      let pb5k: number | null = null;
      let pb10k: number | null = null;
      let pb15k: number | null = null;
      let pbHalf: number | null = null;
      let pbMarathon: number | null = null;
      const goalTargetTime = form.goalTargetTime.trim();

      try { base10kPaceSeconds = parseOptionalProfileTime(form.basePace, 'mm:ss'); } catch { setBasePaceError(t('Use mm:ss per km, for example 05:30.')); }
      try { pb5k = parseOptionalProfileTime(form.pb5k, 'mm:ss'); } catch (err) { nextPbErrors.pb5k = err instanceof Error && err.message === 'zero_time' ? t('0 is not a valid race time.') : t('Use mm:ss, for example 26:32.'); }
      try { pb10k = parseOptionalProfileTime(form.pb10k, 'mm:ss'); } catch (err) { nextPbErrors.pb10k = err instanceof Error && err.message === 'zero_time' ? t('0 is not a valid race time.') : t('Use mm:ss, for example 54:28.'); }
      try { pb15k = parseOptionalProfileTime(form.pb15k, 'h:mm:ss'); } catch (err) { nextPbErrors.pb15k = err instanceof Error && err.message === 'zero_time' ? t('0 is not a valid race time.') : t('Use h:mm:ss, for example 1:22:10.'); }
      try { pbHalf = parseOptionalProfileTime(form.pbHalf, 'h:mm:ss'); } catch (err) { nextPbErrors.pbHalf = err instanceof Error && err.message === 'zero_time' ? t('0 is not a valid race time.') : t('Use h:mm:ss, for example 2:05:56.'); }
      try { pbMarathon = parseOptionalProfileTime(form.pbMarathon, 'h:mm:ss'); } catch (err) { nextPbErrors.pbMarathon = err instanceof Error && err.message === 'zero_time' ? t('0 is not a valid race time.') : t('Use h:mm:ss, for example 4:30:00.'); }

      if (Object.keys(nextPbErrors).length > 0) setPersonalBestErrors(nextPbErrors);
      const hasTimeErrors = Boolean(
        (form.basePace.trim() && base10kPaceSeconds == null)
        || Object.keys(nextPbErrors).length,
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
          pb15k,
          pbHalf,
          pbMarathon,
          goalTargetTime,
        },
        profileImageUrl,
        athleteMode,
        personalRecords: profile.personalRecords,
      }));
      const split = viaCoach ? splitCoreMetricChanges(changes) : null;
      const directChanges = split ? split.rest : changes;
      const hasDirectChanges = Object.keys(directChanges).length > 0;
      let updated: MyProfileDto;
      try {
        updated = hasDirectChanges ? await updateMyProfile(directChanges) : profile;
      } catch (err) {
        throw new ProfileSaveFailure('profile_save_failed', toApiError(err).message);
      }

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

      await refresh();
      const sent = (split?.edits.length ?? 0) - failed.length;
      const recordSent = athleteMode && 'personalRecords' in directChanges && Object.values(personalRecordStatuses(updated.personalRecords)).includes('pending');
      if (failed.length) {
        // Stay open: the person sees which value did not reach the coach.
        hydrateFromProfile(updated);
        setSelectedImageFile(null);
        onProfileUpdated?.(updated);
        setError(t("Couldn't send {fields} to your coach. {message}", { fields: failed.join(', '), message: proposalError || t('Check your connection and try again.') }));
        return;
      }
      let notice = t('Profile updated.');
      if (recordSent) {
        notice = `${t('Profile updated.')} ${t('Your personal record was sent to your coach for approval. Your training paces will update once it is approved.')}`;
      } else if (sent > 0) {
        notice = hasDirectChanges
          ? `${t('Profile updated.')} ${t('Your changes to the training values went to your coach for approval.')}`
          : t('Your changes to the training values went to your coach for approval.');
      }
      setSelectedImageFile(null);
      setBaselineForm(form);
      onSaved(updated, notice);
    } catch (err) {
      setError(err instanceof ProfileSaveFailure ? err.message : err instanceof Error ? err.message : toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const removeImage = async () => {
    try {
      setSaving(true);
      setError('');
      const updated = await removeMyProfileImage();
      hydrateFromProfile(updated);
      setSelectedImageFile(null);
      onProfileUpdated?.(updated);
      await refresh();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const requestCancel = () => {
    if (dirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onCancel();
  };

  const pendingMetrics = metrics.mode === 'proposals' && metrics.data ? pendingByMetric(metrics.data.pending ?? []) : {};
  const trainingFieldNotes: Partial<Record<(typeof METRIC_FORM_FIELD)[AthleteMetricKey], string>> = {};
  for (const [metric, proposal] of Object.entries(pendingMetrics) as [AthleteMetricKey, (typeof pendingMetrics)[AthleteMetricKey]][]) {
    if (!proposal) continue;
    trainingFieldNotes[METRIC_FORM_FIELD[metric]] = t('Waiting for your coach: {value}', { value: formatMetricValue(metric, proposal.proposedValue) });
  }
  const displayName = `${form.firstName} ${form.lastName}`.trim() || form.email;
  const editsViaCoach = athleteMode && metrics.mode === 'proposals';
  const changeCount = countChangedFields(baselineForm, form, SCOPE_FIELDS[scope]) + (selectedImageFile ? 1 : 0);

  return (
    <form
      id="me-edit-form"
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {scope === 'identity' ? (
        <div className="flex min-w-0 items-center gap-4">
          <GlassAvatar name={displayName} email={form.email} imageUrl={form.profileImageUrl} size="lg" className="h-20 w-20 shrink-0 text-[26px]" />
          <div className="flex min-w-0 flex-col items-start gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="g-btn g-btn-sm cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--g-accent)]">
                <Camera aria-hidden="true" />
                {t('Change photo')}
                <input
                  type="file"
                  accept={PROFILE_IMAGE_ACCEPT}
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
            <p className="g-small g-muted m-0">{t('Choose any photo from your phone. You can crop it next.')}</p>
          </div>
        </div>
      ) : null}

      {scope === 'running' ? (
        <RunningRows
          values={form}
          onChange={(key, value) => setField(key, value)}
          basePaceError={basePaceError}
          personalBestErrors={personalBestErrors}
          basePaceNote={trainingFieldNotes.basePace}
          viaCoach={editsViaCoach}
          showDates={athleteMode}
          statuses={athleteMode ? personalRecordStatuses(profile.personalRecords) : undefined}
          disabled={saving}
        />
      ) : scope === 'heart' ? (
        <HeartRows
          values={form}
          onChange={(key, value) => setField(key, value)}
          full={heartRateTraining}
          errors={heartRateErrors}
          notes={trainingFieldNotes}
          viaCoach={editsViaCoach}
          disabled={saving}
        />
      ) : (
        <AthleteProfileEditorSections
          values={editorValues}
          onFieldChange={(key, value) => setField(key as keyof ProfileFormValues, value)}
          onImageSelect={(file) => void handleImageSelect(file)}
          onRemoveImage={() => void removeImage()}
          basePaceOptions={basePaceOptions}
          basePaceInputMode="text"
          basePacePlaceholder="05:30"
          sections={SCOPE_SECTIONS[scope]}
          flat
          showAthleteFields={athleteMode}
          showDateOfBirth={athleteMode}
          showAddress={athleteMode}
          showWorkplace={athleteMode}
          showGoalFields={false}
          showPersonalRecordDates={athleteMode}
          personalRecordStatuses={athleteMode ? personalRecordStatuses(profile.personalRecords) : undefined}
          showHeartRateTrainingFields={heartRateTraining}
          showImageSection={false}
          showDisplayNamePreview={false}
          emailNote={athleteMode ? t('This email must be the same email connected to Garmin.') : undefined}
          basePaceNote={athleteMode ? `${t('The pace you can hold for about 60 minutes at a controlled effort.')} ${t('Use mm:ss per km, for example 05:30.')}` : undefined}
          personalBestsNote={t('A personal best with its date is the input. Your threshold pace and training paces are worked out from it.')}
          runningDetailsNote={athleteMode && metrics.mode === 'proposals' ? t('Changes to the threshold pace and heart rate go to your coach for approval.') : undefined}
          trainingFieldNotes={Object.keys(trainingFieldNotes).length ? trainingFieldNotes : undefined}
          basePaceError={basePaceError}
          personalBestErrors={personalBestErrors}
          fieldErrors={Object.keys(heartRateErrors).length ? heartRateErrors : undefined}
          imageNote={t('Choose any photo from your phone. You can crop it next.')}
          saving={saving}
          personalExtra={scope === 'identity' && athleteMode ? (
            <div className="sm:col-span-2">
              <GenderField value={form.gender} onChange={(value) => setField('gender', value)} disabled={saving} />
            </div>
          ) : undefined}
        />
      )}

      <div aria-live="polite" className="flex flex-col gap-3">
        {error ? (
          <p role="alert" className="m-0 rounded-g-md border border-[rgba(255,122,92,0.35)] bg-[rgba(255,122,92,0.08)] p-3.5 text-sm text-[var(--g-negative)]">{error}</p>
        ) : null}
        {confirmDiscard ? (
          <p role="status" className="m-0 rounded-g-md border border-g-hair bg-white/[0.05] p-3.5 text-sm text-g-text">
            {t('Your changes are not saved yet. Discard them?')}
          </p>
        ) : null}
      </div>

      <div className="g-sheet-actions">
        {confirmDiscard ? (
          <>
            <button type="button" className="g-btn" onClick={() => setConfirmDiscard(false)}>{t('Keep editing')}</button>
            <button type="button" className="g-btn border-[rgba(255,122,92,0.5)] text-[var(--g-missed)]" onClick={onCancel}>{t('Discard changes')}</button>
          </>
        ) : (
          <>
            <SheetFooterStatus>{changeCountLabel(changeCount)}</SheetFooterStatus>
            <button type="button" className="g-btn" disabled={saving} onClick={requestCancel}>{t('Cancel')}</button>
            <button type="submit" disabled={saving || !dirty} className="g-btn g-btn-accent">
              {saving ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden="true" />
                  {t('Saving...')}
                </>
              ) : t('Save')}
            </button>
          </>
        )}
      </div>
      {leaveGuard}
      <ProfileImageCropper file={pendingCropFile} onCancel={() => setPendingCropFile(null)} onConfirm={handleCropConfirmed} />
    </form>
  );
}
