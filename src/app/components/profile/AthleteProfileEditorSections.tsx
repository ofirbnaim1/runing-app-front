import { useId, type ComponentProps } from 'react';
import { ImagePlus, Upload, X } from 'lucide-react';

import { DateInputField } from '../DateRangeFields';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { formatPace } from '../../utils/formatters';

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
  /** D5 resting heart rate (bpm), shown with showHeartRateTrainingFields. */
  restingHr?: string;
  /** D5 lactate-threshold heart rate (bpm), shown with showHeartRateTrainingFields. */
  lthr?: string;
};

type PersonalBestErrors = Partial<Record<'pb5k' | 'pb10k' | 'pbHalf' | 'pbMarathon', string>>;
type FieldErrors = Partial<Record<'firstName' | 'lastName' | 'email' | 'phone' | 'address' | 'workplaceName' | 'maxHr' | 'restingHr' | 'lthr' | 'goalTargetTime', string>>;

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
  /** D5: Resting HR and LTHR inputs next to Max HR (athlete Profile screen). Default off. */
  showHeartRateTrainingFields?: boolean;
  /** Hide the image card when the screen renders its own photo controls. Default shown. */
  showImageSection?: boolean;
  /** `glass` renders the cards with the Glass surface classes (Profile screen). Default `legacy`. */
  surface?: 'legacy' | 'glass';
};

// Glass look for the shadcn Input (its own utilities beat the layered g-input class).
const GLASS_INPUT_CLASS = 'h-[46px] rounded-g-sm border-g-hair bg-black/30 px-3.5 text-[13.5px] text-g-text shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]';
const LEGACY_INPUT_CLASS = 'border-zinc-700 bg-zinc-900';

function GlassSurfaceDiv(props: ComponentProps<'div'>) {
  return <div {...props} />;
}

function formatPaceOption(seconds: number) {
  return formatPace(seconds);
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
  showHeartRateTrainingFields = false,
  showImageSection = true,
  surface = 'legacy',
}: AthleteProfileEditorSectionsProps) {
  const displayNamePreview = [values.firstName.trim(), values.lastName.trim()].filter(Boolean).join(' ').trim();
  const uid = useId();
  const glass = surface === 'glass';
  // Glass cards are plain divs: the shadcn Card utilities (bg-card, rounded-xl) would beat g-glass / g-card.
  const Surface = glass ? GlassSurfaceDiv : Card;
  const inputClass = glass ? GLASS_INPUT_CLASS : LEGACY_INPUT_CLASS;
  const cardClass = (legacy: string) => (glass ? 'g-glass g-card g-pad-md flex min-w-0 flex-col gap-3' : legacy);
  const titleClass = glass ? 'g-h3' : 'text-sm font-semibold';
  const errorClass = glass ? 'text-xs text-[var(--g-negative)]' : 'text-xs text-red-300';
  const fieldId = (key: string) => `${uid}-${key}`;
  // id + error wiring for an input; the error paragraph uses `${id}-error`.
  const field = (key: string, error?: string) => ({
    id: fieldId(key),
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${fieldId(key)}-error` : undefined,
  });
  const errorText = (key: string, error?: string) => (error
    ? <p id={`${fieldId(key)}-error`} className={errorClass} role="alert">{error}</p>
    : null);

  return (
    <>
      {showImageSection ? (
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
      ) : null}

      {showDisplayNamePreview ? (
        <Surface className={glass ? 'g-glass g-card g-pad-sm' : 'border-zinc-800 bg-zinc-900/60 px-3 py-2'}>
          <p className="mb-1 text-xs uppercase tracking-wide text-zinc-500">{displayNameLabel}</p>
          <p className="text-sm text-zinc-200">
            {displayNamePreview || displayNameFallback}
          </p>
        </Surface>
      ) : null}

      <Surface className={cardClass('border-zinc-800 bg-zinc-900/60 p-3 space-y-3')}>
        <p className={titleClass}>Personal Details</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={fieldId('firstName')}>First name</Label>
            <Input {...field('firstName', fieldErrors?.firstName)} value={values.firstName} onChange={(e) => onFieldChange('firstName', e.target.value)} className={inputClass} />
            {errorText('firstName', fieldErrors?.firstName)}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={fieldId('lastName')}>Last name</Label>
            <Input {...field('lastName', fieldErrors?.lastName)} value={values.lastName} onChange={(e) => onFieldChange('lastName', e.target.value)} className={inputClass} />
            {errorText('lastName', fieldErrors?.lastName)}
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={fieldId('email')}>Email</Label>
            <Input type="email" autoComplete="email" {...field('email', fieldErrors?.email)} value={values.email} onChange={(e) => onFieldChange('email', e.target.value)} className={inputClass} />
            {emailNote ? <p className={glass ? 'text-xs text-[var(--g-warning)]' : 'text-xs text-red-300'}>{emailNote}</p> : null}
            {errorText('email', fieldErrors?.email)}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={fieldId('phone')}>Phone</Label>
            <Input {...field('phone', fieldErrors?.phone)} value={values.phone} onChange={(e) => onFieldChange('phone', e.target.value)} className={inputClass} />
            {errorText('phone', fieldErrors?.phone)}
          </div>
          {showAddress ? (
            <div className="space-y-1.5">
              <Label htmlFor={fieldId('address')}>Address</Label>
              <Input {...field('address', fieldErrors?.address)} value={values.address} onChange={(e) => onFieldChange('address', e.target.value)} className={inputClass} />
              {addressNote ? <p className="text-xs text-zinc-500">{addressNote}</p> : null}
              {errorText('address', fieldErrors?.address)}
            </div>
          ) : null}
          {showWorkplace ? (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={fieldId('workplaceName')}>Workplace</Label>
              <Input {...field('workplaceName', fieldErrors?.workplaceName)} value={values.workplaceName} onChange={(e) => onFieldChange('workplaceName', e.target.value)} className={inputClass} />
              {errorText('workplaceName', fieldErrors?.workplaceName)}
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
      </Surface>

      {showAthleteFields ? (
        <>
          <Surface className={cardClass('border-zinc-800 bg-zinc-900/60 p-3 space-y-2')} id={glass ? 'running-details' : undefined}>
            <p className={titleClass}>Running Details</p>
            <Label htmlFor={fieldId('basePace')}>Base pace</Label>
            {basePaceInputMode === 'text' ? (
              <Input
                {...field('basePace', basePaceError)}
                value={values.basePace}
                onChange={(e) => onFieldChange('basePace', e.target.value)}
                placeholder={basePacePlaceholder}
                className={inputClass}
              />
            ) : (
              <select
                {...field('basePace', basePaceError)}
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
            {errorText('basePace', basePaceError)}
            {showHeartRateTrainingFields ? (
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Label htmlFor={fieldId('maxHr')}>Max HR</Label>
                  <Input inputMode="numeric" {...field('maxHr', fieldErrors?.maxHr)} value={values.maxHr} onChange={(e) => onFieldChange('maxHr', e.target.value)} placeholder={maxHrPlaceholder ?? '188'} className={inputClass} />
                  {errorText('maxHr', fieldErrors?.maxHr)}
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Label htmlFor={fieldId('restingHr')}>Resting HR</Label>
                  <Input inputMode="numeric" {...field('restingHr', fieldErrors?.restingHr)} value={values.restingHr ?? ''} onChange={(e) => onFieldChange('restingHr', e.target.value)} placeholder="50" className={inputClass} />
                  {errorText('restingHr', fieldErrors?.restingHr)}
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Label htmlFor={fieldId('lthr')}>LTHR</Label>
                  <Input inputMode="numeric" {...field('lthr', fieldErrors?.lthr)} value={values.lthr ?? ''} onChange={(e) => onFieldChange('lthr', e.target.value)} placeholder="170" className={inputClass} />
                  {errorText('lthr', fieldErrors?.lthr)}
                </div>
                <p className="text-xs text-zinc-500 sm:col-span-3">
                  Beats per minute. Resting HR 25–120, LTHR (lactate-threshold heart rate) 80–230, and resting &lt; LTHR &lt; max. Leave empty if unknown.
                </p>
              </div>
            ) : (
              <>
                <Label htmlFor={fieldId('maxHr')}>Max HR</Label>
                <Input {...field('maxHr', fieldErrors?.maxHr)} value={values.maxHr} onChange={(e) => onFieldChange('maxHr', e.target.value)} placeholder={maxHrPlaceholder} className={inputClass} />
                {errorText('maxHr', fieldErrors?.maxHr)}
              </>
            )}
          </Surface>

          <Surface className={cardClass('border-zinc-800 bg-zinc-900/60 p-3 space-y-3')}>
            <div>
              <p className={titleClass}>Personal Bests</p>
              <p className="text-xs text-zinc-500">{personalBestsNote}</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={fieldId('pb5k')}>5K PB</Label>
                <Input {...field('pb5k', personalBestErrors?.pb5k)} value={values.pb5k} onChange={(e) => onFieldChange('pb5k', e.target.value)} placeholder="26:32" className={inputClass} />
                {showPersonalRecordDates ? (
                  <DateInputField label="5K result date" value={values.pb5kDate ?? ''} onChange={(value) => onFieldChange('pb5kDate', value)} />
                ) : null}
                <p className="text-xs text-zinc-500">Use mm:ss, for example 26:32. Leave empty if unknown.</p>
                {errorText('pb5k', personalBestErrors?.pb5k)}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={fieldId('pb10k')}>10K PB</Label>
                <Input {...field('pb10k', personalBestErrors?.pb10k)} value={values.pb10k} onChange={(e) => onFieldChange('pb10k', e.target.value)} placeholder="54:28" className={inputClass} />
                {showPersonalRecordDates ? (
                  <DateInputField label="10K result date" value={values.pb10kDate ?? ''} onChange={(value) => onFieldChange('pb10kDate', value)} />
                ) : null}
                <p className="text-xs text-zinc-500">Use mm:ss, for example 54:28. Leave empty if unknown.</p>
                {errorText('pb10k', personalBestErrors?.pb10k)}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={fieldId('pbHalf')}>Half Marathon PB</Label>
                <Input {...field('pbHalf', personalBestErrors?.pbHalf)} value={values.pbHalf} onChange={(e) => onFieldChange('pbHalf', e.target.value)} placeholder="2:05:56" className={inputClass} />
                {showPersonalRecordDates ? (
                  <DateInputField label="Half Marathon result date" value={values.pbHalfDate ?? ''} onChange={(value) => onFieldChange('pbHalfDate', value)} />
                ) : null}
                <p className="text-xs text-zinc-500">Use h:mm:ss, for example 2:05:56. Leave empty if unknown.</p>
                {errorText('pbHalf', personalBestErrors?.pbHalf)}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={fieldId('pbMarathon')}>Marathon PB</Label>
                <Input {...field('pbMarathon', personalBestErrors?.pbMarathon)} value={values.pbMarathon} onChange={(e) => onFieldChange('pbMarathon', e.target.value)} placeholder="4:30:00" className={inputClass} />
                {showPersonalRecordDates ? (
                  <DateInputField label="Marathon result date" value={values.pbMarathonDate ?? ''} onChange={(value) => onFieldChange('pbMarathonDate', value)} />
                ) : null}
                <p className="text-xs text-zinc-500">Use h:mm:ss, for example 4:30:00. Leave empty if unknown.</p>
                {errorText('pbMarathon', personalBestErrors?.pbMarathon)}
              </div>
            </div>
          </Surface>

          {showGoalFields ? (
            <Surface className={cardClass('border-zinc-800 bg-zinc-900/60 p-3 space-y-3')}>
              <div>
                <p className={titleClass}>Next Goal</p>
                <p className="text-xs text-zinc-500">Set the race or target shown on your Dashboard.</p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor={fieldId('goalName')}>Goal name</Label>
                  <Input
                    id={fieldId('goalName')}
                    value={values.goalName ?? ''}
                    onChange={(event) => onFieldChange('goalName', event.target.value)}
                    placeholder="Marathon Sevilla"
                    className={inputClass}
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
                  <Label htmlFor={fieldId('goalTargetTime')}>Target time</Label>
                  <Input
                    {...field('goalTargetTime', fieldErrors?.goalTargetTime)}
                    value={values.goalTargetTime ?? ''}
                    onChange={(event) => onFieldChange('goalTargetTime', event.target.value)}
                    placeholder="1:55:00"
                    className={inputClass}
                  />
                  <p className="text-xs text-zinc-500">Use h:mm:ss or mm:ss, for example 1:55:00. Leave empty if unknown.</p>
                  {errorText('goalTargetTime', fieldErrors?.goalTargetTime)}
                </div>
              </div>
            </Surface>
          ) : null}
        </>
      ) : null}
    </>
  );
}
