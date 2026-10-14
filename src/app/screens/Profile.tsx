import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { LoadingState } from '../components/LoadingState';
import { AthleteProfileEditorSections, type AthleteProfileEditorValues } from '../components/profile/AthleteProfileEditorSections';
import { createMyProfileImageUploadUrl, fetchMyProfile, removeMyProfileImage, updateMyGoal, updateMyProfile } from '../api/runcompare';
import { buildApiUrl } from '../api/client';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';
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

const MAX_PROFILE_IMAGE_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_PROFILE_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function isAthleteRole(role: string) {
  return role.trim().toLowerCase() === 'athlete';
}

function parseOptionalInteger(value: string, label: string) {
  const normalized = value.trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${label} must be a non-negative whole number.`);
  }
  return parsed;
}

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
function parseLoadedTimes(form: { basePace: string; maxHr: string; pb5k: string; pb10k: string; pbHalf: string; pbMarathon: string; goalTargetTime: string }): ProfileParsedValues {
  return {
    base10kPaceSeconds: parseOrDefault(() => parseOptionalProfileTime(form.basePace, 'mm:ss'), null),
    maxHr: parseOrDefault(() => parseOptionalInteger(form.maxHr, 'Max HR'), null),
    pb5k: parseOrDefault(() => parseOptionalProfileTime(form.pb5k, 'mm:ss'), null),
    pb10k: parseOrDefault(() => parseOptionalProfileTime(form.pb10k, 'mm:ss'), null),
    pbHalf: parseOrDefault(() => parseOptionalProfileTime(form.pbHalf, 'h:mm:ss'), null),
    pbMarathon: parseOrDefault(() => parseOptionalProfileTime(form.pbMarathon, 'h:mm:ss'), null),
    goalTargetTime: parseOrDefault(() => validateOptionalTargetTime(form.goalTargetTime), form.goalTargetTime.trim()),
  };
}

export function Profile() {
  const { refresh } = useSession();
  const [profile, setProfile] = useState<MyProfileDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [imageLoadFailed, setImageLoadFailed] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [basePaceError, setBasePaceError] = useState('');
  const [personalBestErrors, setPersonalBestErrors] = useState<Record<string, string>>({});
  const [targetTimeError, setTargetTimeError] = useState('');
  const [baselinePayload, setBaselinePayload] = useState<EditableProfilePayload | null>(null);
  const [form, setForm] = useState({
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
    pb5k: '',
    pb10k: '',
    pbHalf: '',
    pbMarathon: '',
    goalName: '',
    goalDate: '',
    goalTargetTime: '',
  });

  const hydrateFromProfile = (current: MyProfileDto) => {
    setProfile(current);
    const loadedForm = {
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
      pb5k: formatProfileTime(current.personalBests.fiveKm, 'mm:ss'),
      pb10k: formatProfileTime(current.personalBests.tenKm, 'mm:ss'),
      pbHalf: formatProfileTime(current.personalBests.halfMarathon, 'h:mm:ss'),
      pbMarathon: formatProfileTime(current.personalBests.marathon, 'h:mm:ss'),
      goalName: current.goalName || '',
      goalDate: current.goalDate || '',
      goalTargetTime: current.goalTargetTime || '',
    };
    setForm(loadedForm);
    setBaselinePayload(buildEditableProfilePayload({
      values: loadedForm,
      parsed: parseLoadedTimes(loadedForm),
      profileImageUrl: loadedForm.profileImageUrl,
      athleteMode: isAthleteRole(current.role || ''),
      personalRecords: current.personalRecords,
    }));
  };

  const athleteMode = isAthleteRole(profile?.role || '');

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const current = await fetchMyProfile();
        hydrateFromProfile(current);
      } catch (err) {
        setError(toApiError(err).message);
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, []);

  const initials = useMemo(() => {
    const source = `${form.firstName} ${form.lastName}`.trim() || form.email || 'U';
    return source
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'U';
  }, [form.firstName, form.lastName, form.email]);

  const setField = (key: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  useEffect(() => {
    setImageLoadFailed(false);
  }, [form.profileImageUrl]);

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
    pb5k: form.pb5k,
    pb10k: form.pb10k,
    pbHalf: form.pbHalf,
    pbMarathon: form.pbMarathon,
    goalName: form.goalName,
    goalDate: form.goalDate,
    goalTargetTime: form.goalTargetTime,
  };

  const handleImageSelect = async (file?: File) => {
    if (!file) return;
    if (!ALLOWED_PROFILE_IMAGE_TYPES.has(file.type)) {
      setError('Please choose a JPEG, PNG, or WEBP image.');
      return;
    }
    if (file.size > MAX_PROFILE_IMAGE_SIZE_BYTES) {
      setError('Profile images must be 2MB or smaller.');
      return;
    }

    const preview = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Could not read selected image.'));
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
        throw new Error('Please enter a valid email address.');
      }

      setBasePaceError('');
      setPersonalBestErrors({});
      setTargetTimeError('');
      const nextPbErrors: Record<string, string> = {};
      let base10kPaceSeconds: number | null = null;
      let pb5k: number | null = null;
      let pb10k: number | null = null;
      let pbHalf: number | null = null;
      let pbMarathon: number | null = null;
      let goalTargetTime = form.goalTargetTime.trim();
      let targetTimeInvalid = false;

      try { base10kPaceSeconds = parseOptionalProfileTime(form.basePace, 'mm:ss'); } catch { setBasePaceError('Use mm:ss per km, for example 05:30.'); }
      try { pb5k = parseOptionalProfileTime(form.pb5k, 'mm:ss'); } catch (err) { nextPbErrors.pb5k = err instanceof Error && err.message === 'zero_time' ? '0 is not a valid race time.' : 'Use mm:ss, for example 26:32.'; }
      try { pb10k = parseOptionalProfileTime(form.pb10k, 'mm:ss'); } catch (err) { nextPbErrors.pb10k = err instanceof Error && err.message === 'zero_time' ? '0 is not a valid race time.' : 'Use mm:ss, for example 54:28.'; }
      try { pbHalf = parseOptionalProfileTime(form.pbHalf, 'h:mm:ss'); } catch (err) { nextPbErrors.pbHalf = err instanceof Error && err.message === 'zero_time' ? '0 is not a valid race time.' : 'Use h:mm:ss, for example 2:05:56.'; }
      try { pbMarathon = parseOptionalProfileTime(form.pbMarathon, 'h:mm:ss'); } catch (err) { nextPbErrors.pbMarathon = err instanceof Error && err.message === 'zero_time' ? '0 is not a valid race time.' : 'Use h:mm:ss, for example 4:30:00.'; }
      try { goalTargetTime = validateOptionalTargetTime(form.goalTargetTime); } catch { targetTimeInvalid = true; setTargetTimeError('Use h:mm:ss or mm:ss, for example 1:55:00.'); }

      if (Object.keys(nextPbErrors).length > 0) setPersonalBestErrors(nextPbErrors);
      const hasTimeErrors = Boolean(
        (form.basePace.trim() && base10kPaceSeconds == null)
        || Object.keys(nextPbErrors).length
        || targetTimeInvalid,
      );
      if (hasTimeErrors) return;

      const profileImageUrl = await uploadImageIfNeeded();
      // Send only what the user changed; the server keeps every field that is omitted.
      const changes = changedProfileFields(baselinePayload, buildEditableProfilePayload({
        values: form,
        parsed: {
          base10kPaceSeconds,
          maxHr: athleteMode ? parseOptionalInteger(form.maxHr, 'Max HR') : null,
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
      let updated: MyProfileDto;
      let updatedGoal: Awaited<ReturnType<typeof updateMyGoal>> | null;
      try {
        updated = await updateMyProfile(changes);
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
      await refresh();
      setSuccess('Profile updated.');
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
      setSuccess('Profile image removed.');
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingState />;
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white pb-24">
      <div className="px-4 pt-safe pt-8 pb-4">
        <h1 className="text-xl font-bold">Profile</h1>
      </div>

      <div className="px-4 space-y-3">
        <Card className="border-zinc-800 bg-zinc-900/60 p-4 flex items-center gap-3">
          <Avatar className="size-16 border border-zinc-700">
            {form.profileImageUrl && !imageLoadFailed ? (
              <AvatarImage
                src={form.profileImageUrl}
                alt="Profile avatar"
                onError={() => {
                  console.warn('Profile avatar failed to load, showing initials fallback.');
                  setImageLoadFailed(true);
                }}
              />
            ) : null}
            <AvatarFallback className="bg-zinc-800 text-zinc-100">{initials}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="text-base font-semibold truncate">{`${form.firstName} ${form.lastName}`.trim() || form.email}</p>
            <p className="text-xs text-zinc-500 truncate">{form.email}</p>
            <p className="text-xs text-zinc-400">{formatUserRole(profile?.role, '-')}</p>
            {athleteMode && profile?.age != null ? <p className="text-xs text-zinc-500">Age: {profile.age}</p> : null}
          </div>
        </Card>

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
          emailNote={athleteMode ? 'This email must be the same email connected to Garmin.' : undefined}
          basePaceNote={athleteMode ? 'Use mm:ss per km, for example 05:30.' : undefined}
          basePaceError={basePaceError}
          personalBestErrors={personalBestErrors}
          fieldErrors={targetTimeError ? { goalTargetTime: targetTimeError } : undefined}
          imageNote="JPEG, PNG, or WEBP only. Maximum size: 2MB."
          saving={saving}
        />

        {error ? <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</Card> : null}
        {success ? <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</Card> : null}

        <Button type="button" onClick={() => void submit()} disabled={saving} className="w-full">
          {saving ? 'Saving...' : 'Save profile'}
        </Button>
      </div>

    </div>
  );
}
