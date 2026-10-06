import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Loader2, Pencil, Plus, RefreshCw, Trash2, Trophy, UserRound } from 'lucide-react';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { LoadingState } from '../components/LoadingState';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { AthleteProfileEditorSections, type AthleteProfileEditorValues } from '../components/profile/AthleteProfileEditorSections';
import {
  createAthleteProfileImageUploadUrl,
  createPlanningAthlete,
  deletePlanningAthlete,
  getPlanningAthletes,
  getPlanningGroups,
  updatePlanningAthlete,
} from '../api/coach';
import type { Athlete, AthleteGroup, AthletePersonalBests, CreatePlanningAthleteRequest } from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { buildApiUrl, toApiError } from '../api/client';
import { formatAppDate } from '../utils/formatters';

type AthleteFormState = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  workplaceName: string;
  base10kPaceSeconds: string;
  maxHr: string;
  fiveKm: string;
  tenKm: string;
  halfMarathon: string;
  marathon: string;
  fiveKmDate: string;
  tenKmDate: string;
  halfMarathonDate: string;
  marathonDate: string;
  profileImageDataUrl: string;
};

type ActionErrorDialogState = {
  open: boolean;
  title: string;
  message: string;
};

type PbFieldKey = 'fiveKm' | 'tenKm' | 'halfMarathon' | 'marathon';

type PbFieldErrors = Partial<Record<PbFieldKey, string>>;
type LoadAthletesOptions = {
  surfaceError?: boolean;
  showLoading?: boolean;
  clearDataOnError?: boolean;
};

const MAX_PROFILE_IMAGE_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_PROFILE_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function toAbsoluteUrl(rawUrl: string) {
  const normalized = rawUrl.trim();
  if (!normalized) return '';

  if (/^https?:\/\//i.test(normalized) || normalized.startsWith('data:image/')) {
    return normalized;
  }

  return buildApiUrl(normalized);
}

function extractObjectKey(rawUrl: string) {
  const normalized = rawUrl.trim();
  if (!normalized) return '';
  if (normalized.startsWith('clubs/') || normalized.startsWith('coach-athletes/')) {
    return normalized;
  }

  try {
    const resolved = new URL(normalized, window.location.origin);
    const objectKey = resolved.searchParams.get('objectKey');
    if (objectKey) return objectKey.trim();
    if (resolved.hostname.includes('.amazonaws.com') && resolved.pathname.length > 1) {
      return decodeURIComponent(resolved.pathname.replace(/^\/+/, '').trim());
    }
    return '';
  } catch {
    return '';
  }
}

function resolveProfileImageUrl(rawUrl: string) {
  const normalized = rawUrl.trim();
  if (!normalized) return '';
  if (/^https?:\/\//i.test(normalized) || normalized.startsWith('data:image/')) return normalized;
  return toAbsoluteUrl(normalized);
}

function emptyForm(): AthleteFormState {
  return {
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    address: '',
    workplaceName: '',
    base10kPaceSeconds: '',
    maxHr: '',
    fiveKm: '',
    tenKm: '',
    halfMarathon: '',
    marathon: '',
    fiveKmDate: '',
    tenKmDate: '',
    halfMarathonDate: '',
    marathonDate: '',
    profileImageDataUrl: '',
  };
}

function displayNameOf(athlete: Athlete) {
  return athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim() || athlete.email;
}

function initialsOf(athlete: Athlete) {
  const parts = displayNameOf(athlete).split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? '').join('') || 'A';
}

function toText(value: number | null | undefined) {
  return value == null ? '' : String(value);
}

function formatSecondsToHHMMSS(seconds: number | null | undefined) {
  if (seconds == null || seconds < 0) return '';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

function parseTimeToSeconds(value: string, fieldLabel: string): number | null {
  const normalized = value.trim();
  if (!normalized) return null;

  const parts = normalized.split(':');
  if (parts.length !== 3 || !parts.every((part) => /^\d+$/.test(part))) {
    throw new Error(`${fieldLabel}: Use HH:MM:SS format.`);
  }

  const [hoursText, minutesText, secondsText] = parts;
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  const seconds = Number(secondsText);
  if (minutes > 59 || seconds > 59) {
    throw new Error(`${fieldLabel}: Use HH:MM:SS format.`);
  }

  return (hours * 3600) + (minutes * 60) + seconds;
}

function toNullableInt(value: string, fieldLabel: string) {
  const normalized = value.trim();
  if (!normalized) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${fieldLabel} must be a non-negative whole number.`);
  }

  return parsed;
}

function toFormState(athlete: Athlete): AthleteFormState {
  return {
    firstName: athlete.firstName,
    lastName: athlete.lastName,
    email: athlete.email,
    phone: athlete.phone,
    address: athlete.address,
    workplaceName: athlete.workplaceName,
    base10kPaceSeconds: toText(athlete.base10kPaceSeconds),
    maxHr: toText(athlete.maxHr),
    fiveKm: formatSecondsToHHMMSS(athlete.personalBests.fiveKm),
    tenKm: formatSecondsToHHMMSS(athlete.personalBests.tenKm),
    halfMarathon: formatSecondsToHHMMSS(athlete.personalBests.halfMarathon),
    marathon: formatSecondsToHHMMSS(athlete.personalBests.marathon),
    fiveKmDate: athlete.personalRecords?.fiveKm?.date ?? '',
    tenKmDate: athlete.personalRecords?.tenKm?.date ?? '',
    halfMarathonDate: athlete.personalRecords?.halfMarathon?.date ?? '',
    marathonDate: athlete.personalRecords?.marathon?.date ?? '',
    profileImageDataUrl: resolveProfileImageUrl(athlete.profileImageUrl ?? ''),
  };
}

function formatPb(seconds: number | null | undefined) {
  if (seconds == null || seconds <= 0) return '-';

  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  }

  return `${minutes}:${String(remainder).padStart(2, '0')}`;
}

function formatPace(seconds: number | null | undefined) {
  if (seconds == null || seconds <= 0) return '-';
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, '0')}/km`;
}

function normalizeAthlete(athlete: Athlete): Athlete {
  return {
    ...athlete,
    profileImageUrl: resolveProfileImageUrl(athlete.profileImageUrl ?? ''),
  };
}

function upsertAthlete(athletes: Athlete[], athlete: Athlete) {
  const normalized = normalizeAthlete(athlete);
  const existingIndex = athletes.findIndex((item) => item.athleteId === normalized.athleteId);
  if (existingIndex === -1) {
    return [...athletes, normalized];
  }

  const next = [...athletes];
  next[existingIndex] = normalized;
  return next;
}

export function PlanningAthletes() {
  const { clubId, coachEmail } = getPlanningSession();
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [editing, setEditing] = useState<Athlete | null>(null);
  const [form, setForm] = useState<AthleteFormState>(emptyForm);
  const [deletingAthleteId, setDeletingAthleteId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Athlete | null>(null);
  const [selectedProfileImageFile, setSelectedProfileImageFile] = useState<File | null>(null);
  const [pbFieldErrors, setPbFieldErrors] = useState<PbFieldErrors>({});
  const [basePaceError, setBasePaceError] = useState('');
  const [actionErrorDialog, setActionErrorDialog] = useState<ActionErrorDialogState>({
    open: false,
    title: '',
    message: '',
  });

  const openActionErrorDialog = (title: string, message: string) => {
    setActionErrorDialog({
      open: true,
      title,
      message,
    });
  };

  const loadAthletes = useCallback(async ({
    surfaceError = true,
    showLoading = true,
    clearDataOnError = true,
  }: LoadAthletesOptions = {}) => {
    try {
      if (showLoading) {
        setLoading(true);
      }
      if (surfaceError) {
        setError('');
      }
      const [athletesResponse, groupsResponse] = await Promise.all([
        getPlanningAthletes(clubId),
        getPlanningGroups(clubId),
      ]);
      setGroups(groupsResponse.items);
      setAthletes(athletesResponse.items.map(normalizeAthlete));
      return { ok: true as const };
    } catch (err) {
      const message = toApiError(err).message;
      if (surfaceError) {
        setError(message);
      }
      if (clearDataOnError) {
        setAthletes([]);
        setGroups([]);
      }
      return { ok: false as const, message };
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  }, [clubId]);

  useEffect(() => {
    void loadAthletes();
  }, [loadAthletes]);

  const sortedAthletes = useMemo(
    () => [...athletes].sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b))),
    [athletes],
  );
  const groupNameByAthleteId = useMemo(() => {
    const map = new Map<string, string>();
    groups
      .filter((group) => group.status !== 'archived')
      .forEach((group) => {
        group.memberAthleteIds.forEach((athleteId) => {
          if (!map.has(athleteId)) {
            map.set(athleteId, group.name.trim());
          }
        });
      });
    return map;
  }, [groups]);
  const basePaceOptions = useMemo(() => {
    const options = new Set<number>();
    for (let seconds = 180; seconds <= 420; seconds += 5) {
      options.add(seconds);
    }

    const currentSeconds = Number(form.base10kPaceSeconds);
    if (form.base10kPaceSeconds.trim() && Number.isInteger(currentSeconds) && currentSeconds > 0) {
      options.add(currentSeconds);
    }

    return [...options].sort((a, b) => a - b);
  }, [form.base10kPaceSeconds]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormError('');
    setPbFieldErrors({});
    setBasePaceError('');
    setSelectedProfileImageFile(null);
    setFormOpen(true);
  };

  const openEdit = (athlete: Athlete) => {
    setEditing(athlete);
    setForm(toFormState(athlete));
    setFormError('');
    setPbFieldErrors({});
    setBasePaceError('');
    setSelectedProfileImageFile(null);
    setFormOpen(true);
  };

  const setField = (key: keyof AthleteFormState, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleImageSelect = async (file: File | undefined) => {
    if (!file) return;

    if (!ALLOWED_PROFILE_IMAGE_TYPES.has(file.type)) {
      setFormError('Please choose a JPEG, PNG, or WEBP image.');
      return;
    }

    if (file.size > MAX_PROFILE_IMAGE_SIZE_BYTES) {
      setFormError('Profile images must be 2MB or smaller.');
      return;
    }

    const reader = new FileReader();
    const preview = await new Promise<string>((resolve, reject) => {
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Could not read selected image.'));
      reader.readAsDataURL(file);
    });

    setFormError('');
    setSelectedProfileImageFile(file);
    setField('profileImageDataUrl', preview);
  };

  const uploadSelectedProfileImage = async (file: File, targetAthleteId?: string, targetAthleteEmail?: string) => {
    const uploadTarget = await createAthleteProfileImageUploadUrl({
      clubId,
      coachEmail,
      athleteId: targetAthleteId,
      athleteEmail: targetAthleteEmail,
      fileName: file.name,
      contentType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
      fileSizeBytes: file.size,
    });

    const uploadResponse = await fetch(uploadTarget.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': file.type,
      },
      body: file,
    });

    if (!uploadResponse.ok) {
      throw new Error(`Could not upload profile image. Upload returned ${uploadResponse.status}.`);
    }

    const objectKey = (uploadTarget.objectKey || '').trim();
    if (!objectKey) {
      throw new Error('Image upload did not return objectKey.');
    }
    return objectKey;
  };

  const buildPersonalBests = (): AthletePersonalBests => ({
    fiveKm: parseTimeToSeconds(form.fiveKm, '5K PB'),
    tenKm: parseTimeToSeconds(form.tenKm, '10K PB'),
    halfMarathon: parseTimeToSeconds(form.halfMarathon, 'Half Marathon PB'),
    marathon: parseTimeToSeconds(form.marathon, 'Marathon PB'),
  });

  const saveAthlete = async () => {
    let attemptedServerAction = false;
    try {
      setFormError('');
      setPbFieldErrors({});
      setBasePaceError('');
      setError('');
      setSuccess('');

      const firstName = form.firstName.trim();
      const lastName = form.lastName.trim();
      const email = form.email.trim();
      const displayName = `${firstName} ${lastName}`.trim();

      if (!firstName) throw new Error('First name is required.');
      if (!lastName) throw new Error('Last name is required.');
      if (!email) throw new Error('Email is required.');
      const base10kPaceSeconds = toNullableInt(form.base10kPaceSeconds, 'Base pace');
      if (base10kPaceSeconds == null || base10kPaceSeconds <= 0) {
        setBasePaceError('Base pace is required.');
        return;
      }

      let profileImageUrl = (editing?.profileImageUrl ?? '').trim();
      const existingImageObjectKey = extractObjectKey(editing?.profileImageUrl ?? '');
      if (selectedProfileImageFile) {
        attemptedServerAction = true;
        profileImageUrl = await uploadSelectedProfileImage(selectedProfileImageFile, editing?.athleteId, email);
      } else if (form.profileImageDataUrl.trim() === '') {
        profileImageUrl = '';
      } else if (!form.profileImageDataUrl.startsWith('data:image/')) {
        profileImageUrl = extractObjectKey(form.profileImageDataUrl.trim());
      }

      const payload: CreatePlanningAthleteRequest = {
        firstName,
        lastName,
        displayName,
        email,
        phone: form.phone.trim(),
        address: form.address.trim(),
        workplaceName: form.workplaceName.trim(),
        profileImageUrl,
        removeProfileImage: Boolean(editing && !selectedProfileImageFile && form.profileImageDataUrl.trim() === '' && existingImageObjectKey),
        personalBests: buildPersonalBests(),
        personalRecords: {
          fiveKm: { timeSeconds: parseTimeToSeconds(form.fiveKm, '5K PB'), date: form.fiveKmDate, eventLocation: editing?.personalRecords?.fiveKm?.eventLocation ?? '', notes: editing?.personalRecords?.fiveKm?.notes ?? '' },
          tenKm: { timeSeconds: parseTimeToSeconds(form.tenKm, '10K PB'), date: form.tenKmDate, eventLocation: editing?.personalRecords?.tenKm?.eventLocation ?? '', notes: editing?.personalRecords?.tenKm?.notes ?? '' },
          halfMarathon: { timeSeconds: parseTimeToSeconds(form.halfMarathon, 'Half Marathon PB'), date: form.halfMarathonDate, eventLocation: editing?.personalRecords?.halfMarathon?.eventLocation ?? '', notes: editing?.personalRecords?.halfMarathon?.notes ?? '' },
          marathon: { timeSeconds: parseTimeToSeconds(form.marathon, 'Marathon PB'), date: form.marathonDate, eventLocation: editing?.personalRecords?.marathon?.eventLocation ?? '', notes: editing?.personalRecords?.marathon?.notes ?? '' },
        },
        base10kPaceSeconds,
        maxHr: toNullableInt(form.maxHr, 'Max HR'),
      };

      setSaving(true);
      attemptedServerAction = true;
      console.info('[athlete-add-debug] create/update called', { editing: Boolean(editing) });
      let successMessage = '';
      if (editing) {
        const updatedAthlete = await updatePlanningAthlete(editing.athleteId, payload);
        setAthletes((current) => upsertAthlete(current, updatedAthlete));
        successMessage = 'Athlete updated.';
      } else {
        const createdAthlete = await createPlanningAthlete(payload);
        setAthletes((current) => upsertAthlete(current, createdAthlete));
        if (createdAthlete.temporaryPassword?.trim()) {
          successMessage = `Athlete created. Temporary password: ${createdAthlete.temporaryPassword}. The athlete must sign in with their email and this password, then change it on first login.`;
        } else {
          successMessage = 'Athlete created. This email already has credentials, so no new temporary password was issued. Ask the athlete to use the existing password or generate a temporary password from the login screen.';
        }
      }

      setSuccess(successMessage);
      setFormOpen(false);
      setEditing(null);
      setSelectedProfileImageFile(null);
      void loadAthletes({ surfaceError: false, showLoading: false, clearDataOnError: false });
    } catch (err) {
      setSuccess('');
      const apiError = toApiError(err);
      if (attemptedServerAction) {
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        const apiMessage = apiError.message || '';
        const actionLabel = editing ? 'update' : 'create';
        const isDuplicateAthleteConflict =
          status === 409 && /already exists/i.test(apiMessage);
        const isCrossClubConflict =
          status === 403 && /belongs to another club/i.test(apiMessage);
        const isMultipleMembershipsConflict =
          status === 403 && /multiple active memberships|supports exactly one/i.test(apiMessage);
        const isMissingPermission =
          status === 403 && /not permitted|forbidden|not allowed/i.test(apiMessage);
        const title = isDuplicateAthleteConflict
          ? editing
            ? 'Could not update athlete'
            : 'Could not create athlete'
          : isCrossClubConflict
          ? 'Athlete belongs to another club'
          : isMultipleMembershipsConflict
          ? 'Invalid athlete membership data'
          : isMissingPermission
          ? 'Missing planning permission'
          : selectedProfileImageFile && /upload/i.test(apiError.message)
          ? 'Could not upload image'
          : editing
            ? 'Could not update athlete'
            : 'Could not create athlete';
        const fallback = isDuplicateAthleteConflict
          ? 'An athlete with this email already exists in this club.'
          : isCrossClubConflict
          ? 'This user already belongs to another club and cannot be added here.'
          : isMultipleMembershipsConflict
          ? 'This user has multiple active memberships. Please contact an admin to fix memberships first.'
          : isMissingPermission
          ? 'Your account does not have permission to add athletes.'
          : selectedProfileImageFile && /upload/i.test(apiError.message)
          ? 'We could not upload this image. Please try again.'
          : `We could not ${actionLabel} this athlete. Please try again.`;
        openActionErrorDialog(title, apiError.message || fallback);
      } else {
        const message = apiError.message;
        const nextPbErrors: PbFieldErrors = {};
        if (message.includes('5K PB: Use HH:MM:SS format.')) nextPbErrors.fiveKm = 'Use HH:MM:SS format.';
        if (message.includes('10K PB: Use HH:MM:SS format.')) nextPbErrors.tenKm = 'Use HH:MM:SS format.';
        if (message.includes('Half Marathon PB: Use HH:MM:SS format.')) nextPbErrors.halfMarathon = 'Use HH:MM:SS format.';
        if (message.includes('Marathon PB: Use HH:MM:SS format.')) nextPbErrors.marathon = 'Use HH:MM:SS format.';

        if (Object.keys(nextPbErrors).length > 0) {
          setPbFieldErrors(nextPbErrors);
          setFormError('');
          return;
        }

        if (message.includes('Base pace is required.')) {
          setBasePaceError('Base pace is required.');
          setFormError('');
          return;
        }

        setFormError(message);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (athlete: Athlete) => {
    try {
      setDeletingAthleteId(athlete.athleteId);
      setError('');
      setSuccess('');
      await deletePlanningAthlete(clubId, coachEmail, athlete.athleteId);
      setAthletes((current) => current.filter((item) => item.athleteId !== athlete.athleteId));
      setDeleteTarget(null);
      setSuccess('Athlete deleted.');
      void loadAthletes({ surfaceError: false, showLoading: false, clearDataOnError: false });
    } catch (err) {
      const apiError = toApiError(err);
      openActionErrorDialog(
        'Could not delete athlete',
        apiError.message || 'We could not delete this athlete. Please try again. If the problem continues, check backend logs.',
      );
    } finally {
      setDeletingAthleteId('');
    }
  };

  const editorValues: AthleteProfileEditorValues = {
    firstName: form.firstName,
    lastName: form.lastName,
    email: form.email,
    phone: form.phone,
    address: form.address,
    workplaceName: form.workplaceName,
    profileImageUrl: form.profileImageDataUrl,
    basePace: form.base10kPaceSeconds,
    maxHr: form.maxHr,
    pb5k: form.fiveKm,
    pb10k: form.tenKm,
    pbHalf: form.halfMarathon,
    pbMarathon: form.marathon,
    pb5kDate: form.fiveKmDate,
    pb10kDate: form.tenKmDate,
    pbHalfDate: form.halfMarathonDate,
    pbMarathonDate: form.marathonDate,
  };

  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      <div className="px-4 pb-4 pt-8 pt-safe">
        <h1 className="text-2xl font-bold">Planning Athletes</h1>
        <p className="mt-2 text-sm text-zinc-400">Manage athlete profiles.</p>
      </div>

      <div className="space-y-3 px-4">
        {success ? (
          <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</Card>
        ) : null}
        {error ? (
          <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</Card>
        ) : null}

        <Card className="border-zinc-800 bg-zinc-900/60 p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-zinc-400">{sortedAthletes.length} athletes</p>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" className="border-zinc-700" onClick={() => void loadAthletes()}>
                <RefreshCw className="mr-1 h-3.5 w-3.5" />
                Refresh
              </Button>
              <Button type="button" size="sm" onClick={openCreate}>
                <Plus className="mr-1 h-3.5 w-3.5" />
                New athlete
              </Button>
            </div>
          </div>
        </Card>

        {loading ? (
          <LoadingState cardClassName="border-zinc-800 bg-zinc-900/60 p-8" />
        ) : sortedAthletes.length === 0 ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-8 text-center">
            <UserRound className="mx-auto mb-2 h-5 w-5 text-zinc-500" />
            <p className="text-sm text-zinc-400">No athletes yet in this club.</p>
          </Card>
        ) : (
          <div className="space-y-2">
            {sortedAthletes.map((athlete) => (
              <Card key={athlete.athleteId} className="border-zinc-800 bg-zinc-900/60 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 gap-3">
                    <Avatar className="size-12 shrink-0 rounded-xl border border-zinc-800 bg-zinc-900">
                      {athlete.profileImageUrl ? (
                        <AvatarImage src={athlete.profileImageUrl} alt={`${displayNameOf(athlete)} profile`} className="object-cover" />
                      ) : null}
                      <AvatarFallback className="rounded-xl bg-zinc-800 text-sm font-semibold text-zinc-200">
                        {initialsOf(athlete)}
                      </AvatarFallback>
                    </Avatar>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-zinc-100">{displayNameOf(athlete)}</p>
                      <p className="truncate text-xs text-zinc-400">{athlete.email}</p>
                      <p className="mt-1 truncate text-xs text-zinc-500">
                        {groupNameByAthleteId.get(athlete.athleteId)
                          ? `Group: ${groupNameByAthleteId.get(athlete.athleteId)}`
                          : 'Athlete'}
                      </p>
                      <p className="mt-1 truncate text-xs text-zinc-500">
                        {[athlete.phone || null, athlete.address || null, athlete.workplaceName || null]
                          .filter(Boolean)
                          .join(' | ') || '-'}
                      </p>
                      <p className="mt-1 truncate text-xs text-zinc-500">
                        {athlete.age != null ? `Age: ${athlete.age}` : 'Age: -'}
                        {athlete.dateOfBirth ? ` | DOB: ${formatAppDate(athlete.dateOfBirth)}` : ''}
                      </p>
                      <p className="mt-1 truncate text-xs text-zinc-500">
                        Base 10K: {formatPace(athlete.base10kPaceSeconds)} | Max HR: {athlete.maxHr ? `${athlete.maxHr} bpm` : '-'}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-zinc-400 hover:text-zinc-200"
                      onClick={() => openEdit(athlete)}
                      title="Edit"
                      aria-label={`Edit athlete ${displayNameOf(athlete)}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-zinc-400 hover:text-red-300"
                      onClick={() => setDeleteTarget(athlete)}
                      disabled={deletingAthleteId === athlete.athleteId}
                      title="Delete"
                      aria-label={`Delete athlete ${displayNameOf(athlete)}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="mt-3 border-t border-zinc-800/80 pt-3">
                  <div className="mb-2 flex items-center gap-2 text-xs font-medium text-zinc-300">
                    <Trophy className="h-4 w-4 text-amber-400" />
                    <span>Personal Bests</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      ['5K', formatPb(athlete.personalBests.fiveKm)],
                      ['10K', formatPb(athlete.personalBests.tenKm)],
                      ['Half', formatPb(athlete.personalBests.halfMarathon)],
                      ['Marathon', formatPb(athlete.personalBests.marathon)],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg border border-zinc-800/80 bg-zinc-950/50 px-2.5 py-2">
                        <p className="text-[11px] uppercase tracking-wide text-zinc-500">{label}</p>
                        <p className="mt-1 text-sm font-semibold text-zinc-200">{value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-zinc-800 bg-zinc-950 text-white sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit athlete' : 'Create athlete'}</DialogTitle>
            <DialogDescription className="text-zinc-400">
              Uploading an image stores it in S3 and saves the persisted image URL on the athlete profile.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <AthleteProfileEditorSections
              values={editorValues}
              onFieldChange={(key, value) => {
                const mapping: Partial<Record<keyof AthleteProfileEditorValues, keyof AthleteFormState>> = {
                  firstName: 'firstName',
                  lastName: 'lastName',
                  email: 'email',
                  phone: 'phone',
                  address: 'address',
                  workplaceName: 'workplaceName',
                  profileImageUrl: 'profileImageDataUrl',
                  basePace: 'base10kPaceSeconds',
                  maxHr: 'maxHr',
                  pb5k: 'fiveKm',
                  pb10k: 'tenKm',
                  pbHalf: 'halfMarathon',
                  pbMarathon: 'marathon',
                  pb5kDate: 'fiveKmDate',
                  pb10kDate: 'tenKmDate',
                  pbHalfDate: 'halfMarathonDate',
                  pbMarathonDate: 'marathonDate',
                };
                const targetKey = mapping[key];
                if (!targetKey) return;
                setField(targetKey, value);
                if (key === 'basePace') setBasePaceError('');
                if (key === 'pb5k') setPbFieldErrors((current) => ({ ...current, fiveKm: undefined }));
                if (key === 'pb10k') setPbFieldErrors((current) => ({ ...current, tenKm: undefined }));
                if (key === 'pbHalf') setPbFieldErrors((current) => ({ ...current, halfMarathon: undefined }));
                if (key === 'pbMarathon') setPbFieldErrors((current) => ({ ...current, marathon: undefined }));
              }}
              onImageSelect={(file) => void handleImageSelect(file)}
              onRemoveImage={() => {
                setField('profileImageDataUrl', '');
                setSelectedProfileImageFile(null);
              }}
              basePaceOptions={basePaceOptions}
              showAthleteFields
              emailNote="This email must be the same email connected to Garmin."
              basePaceNote="Average pace from the athlete's best representative run."
              imageNote="JPEG, PNG, or WEBP only. Maximum size: 2MB. Uploaded to S3 on save."
              basePaceError={basePaceError}
              personalBestErrors={{
                pb5k: pbFieldErrors.fiveKm,
                pb10k: pbFieldErrors.tenKm,
                pbHalf: pbFieldErrors.halfMarathon,
                pbMarathon: pbFieldErrors.marathon,
              }}
              showPersonalRecordDates
              saving={saving}
            />
          </div>

          {formError ? (
            <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{formError}</Card>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" className="border-zinc-700" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void saveAthlete()} disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save athlete' : 'Create athlete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={actionErrorDialog.open}
        onOpenChange={(open) => setActionErrorDialog((current) => ({ ...current, open }))}
      >
        <DialogContent className="border-zinc-800 bg-zinc-950 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{actionErrorDialog.title}</DialogTitle>
            <DialogDescription className="text-zinc-400">
              {actionErrorDialog.message}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              onClick={() => setActionErrorDialog((current) => ({ ...current, open: false }))}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
          }
        }}
      >
        <DialogContent className="border-zinc-800 bg-zinc-950 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete athlete?</DialogTitle>
            <DialogDescription className="text-zinc-400">
              This will permanently remove this athlete from the current club.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button type="button" variant="outline" className="border-zinc-700" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => deleteTarget ? void handleDelete(deleteTarget) : undefined}
              disabled={!deleteTarget || deletingAthleteId === deleteTarget.athleteId}
            >
              {deleteTarget && deletingAthleteId === deleteTarget.athleteId ? 'Deleting...' : 'Delete athlete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}

