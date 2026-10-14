import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import type {
  AthleteProfileDto,
  AthleteProfileUpsertRequestDto,
} from '../../api/planning-contracts';
import { requestCoachAthleteProfileImageUploadUrl } from '../../api/coach';
import { NETWORK_ERROR_MESSAGE, toApiError } from '../../api/client';
import { AthleteProfileEditorSections, type AthleteProfileEditorValues } from '../profile/AthleteProfileEditorSections';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';

type AthleteFormDialogProps = {
  athlete: AthleteProfileDto | null;
  coachEmail: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (payload: AthleteProfileUpsertRequestDto) => Promise<void>;
};

type AthleteFormValues = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  city: string;
  workplaceName: string;
  profileImageDataUrl: string;
  personalBests: {
    fiveKm: string;
    tenKm: string;
    halfMarathon: string;
    marathon: string;
  };
  personalRecordDates: {
    fiveKm: string;
    tenKm: string;
    halfMarathon: string;
    marathon: string;
  };
  base10kPace: string;
  maxHr: string;
};

const MAX_PROFILE_IMAGE_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_PROFILE_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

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
  } catch {
  }

  return '';
}

function formatResultTime(totalSeconds: number | null | undefined) {
  if (totalSeconds == null || totalSeconds <= 0) {
    return '';
  }

  const safeSeconds = Math.floor(totalSeconds);
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function formatPace(totalSeconds: number | null | undefined) {
  if (totalSeconds == null || totalSeconds <= 0) {
    return '';
  }

  const safeSeconds = Math.floor(totalSeconds);
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function parseTimeToSeconds(value: string, fieldLabel: string) {
  const normalized = value.trim();
  if (!normalized) {
    return null;
  }

  const parts = normalized.split(':');
  if (parts.length !== 2 && parts.length !== 3) {
    throw new Error(`${fieldLabel} must use MM:SS or H:MM:SS.`);
  }

  if (!parts.every((part) => /^\d+$/.test(part))) {
    throw new Error(`${fieldLabel} must use only digits and colons.`);
  }

  if (parts.length === 2) {
    const [minutesText, secondsText] = parts;
    const minutes = Number(minutesText);
    const seconds = Number(secondsText);
    if (seconds >= 60) {
      throw new Error(`${fieldLabel} seconds must be below 60.`);
    }

    return minutes * 60 + seconds;
  }

  const [hoursText, minutesText, secondsText] = parts;
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  const seconds = Number(secondsText);

  if (minutes >= 60 || seconds >= 60) {
    throw new Error(`${fieldLabel} minutes and seconds must be below 60.`);
  }

  return (hours * 3600) + (minutes * 60) + seconds;
}

function parseOptionalPositiveInteger(value: string, fieldLabel: string) {
  const normalized = value.trim();
  if (!normalized) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${fieldLabel} must be a positive whole number.`);
  }

  return parsed;
}

function validateOptionalTimeString(value: string, fieldLabel: string) {
  try {
    parseTimeToSeconds(value, fieldLabel);
    return true;
  } catch (error) {
    return error instanceof Error ? error.message : `Invalid ${fieldLabel}.`;
  }
}

function validateOptionalPositiveIntegerString(value: string, fieldLabel: string) {
  try {
    parseOptionalPositiveInteger(value, fieldLabel);
    return true;
  } catch (error) {
    return error instanceof Error ? error.message : `Invalid ${fieldLabel}.`;
  }
}

function getDefaultValues(athlete: AthleteProfileDto | null): AthleteFormValues {
  return {
    firstName: athlete?.firstName ?? '',
    lastName: athlete?.lastName ?? '',
    email: athlete?.email ?? '',
    phone: athlete?.phone ?? '',
    city: athlete?.address ?? '',
    workplaceName: athlete?.workplaceName ?? '',
    profileImageDataUrl: athlete?.profileImageUrl ?? '',
    personalBests: {
      fiveKm: formatResultTime(athlete?.personalBests?.fiveKm),
      tenKm: formatResultTime(athlete?.personalBests?.tenKm),
      halfMarathon: formatResultTime(athlete?.personalBests?.halfMarathon),
      marathon: formatResultTime(athlete?.personalBests?.marathon),
    },
    personalRecordDates: {
      fiveKm: athlete?.personalRecords?.fiveKm?.date ?? '',
      tenKm: athlete?.personalRecords?.tenKm?.date ?? '',
      halfMarathon: athlete?.personalRecords?.halfMarathon?.date ?? '',
      marathon: athlete?.personalRecords?.marathon?.date ?? '',
    },
    base10kPace: formatPace(athlete?.base10kPaceSeconds),
    maxHr: athlete?.maxHr == null ? '' : String(athlete.maxHr),
  };
}

function buildDisplayName(firstName: string, lastName: string) {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(' ').trim();
}

export function AthleteFormDialog({
  athlete,
  coachEmail,
  open,
  onOpenChange,
  onSubmit,
}: AthleteFormDialogProps) {
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [selectedProfileImageFile, setSelectedProfileImageFile] = useState<File | null>(null);
  const isEditMode = Boolean(athlete);

  const form = useForm<AthleteFormValues>({
    defaultValues: getDefaultValues(athlete),
  });

  useEffect(() => {
    if (!open) {
      return;
    }

    form.reset(getDefaultValues(athlete));
    setSelectedProfileImageFile(null);
    setSubmitError('');
  }, [athlete, form, open]);

  const profileImagePreview = form.watch('profileImageDataUrl');
  const watchedValues = form.watch();
  const editorValues: AthleteProfileEditorValues = {
    firstName: watchedValues.firstName ?? '',
    lastName: watchedValues.lastName ?? '',
    email: watchedValues.email ?? '',
    phone: watchedValues.phone ?? '',
    address: watchedValues.city ?? '',
    workplaceName: watchedValues.workplaceName ?? '',
    profileImageUrl: profileImagePreview ?? '',
    basePace: watchedValues.base10kPace ?? '',
    maxHr: watchedValues.maxHr ?? '',
    pb5k: watchedValues.personalBests?.fiveKm ?? '',
    pb10k: watchedValues.personalBests?.tenKm ?? '',
    pbHalf: watchedValues.personalBests?.halfMarathon ?? '',
    pbMarathon: watchedValues.personalBests?.marathon ?? '',
    pb5kDate: watchedValues.personalRecordDates?.fiveKm ?? '',
    pb10kDate: watchedValues.personalRecordDates?.tenKm ?? '',
    pbHalfDate: watchedValues.personalRecordDates?.halfMarathon ?? '',
    pbMarathonDate: watchedValues.personalRecordDates?.marathon ?? '',
  };

  const handleImageSelect = async (file: File | undefined) => {
    if (!file) {
      return;
    }

    if (!ALLOWED_PROFILE_IMAGE_TYPES.has(file.type)) {
      form.setError('profileImageDataUrl', {
        type: 'validate',
        message: 'Please choose a JPEG, PNG, or WEBP image.',
      });
      return;
    }

    if (file.size > MAX_PROFILE_IMAGE_SIZE_BYTES) {
      form.setError('profileImageDataUrl', {
        type: 'validate',
        message: 'Profile images must be 2MB or smaller.',
      });
      return;
    }

    const reader = new FileReader();
    const nextValue = await new Promise<string>((resolve, reject) => {
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Could not read image file.'));
      reader.readAsDataURL(file);
    });

    form.clearErrors('profileImageDataUrl');
    form.setValue('profileImageDataUrl', nextValue, { shouldDirty: true });
    setSelectedProfileImageFile(file);
  };

  const uploadSelectedProfileImage = async (file: File, nextCoachEmail: string) => {
    let uploadTarget;
    try {
      uploadTarget = await requestCoachAthleteProfileImageUploadUrl({
        coachEmail: nextCoachEmail,
        athleteId: athlete?.athleteId,
        athleteEmail: form.getValues('email').trim(),
        fileName: file.name,
        contentType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
        fileSizeBytes: file.size,
      });
    } catch (error) {
      throw toApiError(error);
    }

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

    return (uploadTarget.objectKey || '').trim();
  };

  const handleSubmit = form.handleSubmit(async (values) => {
    setSubmitError('');
    form.clearErrors();

    const firstName = values.firstName.trim();
    const lastName = values.lastName.trim();
    const email = values.email.trim();
    const displayName = buildDisplayName(firstName, lastName);

    if (!coachEmail.trim()) {
      setSubmitError('Coach email is required before saving athletes.');
      return;
    }

    if (!firstName || !lastName) {
      if (!firstName) {
        form.setError('firstName', { type: 'required', message: 'First name is required.' });
      }
      if (!lastName) {
        form.setError('lastName', { type: 'required', message: 'Last name is required.' });
      }
      return;
    }

    try {
      let profileImageUrl = extractObjectKey(values.profileImageDataUrl.trim());
      const existingImageObjectKey = extractObjectKey(athlete?.profileImageUrl ?? '');

      if (selectedProfileImageFile) {
        profileImageUrl = await uploadSelectedProfileImage(selectedProfileImageFile, coachEmail.trim());
      }

      const payload: AthleteProfileUpsertRequestDto = {
        coachEmail: coachEmail.trim(),
        firstName,
        lastName,
        displayName,
        email,
        phone: values.phone.trim(),
        address: values.city.trim(),
        workplaceName: values.workplaceName.trim(),
        profileImageUrl,
        removeProfileImage: Boolean(isEditMode && !selectedProfileImageFile && values.profileImageDataUrl.trim() === '' && existingImageObjectKey),
        personalBests: {
          fiveKm: parseTimeToSeconds(values.personalBests.fiveKm, '5K PB'),
          tenKm: parseTimeToSeconds(values.personalBests.tenKm, '10K PB'),
          halfMarathon: parseTimeToSeconds(values.personalBests.halfMarathon, 'Half Marathon PB'),
          marathon: parseTimeToSeconds(values.personalBests.marathon, 'Marathon PB'),
        },
        personalRecords: {
          fiveKm: { timeSeconds: parseTimeToSeconds(values.personalBests.fiveKm, '5K PB'), date: values.personalRecordDates.fiveKm, eventLocation: athlete?.personalRecords?.fiveKm?.eventLocation ?? '', notes: athlete?.personalRecords?.fiveKm?.notes ?? '' },
          tenKm: { timeSeconds: parseTimeToSeconds(values.personalBests.tenKm, '10K PB'), date: values.personalRecordDates.tenKm, eventLocation: athlete?.personalRecords?.tenKm?.eventLocation ?? '', notes: athlete?.personalRecords?.tenKm?.notes ?? '' },
          halfMarathon: { timeSeconds: parseTimeToSeconds(values.personalBests.halfMarathon, 'Half Marathon PB'), date: values.personalRecordDates.halfMarathon, eventLocation: athlete?.personalRecords?.halfMarathon?.eventLocation ?? '', notes: athlete?.personalRecords?.halfMarathon?.notes ?? '' },
          marathon: { timeSeconds: parseTimeToSeconds(values.personalBests.marathon, 'Marathon PB'), date: values.personalRecordDates.marathon, eventLocation: athlete?.personalRecords?.marathon?.eventLocation ?? '', notes: athlete?.personalRecords?.marathon?.notes ?? '' },
        },
        base10kPaceSeconds: parseTimeToSeconds(values.base10kPace, 'Base 10K pace'),
        maxHr: parseOptionalPositiveInteger(values.maxHr, 'Max HR'),
      };

      setSubmitting(true);
      await onSubmit(payload);
      onOpenChange(false);
    } catch (err) {
      const fallbackMessage = `Could not save athlete.`;

      if (err instanceof Error) {
        if (/already exists/i.test(err.message) && /email/i.test(err.message)) {
          form.setError('email', { type: 'server', message: err.message });
          setSubmitError(err.message);
        } else if (err.message.startsWith('Could not save athlete. Server returned')) {
          setSubmitError(err.message);
        } else if (err.message === NETWORK_ERROR_MESSAGE) {
          setSubmitError(err.message);
        } else if (err.message.includes('Base 10K pace')) {
          form.setError('base10kPace', { type: 'validate', message: err.message });
          setSubmitError(err.message);
        } else if (err.message.includes('Max HR')) {
          form.setError('maxHr', { type: 'validate', message: err.message });
          setSubmitError(err.message);
        } else if (err.message.includes('5K PB')) {
          form.setError('personalBests.fiveKm', { type: 'validate', message: err.message });
          setSubmitError(err.message);
        } else if (err.message.includes('10K PB')) {
          form.setError('personalBests.tenKm', { type: 'validate', message: err.message });
          setSubmitError(err.message);
        } else if (err.message.includes('Half Marathon PB')) {
          form.setError('personalBests.halfMarathon', { type: 'validate', message: err.message });
          setSubmitError(err.message);
        } else if (err.message.includes('Marathon PB')) {
          form.setError('personalBests.marathon', { type: 'validate', message: err.message });
          setSubmitError(err.message);
        } else {
          setSubmitError(err.message);
        }
      } else {
        setSubmitError(fallbackMessage);
      }
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] flex-col overflow-hidden border-zinc-800 bg-zinc-950 p-0 text-white sm:max-h-[calc(100dvh-4rem)]">
        <DialogHeader className="border-b border-zinc-800 px-4 pb-3 pt-4 sm:px-6 sm:pt-6">
          <DialogTitle>{isEditMode ? 'Edit athlete' : 'Create athlete'}</DialogTitle>
          <DialogDescription className="text-zinc-400">
            Store a coach-owned athlete profile locally for Phase 1 planning workflows.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-4 py-4 pb-8 sm:px-6">
            <AthleteProfileEditorSections
              values={editorValues}
              onFieldChange={(key, value) => {
                const mapping: Partial<Record<keyof AthleteProfileEditorValues, keyof AthleteFormValues | `personalBests.${keyof AthleteFormValues['personalBests']}`>> = {
                  firstName: 'firstName',
                  lastName: 'lastName',
                  email: 'email',
                  phone: 'phone',
                  address: 'city',
                  workplaceName: 'workplaceName',
                  profileImageUrl: 'profileImageDataUrl',
                  basePace: 'base10kPace',
                  maxHr: 'maxHr',
                  pb5k: 'personalBests.fiveKm',
                  pb10k: 'personalBests.tenKm',
                  pbHalf: 'personalBests.halfMarathon',
                  pbMarathon: 'personalBests.marathon',
                  pb5kDate: 'personalRecordDates.fiveKm',
                  pb10kDate: 'personalRecordDates.tenKm',
                  pbHalfDate: 'personalRecordDates.halfMarathon',
                  pbMarathonDate: 'personalRecordDates.marathon',
                };
                const targetKey = mapping[key];
                if (!targetKey) return;
                form.setValue(targetKey as never, value as never, { shouldDirty: true });
                if (key === 'firstName') form.clearErrors('firstName');
                if (key === 'lastName') form.clearErrors('lastName');
                if (key === 'email') form.clearErrors('email');
                if (key === 'maxHr') form.clearErrors('maxHr');
                if (key === 'pb5k') form.clearErrors('personalBests.fiveKm');
                if (key === 'pb10k') form.clearErrors('personalBests.tenKm');
                if (key === 'pbHalf') form.clearErrors('personalBests.halfMarathon');
                if (key === 'pbMarathon') form.clearErrors('personalBests.marathon');
              }}
              onImageSelect={(file) => void handleImageSelect(file)}
              onRemoveImage={() => {
                form.setValue('profileImageDataUrl', '', { shouldDirty: true });
                setSelectedProfileImageFile(null);
              }}
              basePaceOptions={[]}
              showAthleteFields
              emailNote="This email must be the same email connected to Garmin."
              addressNote="Stored in the current backend `address` field temporarily."
              basePaceInputMode="text"
              basePacePlaceholder="3:16"
              maxHrPlaceholder="190"
              basePaceNote="Enter pace as `M:SS`."
              imageNote="JPEG, PNG, or WEBP only. Maximum size: 2MB. The image is uploaded to S3 during save and only the persisted URL is stored with the athlete."
              personalBestsNote="Enter readable race result times. The frontend converts them to seconds for the backend."
              personalBestPlaceholder="HH:MM:SS"
              saving={submitting}
              fieldErrors={{
                firstName: form.formState.errors.firstName?.message,
                lastName: form.formState.errors.lastName?.message,
                email: form.formState.errors.email?.message,
                workplaceName: form.formState.errors.workplaceName?.message,
                maxHr: form.formState.errors.maxHr?.message,
              }}
              basePaceError={form.formState.errors.base10kPace?.message}
              personalBestErrors={{
                pb5k: form.formState.errors.personalBests?.fiveKm?.message,
                pb10k: form.formState.errors.personalBests?.tenKm?.message,
                pbHalf: form.formState.errors.personalBests?.halfMarathon?.message,
                pbMarathon: form.formState.errors.personalBests?.marathon?.message,
              }}
              showPersonalRecordDates
            />

            {submitError ? (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                {submitError}
              </div>
            ) : null}
          </div>

          <DialogFooter className="border-t border-zinc-800 bg-zinc-950/95 px-4 py-4 sm:px-6">
            <Button
              type="button"
              variant="outline"
              className="border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (isEditMode ? 'Saving...' : 'Creating...') : (isEditMode ? 'Save athlete' : 'Create athlete')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
