import { ImagePlus, Upload, X } from 'lucide-react';

import { DateInputField } from '../DateRangeFields';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

export type AthleteProfileEditorValues = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  workplaceName: string;
  profileImageUrl: string;
  dateOfBirth?: string;
  basePace: string;
  maxHr: string;
  pb5k: string;
  pb10k: string;
  pbHalf: string;
  pbMarathon: string;
  pb5kDate?: string;
  pb10kDate?: string;
  pbHalfDate?: string;
  pbMarathonDate?: string;
  goalName?: string;
  goalDate?: string;
  goalTargetTime?: string;
};

type PersonalBestErrors = Partial<Record<'pb5k' | 'pb10k' | 'pbHalf' | 'pbMarathon', string>>;
type FieldErrors = Partial<Record<'firstName' | 'lastName' | 'email' | 'phone' | 'address' | 'workplaceName' | 'maxHr' | 'goalTargetTime', string>>;

type AthleteProfileEditorSectionsProps = {
  values: AthleteProfileEditorValues;
  onFieldChange: (key: keyof AthleteProfileEditorValues, value: string) => void;
  onImageSelect: (file?: File) => void | Promise<void>;
  onRemoveImage: () => void;
  basePaceOptions: number[];
  showAthleteFields: boolean;
  showDateOfBirth?: boolean;
  showAddress?: boolean;
  showWorkplace?: boolean;
  emailNote?: string;
  addressNote?: string;
  basePaceNote?: string;
  imageNote?: string;
  imageDisabled?: boolean;
  saving?: boolean;
  basePaceError?: string;
  personalBestErrors?: PersonalBestErrors;
  fieldErrors?: FieldErrors;
  showDisplayNamePreview?: boolean;
  displayNameLabel?: string;
  displayNameFallback?: string;
  basePaceInputMode?: 'select' | 'text';
  basePacePlaceholder?: string;
  maxHrPlaceholder?: string;
  personalBestsNote?: string;
  personalBestPlaceholder?: string;
  showGoalFields?: boolean;
  showPersonalRecordDates?: boolean;
};

function formatPaceOption(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} /km`;
}

export function AthleteProfileEditorSections({
  values,
  onFieldChange,
  onImageSelect,
  onRemoveImage,
  basePaceOptions,
  showAthleteFields,
  showDateOfBirth = false,
  showAddress = true,
  showWorkplace = true,
  emailNote,
  addressNote,
  basePaceNote,
  imageNote = 'JPEG, PNG, or WEBP only. Maximum size: 2MB.',
  imageDisabled = false,
  saving = false,
  basePaceError,
  personalBestErrors,
  fieldErrors,
  showDisplayNamePreview = true,
  displayNameLabel = 'Display name',
  displayNameFallback = 'First name + Last name',
  basePaceInputMode = 'select',
  basePacePlaceholder,
  maxHrPlaceholder,
  personalBestsNote = 'Use the format shown under each race. Leave optional results empty if unknown.',
  personalBestPlaceholder = 'HH:MM:SS',
  showGoalFields = false,
  showPersonalRecordDates = false,
}: AthleteProfileEditorSectionsProps) {
  const displayNamePreview = [values.firstName.trim(), values.lastName.trim()].filter(Boolean).join(' ').trim();

  return (
    <>
      <Card className="border-zinc-800 bg-zinc-900/60 p-3 space-y-2">
        <p className="text-sm font-semibold">Profile Image</p>
        <div className="rounded-lg border border-dashed border-zinc-700 bg-zinc-900/70 p-3">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
              {values.profileImageUrl ? (
                <img src={values.profileImageUrl} alt="Profile preview" className="h-full w-full object-cover" />
              ) : (
                <ImagePlus className="h-6 w-6 text-zinc-500" />
              )}
            </div>
            <div className="flex-1 space-y-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-blue-500 px-3 py-2 text-sm font-medium text-black hover:bg-blue-400">
                <Upload className="h-4 w-4" />
                Upload image
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  disabled={imageDisabled}
                  onChange={(event) => {
                    void onImageSelect(event.target.files?.[0]);
                    event.currentTarget.value = '';
                  }}
                />
              </label>
              {values.profileImageUrl ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-zinc-400 hover:text-white"
                  disabled={saving}
                  onClick={onRemoveImage}
                >
                  <X className="mr-1 h-4 w-4" />
                  Remove image
                </Button>
              ) : null}
              <p className="text-xs text-zinc-500">{imageNote}</p>
            </div>
          </div>
        </div>
      </Card>

      {showDisplayNamePreview ? (
        <Card className="border-zinc-800 bg-zinc-900/60 px-3 py-2">
          <p className="mb-1 text-xs uppercase tracking-wide text-zinc-500">{displayNameLabel}</p>
          <p className="text-sm text-zinc-200">
            {displayNamePreview || displayNameFallback}
          </p>
        </Card>
      ) : null}

      <Card className="border-zinc-800 bg-zinc-900/60 p-3 space-y-3">
        <p className="text-sm font-semibold">Personal Details</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>First name</Label>
            <Input value={values.firstName} onChange={(e) => onFieldChange('firstName', e.target.value)} className="border-zinc-700 bg-zinc-900" />
            {fieldErrors?.firstName ? <p className="text-xs text-red-300">{fieldErrors.firstName}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label>Last name</Label>
            <Input value={values.lastName} onChange={(e) => onFieldChange('lastName', e.target.value)} className="border-zinc-700 bg-zinc-900" />
            {fieldErrors?.lastName ? <p className="text-xs text-red-300">{fieldErrors.lastName}</p> : null}
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Email</Label>
            <Input type="email" value={values.email} onChange={(e) => onFieldChange('email', e.target.value)} className="border-zinc-700 bg-zinc-900" />
            {emailNote ? <p className="text-xs text-red-300">{emailNote}</p> : null}
            {fieldErrors?.email ? <p className="text-xs text-red-300">{fieldErrors.email}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label>Phone</Label>
            <Input value={values.phone} onChange={(e) => onFieldChange('phone', e.target.value)} className="border-zinc-700 bg-zinc-900" />
            {fieldErrors?.phone ? <p className="text-xs text-red-300">{fieldErrors.phone}</p> : null}
          </div>
          {showAddress ? (
            <div className="space-y-1.5">
              <Label>Address</Label>
              <Input value={values.address} onChange={(e) => onFieldChange('address', e.target.value)} className="border-zinc-700 bg-zinc-900" />
              {addressNote ? <p className="text-xs text-zinc-500">{addressNote}</p> : null}
              {fieldErrors?.address ? <p className="text-xs text-red-300">{fieldErrors.address}</p> : null}
            </div>
          ) : null}
          {showWorkplace ? (
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Workplace</Label>
              <Input value={values.workplaceName} onChange={(e) => onFieldChange('workplaceName', e.target.value)} className="border-zinc-700 bg-zinc-900" />
              {fieldErrors?.workplaceName ? <p className="text-xs text-red-300">{fieldErrors.workplaceName}</p> : null}
            </div>
          ) : null}
          {showDateOfBirth ? (
            <div className="space-y-1.5 sm:col-span-2">
              <DateInputField
                label="Date of birth"
                value={values.dateOfBirth ?? ''}
                onChange={(value) => onFieldChange('dateOfBirth', value)}
                className="w-full min-w-0 max-w-full"
              />
            </div>
          ) : null}
        </div>
      </Card>

      {showAthleteFields ? (
        <>
          <Card className="border-zinc-800 bg-zinc-900/60 p-3 space-y-2">
            <p className="text-sm font-semibold">Running Details</p>
            <Label>Base pace</Label>
            {basePaceInputMode === 'text' ? (
              <Input
                value={values.basePace}
                onChange={(e) => onFieldChange('basePace', e.target.value)}
                placeholder={basePacePlaceholder}
                className="border-zinc-700 bg-zinc-900"
              />
            ) : (
              <select
                value={values.basePace}
                onChange={(e) => onFieldChange('basePace', e.target.value)}
                className="h-10 w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
              >
                <option value="">Select base pace</option>
                {basePaceOptions.map((seconds) => (
                  <option key={seconds} value={String(seconds)}>
                    {formatPaceOption(seconds)}
                  </option>
                ))}
              </select>
            )}
            {basePaceNote ? <p className="text-xs text-zinc-500">{basePaceNote}</p> : null}
            {basePaceError ? <p className="text-xs text-red-300">{basePaceError}</p> : null}
            <Label>Max HR</Label>
            <Input value={values.maxHr} onChange={(e) => onFieldChange('maxHr', e.target.value)} placeholder={maxHrPlaceholder} className="border-zinc-700 bg-zinc-900" />
            {fieldErrors?.maxHr ? <p className="text-xs text-red-300">{fieldErrors.maxHr}</p> : null}
          </Card>

          <Card className="border-zinc-800 bg-zinc-900/60 p-3 space-y-3">
            <div>
              <p className="text-sm font-semibold">Personal Bests</p>
              <p className="text-xs text-zinc-500">{personalBestsNote}</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>5K PB</Label>
                <Input value={values.pb5k} onChange={(e) => onFieldChange('pb5k', e.target.value)} placeholder="26:32" className="border-zinc-700 bg-zinc-900" />
                {showPersonalRecordDates ? (
                  <DateInputField label="5K result date" value={values.pb5kDate ?? ''} onChange={(value) => onFieldChange('pb5kDate', value)} />
                ) : null}
                <p className="text-xs text-zinc-500">Use mm:ss, for example 26:32. Leave empty if unknown.</p>
                {personalBestErrors?.pb5k ? <p className="text-xs text-red-300">{personalBestErrors.pb5k}</p> : null}
              </div>
              <div className="space-y-1.5">
                <Label>10K PB</Label>
                <Input value={values.pb10k} onChange={(e) => onFieldChange('pb10k', e.target.value)} placeholder="54:28" className="border-zinc-700 bg-zinc-900" />
                {showPersonalRecordDates ? (
                  <DateInputField label="10K result date" value={values.pb10kDate ?? ''} onChange={(value) => onFieldChange('pb10kDate', value)} />
                ) : null}
                <p className="text-xs text-zinc-500">Use mm:ss, for example 54:28. Leave empty if unknown.</p>
                {personalBestErrors?.pb10k ? <p className="text-xs text-red-300">{personalBestErrors.pb10k}</p> : null}
              </div>
              <div className="space-y-1.5">
                <Label>Half Marathon PB</Label>
                <Input value={values.pbHalf} onChange={(e) => onFieldChange('pbHalf', e.target.value)} placeholder="2:05:56" className="border-zinc-700 bg-zinc-900" />
                {showPersonalRecordDates ? (
                  <DateInputField label="Half Marathon result date" value={values.pbHalfDate ?? ''} onChange={(value) => onFieldChange('pbHalfDate', value)} />
                ) : null}
                <p className="text-xs text-zinc-500">Use h:mm:ss, for example 2:05:56. Leave empty if unknown.</p>
                {personalBestErrors?.pbHalf ? <p className="text-xs text-red-300">{personalBestErrors.pbHalf}</p> : null}
              </div>
              <div className="space-y-1.5">
                <Label>Marathon PB</Label>
                <Input value={values.pbMarathon} onChange={(e) => onFieldChange('pbMarathon', e.target.value)} placeholder="4:30:00" className="border-zinc-700 bg-zinc-900" />
                {showPersonalRecordDates ? (
                  <DateInputField label="Marathon result date" value={values.pbMarathonDate ?? ''} onChange={(value) => onFieldChange('pbMarathonDate', value)} />
                ) : null}
                <p className="text-xs text-zinc-500">Use h:mm:ss, for example 4:30:00. Leave empty if unknown.</p>
                {personalBestErrors?.pbMarathon ? <p className="text-xs text-red-300">{personalBestErrors.pbMarathon}</p> : null}
              </div>
            </div>
          </Card>

          {showGoalFields ? (
            <Card className="border-zinc-800 bg-zinc-900/60 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold">Next Goal</p>
                <p className="text-xs text-zinc-500">Set the race or target shown on your Dashboard.</p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Goal name</Label>
                  <Input
                    value={values.goalName ?? ''}
                    onChange={(event) => onFieldChange('goalName', event.target.value)}
                    placeholder="Marathon Sevilla"
                    className="border-zinc-700 bg-zinc-900"
                  />
                </div>
                <div className="space-y-1.5">
                  <DateInputField
                    label="Goal date"
                    value={values.goalDate ?? ''}
                    onChange={(value) => onFieldChange('goalDate', value)}
                    className="w-full min-w-0 max-w-full"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Target time</Label>
                  <Input
                    value={values.goalTargetTime ?? ''}
                    onChange={(event) => onFieldChange('goalTargetTime', event.target.value)}
                    placeholder="1:55:00"
                    className="border-zinc-700 bg-zinc-900"
                  />
                  <p className="text-xs text-zinc-500">Use h:mm:ss or mm:ss, for example 1:55:00. Leave empty if unknown.</p>
                  {fieldErrors?.goalTargetTime ? <p className="text-xs text-red-300">{fieldErrors.goalTargetTime}</p> : null}
                </div>
              </div>
            </Card>
          ) : null}
        </>
      ) : null}
    </>
  );
}
