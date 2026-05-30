import { useEffect, useMemo, useState } from 'react';
import { ImagePlus, Loader2, Upload, X } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Button } from '../components/ui/button';
import { BottomNav } from '../components/BottomNav';
import { createMyProfileImageUploadUrl, fetchMyProfile, removeMyProfileImage, updateMyProfile } from '../api/runcompare';
import { buildApiUrl } from '../api/client';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';
import type { MyProfileDto } from '../api/contracts';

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

function parseOptionalTime(value: string, label: string) {
  const normalized = value.trim();
  if (!normalized) return null;
  const parts = normalized.split(':').map((part) => Number(part));
  if (parts.length !== 3 || parts.some((part) => Number.isNaN(part))) {
    throw new Error(`${label} must use HH:MM:SS format.`);
  }
  if (parts[1] > 59 || parts[2] > 59) {
    throw new Error(`${label} must use HH:MM:SS format.`);
  }
  return (parts[0] * 3600) + (parts[1] * 60) + parts[2];
}

function formatTime(seconds: number | null | undefined) {
  if (seconds == null) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatPace(seconds: number | null | undefined) {
  if (seconds == null || seconds <= 0) return '-';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')} /km`;
}

function toAbsoluteUrl(rawUrl: string) {
  const normalized = rawUrl.trim();
  if (!normalized) return '';
  if (/^https?:\/\//i.test(normalized) || normalized.startsWith('data:image/')) return normalized;
  return buildApiUrl(normalized);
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
  });

  const hydrateFromProfile = (current: MyProfileDto) => {
    setProfile(current);
    setForm({
      firstName: current.firstName || '',
      lastName: current.lastName || '',
      email: current.email || '',
      phone: current.phone || '',
      address: current.address || '',
      workplaceName: current.workplaceName || '',
      profileImageUrl: toAbsoluteUrl(current.profileImageUrl || ''),
      dateOfBirth: current.dateOfBirth || '',
      basePace: current.base10kPaceSeconds == null ? '' : String(current.base10kPaceSeconds),
      maxHr: current.maxHr == null ? '' : String(current.maxHr),
      pb5k: formatTime(current.personalBests.fiveKm),
      pb10k: formatTime(current.personalBests.tenKm),
      pbHalf: formatTime(current.personalBests.halfMarathon),
      pbMarathon: formatTime(current.personalBests.marathon),
    });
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
    if (!selectedImageFile) return form.profileImageUrl.trim();
    const uploadTarget = await createMyProfileImageUploadUrl({
      fileName: selectedImageFile.name,
      contentType: selectedImageFile.type,
      fileSizeBytes: selectedImageFile.size,
    });

    const uploadResponse = await fetch(uploadTarget.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': selectedImageFile.type },
      body: selectedImageFile,
    });

    if (!uploadResponse.ok) {
      throw new Error(`Could not upload image. Upload returned ${uploadResponse.status}.`);
    }

    return uploadTarget.objectKey || uploadTarget.profileImageUrl || form.profileImageUrl.trim();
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

      const profileImageUrl = await uploadImageIfNeeded();
      const updated = await updateMyProfile({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        fullName: `${form.firstName} ${form.lastName}`.trim(),
        email: normalizedEmail,
        profileImageUrl,
        dateOfBirth: form.dateOfBirth,
        phone: form.phone.trim(),
        address: athleteMode ? form.address.trim() : '',
        workplaceName: athleteMode ? form.workplaceName.trim() : '',
        bio: '',
        preferredDistance: '',
        weeklyMileageKm: null,
        notes: '',
        maxPaceSecondsPerKm: null,
        base10kPaceSeconds: athleteMode ? parseOptionalInteger(form.basePace, 'Base pace') : null,
        maxHr: athleteMode ? parseOptionalInteger(form.maxHr, 'Max HR') : null,
        personalRecords: {
          fiveKm: { timeSeconds: null, date: '', eventLocation: '', notes: '' },
          tenKm: { timeSeconds: null, date: '', eventLocation: '', notes: '' },
          halfMarathon: { timeSeconds: null, date: '', eventLocation: '', notes: '' },
          marathon: { timeSeconds: null, date: '', eventLocation: '', notes: '' },
        },
        personalBests: {
          fiveKm: athleteMode ? parseOptionalTime(form.pb5k, '5K PB') : null,
          tenKm: athleteMode ? parseOptionalTime(form.pb10k, '10K PB') : null,
          halfMarathon: athleteMode ? parseOptionalTime(form.pbHalf, 'Half Marathon PB') : null,
          marathon: athleteMode ? parseOptionalTime(form.pbMarathon, 'Marathon PB') : null,
        },
      });

      hydrateFromProfile(updated);
      setSelectedImageFile(null);
      await refresh();
      setSuccess('Profile updated.');
    } catch (err) {
      setError(toApiError(err).message);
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
    return (
      <div className="min-h-screen bg-zinc-950 text-white p-8">
        <div className="max-w-md mx-auto text-center">
          <Loader2 className="w-6 h-6 animate-spin mx-auto mb-3 text-blue-400" />
          <p className="text-sm text-zinc-400">Loading profile...</p>
        </div>
      </div>
    );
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
            <p className="text-xs text-zinc-400">{profile?.role || '-'}</p>
            {athleteMode && profile?.age != null ? <p className="text-xs text-zinc-500">Age: {profile.age}</p> : null}
          </div>
        </Card>

        <Card className="border-zinc-800 bg-zinc-900/60 p-3 space-y-2">
          <p className="text-sm font-semibold">Profile Image</p>
          <div className="rounded-lg border border-dashed border-zinc-700 bg-zinc-900/70 p-2">
            <div className="flex items-center gap-2">
              <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
                {form.profileImageUrl && !imageLoadFailed ? (
                  <img
                    src={form.profileImageUrl}
                    alt="Profile preview"
                    className="h-full w-full object-cover"
                    onError={() => {
                      console.warn('Profile image preview failed to load, showing fallback.');
                      setImageLoadFailed(true);
                    }}
                  />
                ) : (
                  <ImagePlus className="h-5 w-5 text-zinc-500" />
                )}
              </div>
              <div className="space-y-1">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-blue-500 px-2.5 py-1.5 text-xs font-medium text-black hover:bg-blue-400">
                  <Upload className="h-4 w-4" />
                  Upload image
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(event) => {
                      void handleImageSelect(event.target.files?.[0]);
                      event.currentTarget.value = '';
                    }}
                  />
                </label>
                {form.profileImageUrl ? (
                  <Button type="button" variant="ghost" className="h-7 px-2 text-zinc-400 hover:text-white" disabled={saving} onClick={() => void removeImage()}>
                    <X className="mr-1 h-3.5 w-3.5" />
                    Remove image
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </Card>

        <Card className="border-zinc-800 bg-zinc-900/60 p-3 space-y-2">
          <p className="text-sm font-semibold">Personal Details</p>
          <Label>First name</Label>
          <Input value={form.firstName} onChange={(e) => setField('firstName', e.target.value)} className="h-9 border-zinc-700 bg-zinc-900" />
          <Label>Last name</Label>
          <Input value={form.lastName} onChange={(e) => setField('lastName', e.target.value)} className="h-9 border-zinc-700 bg-zinc-900" />
          <Label>Email</Label>
          <Input type="email" value={form.email} onChange={(e) => setField('email', e.target.value)} className="h-9 border-zinc-700 bg-zinc-900" />
          {athleteMode ? (
            <p className="text-xs text-red-300">
              This email must be the same email connected to Garmin.
            </p>
          ) : null}
          <Label>Phone</Label>
          <Input value={form.phone} onChange={(e) => setField('phone', e.target.value)} className="h-9 border-zinc-700 bg-zinc-900" />

          {athleteMode ? (
            <>
              <Label>Address</Label>
              <Input value={form.address} onChange={(e) => setField('address', e.target.value)} className="h-9 border-zinc-700 bg-zinc-900" />
              <Label>Workplace</Label>
              <Input value={form.workplaceName} onChange={(e) => setField('workplaceName', e.target.value)} className="h-9 border-zinc-700 bg-zinc-900" />
              <Label>Date of birth</Label>
              <Input type="date" value={form.dateOfBirth} onChange={(e) => setField('dateOfBirth', e.target.value)} className="h-9 border-zinc-700 bg-zinc-900" />
              <p className="text-xs text-zinc-500">Age: {profile?.age ?? '-'}</p>
            </>
          ) : null}
        </Card>

        {athleteMode ? (
          <>
            <Card className="border-zinc-800 bg-zinc-900/60 p-3 space-y-2">
              <p className="text-sm font-semibold">Running Details</p>
              <Label>Base pace</Label>
              <select
                value={form.basePace}
                onChange={(e) => setField('basePace', e.target.value)}
                className="h-9 w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100"
              >
                <option value="">Select base pace</option>
                {basePaceOptions.map((seconds) => (
                  <option key={seconds} value={String(seconds)}>
                    {`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} /km`}
                  </option>
                ))}
              </select>
              <p className="text-xs text-zinc-500">Current: {formatPace(Number(form.basePace) || null)}</p>
              <Label>Max heart rate</Label>
              <Input value={form.maxHr} onChange={(e) => setField('maxHr', e.target.value)} className="h-9 border-zinc-700 bg-zinc-900" />
            </Card>

            <Card className="border-zinc-800 bg-zinc-900/60 p-3 space-y-2">
              <p className="text-sm font-semibold">Personal Bests</p>
              <Label>5K PB (HH:MM:SS)</Label>
              <Input value={form.pb5k} onChange={(e) => setField('pb5k', e.target.value)} className="h-9 border-zinc-700 bg-zinc-900" />
              <Label>10K PB (HH:MM:SS)</Label>
              <Input value={form.pb10k} onChange={(e) => setField('pb10k', e.target.value)} className="h-9 border-zinc-700 bg-zinc-900" />
              <Label>Half Marathon PB (HH:MM:SS)</Label>
              <Input value={form.pbHalf} onChange={(e) => setField('pbHalf', e.target.value)} className="h-9 border-zinc-700 bg-zinc-900" />
              <Label>Marathon PB (HH:MM:SS)</Label>
              <Input value={form.pbMarathon} onChange={(e) => setField('pbMarathon', e.target.value)} className="h-9 border-zinc-700 bg-zinc-900" />
            </Card>
          </>
        ) : null}

        {error ? <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</Card> : null}
        {success ? <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</Card> : null}

        <Button type="button" onClick={() => void submit()} disabled={saving} className="w-full">
          {saving ? 'Saving...' : 'Save profile'}
        </Button>
      </div>

      <BottomNav />
    </div>
  );
}
