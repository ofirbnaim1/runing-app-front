import { useEffect, useState } from 'react';
import { ImagePlus, Upload, X } from 'lucide-react';
import { useForm } from 'react-hook-form';
import type {
  AthleteProfileDto,
  AthleteProfileUpsertRequestDto,
} from '../../api/planning-contracts';
import { requestCoachAthleteProfileImageUploadUrl } from '../../api/coach';
import { toApiError } from '../../api/client';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '../ui/form';
import { Input } from '../ui/input';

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
        } else if (err.message.startsWith('Could not reach the API')) {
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
      <DialogContent className="bg-zinc-950 border-zinc-800 text-white max-h-[calc(100vh-7rem)] sm:max-h-[calc(100vh-4rem)] overflow-hidden p-0 flex flex-col">
        <DialogHeader className="px-6 pt-6 pb-3 border-b border-zinc-800">
          <DialogTitle>{isEditMode ? 'Edit athlete' : 'Create athlete'}</DialogTitle>
          <DialogDescription className="text-zinc-400">
            Store a coach-owned athlete profile locally for Phase 1 planning workflows.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 overflow-y-auto px-6 py-4 pb-8 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="firstName"
                  rules={{
                    validate: (value) => value.trim() ? true : 'First name is required.',
                  }}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>First name</FormLabel>
                      <FormControl>
                        <Input {...field} className="border-zinc-700 bg-zinc-900 text-white" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="lastName"
                  rules={{
                    validate: (value) => value.trim() ? true : 'Last name is required.',
                  }}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Last name</FormLabel>
                      <FormControl>
                        <Input {...field} className="border-zinc-700 bg-zinc-900 text-white" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2">
                <p className="text-xs uppercase tracking-wide text-zinc-500 mb-1">Display name</p>
                <p className="text-sm text-zinc-200">
                  {buildDisplayName(form.watch('firstName'), form.watch('lastName')) || 'First name + Last name'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="email"
                  rules={{
                    required: 'Email is required.',
                    validate: (value) => value.trim() ? true : 'Email is required.',
                  }}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email</FormLabel>
                      <FormControl>
                        <Input {...field} type="email" className="border-zinc-700 bg-zinc-900 text-white" />
                      </FormControl>
                      <p className="text-xs text-red-300">
                        This email must be the same email connected to Garmin.
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="phone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Phone</FormLabel>
                      <FormControl>
                        <Input {...field} className="border-zinc-700 bg-zinc-900 text-white" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="city"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>City</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="Tel Aviv"
                        className="border-zinc-700 bg-zinc-900 text-white"
                      />
                    </FormControl>
                    <p className="text-xs text-zinc-500">Stored in the current backend `address` field temporarily.</p>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="workplaceName"
                rules={{
                  validate: (value) => value.trim().length <= 120 || 'Workplace must be 120 characters or fewer.',
                }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Workplace</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="e.g. Microsoft, Google, Local Running Club"
                        className="border-zinc-700 bg-zinc-900 text-white"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="profileImageDataUrl"
                render={() => (
                  <FormItem>
                    <FormLabel>Profile image</FormLabel>
                    <div className="rounded-xl border border-dashed border-zinc-700 bg-zinc-900/70 p-4">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                        <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
                          {profileImagePreview ? (
                            <img
                              src={profileImagePreview}
                              alt="Profile preview"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <ImagePlus className="w-6 h-6 text-zinc-500" />
                          )}
                        </div>
                        <div className="flex-1 space-y-2">
                          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-blue-500 px-3 py-2 text-sm font-medium text-black hover:bg-blue-400">
                            <Upload className="w-4 h-4" />
                            Upload image
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(event) => {
                                void handleImageSelect(event.target.files?.[0]);
                                event.currentTarget.value = '';
                              }}
                            />
                          </label>
                          {profileImagePreview && (
                            <Button
                              type="button"
                              variant="ghost"
                              className="text-zinc-400 hover:text-white"
                              onClick={() => {
                                form.setValue('profileImageDataUrl', '', { shouldDirty: true });
                                setSelectedProfileImageFile(null);
                              }}
                            >
                              <X className="w-4 h-4 mr-1" />
                              Remove image
                            </Button>
                          )}
                          <p className="text-xs text-zinc-500">
                            JPEG, PNG, or WEBP only. Maximum size: 2MB. The image is uploaded to S3 during save and only the persisted URL is stored with the athlete.
                          </p>
                        </div>
                      </div>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="base10kPace"
                  rules={{
                    validate: (value) => validateOptionalTimeString(value, 'Base 10K pace'),
                  }}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Base 10K pace</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          placeholder="3:16"
                          className="border-zinc-700 bg-zinc-900 text-white"
                        />
                      </FormControl>
                      <p className="text-xs text-zinc-500">Enter pace as `M:SS`.</p>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="maxHr"
                  rules={{
                    validate: (value) => validateOptionalPositiveIntegerString(value, 'Max HR'),
                  }}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Max HR</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          inputMode="numeric"
                          placeholder="190"
                          className="border-zinc-700 bg-zinc-900 text-white"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="space-y-3">
                <div>
                  <p className="text-sm font-medium text-white">Personal bests</p>
                  <p className="text-xs text-zinc-500">Enter readable race result times. The frontend converts them to seconds for the backend.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="personalBests.fiveKm"
                    rules={{
                      validate: (value) => validateOptionalTimeString(value, '5K PB'),
                    }}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>5K PB</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            placeholder="16:30"
                            className="border-zinc-700 bg-zinc-900 text-white"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="personalBests.tenKm"
                    rules={{
                      validate: (value) => validateOptionalTimeString(value, '10K PB'),
                    }}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>10K PB</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            placeholder="32:53"
                            className="border-zinc-700 bg-zinc-900 text-white"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="personalBests.halfMarathon"
                    rules={{
                      validate: (value) => validateOptionalTimeString(value, 'Half Marathon PB'),
                    }}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Half Marathon PB</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            placeholder="1:11:47"
                            className="border-zinc-700 bg-zinc-900 text-white"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="personalBests.marathon"
                    rules={{
                      validate: (value) => validateOptionalTimeString(value, 'Marathon PB'),
                    }}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Marathon PB</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            placeholder="2:37:00"
                            className="border-zinc-700 bg-zinc-900 text-white"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>

              {submitError && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                  {submitError}
                </div>
              )}
            </div>

            <DialogFooter className="px-6 py-4 border-t border-zinc-800 bg-zinc-950/95">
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
        </Form>
      </DialogContent>
    </Dialog>
  );
}
