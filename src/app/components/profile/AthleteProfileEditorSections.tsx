import { useId, type ComponentProps, type ElementType, type ReactNode } from 'react';
import { ImagePlus, Upload, X } from 'lucide-react';

import { DateInputField } from '../DateRangeFields';
import { DurationField } from '../DurationField';
import { Button } from '../ui/button';
import { CollapsibleCard, GlassCard, ToneBadge } from '../glass';
import { personalRecordApprovalLabel } from '../../utils/athleteMetrics';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { formatPace } from '../../utils/formatters';
import { PROFILE_IMAGE_ACCEPT } from '../../utils/profileImage';
import { t } from '../../i18n/i18n.ts';
import { goalPaceHint } from '../../utils/editSheets.ts';
import { AppSelect } from '../ui/app-select';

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

export type EditorSection = 'personal' | 'running' | 'bests' | 'goal';

type PersonalBestErrors = Partial<Record<'pb5k' | 'pb10k' | 'pb15k' | 'pbHalf' | 'pbMarathon', string>>;
export type RequiredEditorField = 'firstName' | 'lastName' | 'email' | 'basePace';
type FieldErrors = Partial<Record<'firstName' | 'lastName' | 'email' | 'phone' | 'address' | 'workplaceName' | 'maxHr' | 'restingHr' | 'lthr' | 'goalTargetTime', string>>;
/** Status lines under the training anchors, e.g. a value that waits for the coach. */
type TrainingFieldNotes = Partial<Record<'basePace' | 'maxHr' | 'restingHr' | 'lthr', string>>;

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
  /** Fields that must be filled: their label gets a red asterisk and `aria-required`. */
  requiredFields?: ReadonlyArray<RequiredEditorField>;
  showDisplayNamePreview?: boolean;
  displayNameLabel?: string;
  displayNameFallback?: string;
  basePaceInputMode?: 'select' | 'text';
  basePacePlaceholder?: string;
  maxHrPlaceholder?: string;
  personalBestsNote?: string;
  personalBestPlaceholder?: string;
  showGoalFields?: boolean;
  /** Line under the Running Details title (e.g. that these values go to the coach for approval). */
  runningDetailsNote?: string;
  trainingFieldNotes?: TrainingFieldNotes;
  showPersonalRecordDates?: boolean;
  /** Coach approval state of each saved personal record ('pending' / 'rejected'); missing = confirmed. */
  personalRecordStatuses?: Partial<Record<'pb5k' | 'pb10k' | 'pb15k' | 'pbHalf' | 'pbMarathon', string | null>>;
  /** D5: Resting HR and LTHR inputs next to Max HR (athlete Profile screen). Default off. */
  showHeartRateTrainingFields?: boolean;
  /** Hide the image card when the screen renders its own photo controls. Default shown. */
  showImageSection?: boolean;
  /** Glass only: each card folds away (closed by default, the choice is remembered). Default off. */
  collapsibleCards?: boolean;
  /** Which cards to render (default: all). The "You" screen edits identity and running details in separate sheets. */
  sections?: ReadonlyArray<EditorSection>;
  /** Cards render as inner tiles (no blur), for use inside a sheet. Default off. */
  flat?: boolean;
  /** Extra content at the end of the personal-details grid (e.g. the gender choice). */
  personalExtra?: ReactNode;
};

type EditorCardProps = {
  cardId: string;
  title: string;
  description?: string;
  collapsible: boolean;
  hasError?: boolean;
  className: string;
  anchorId?: string;
  Surface: ElementType;
  titleClass: string;
  children: ReactNode;
};

/** One titled card of the editor: a plain surface, or a collapsible glass card when asked. */
function EditorCard({ cardId, title, description, collapsible, hasError, className, anchorId, Surface, titleClass, children }: EditorCardProps) {
  if (collapsible) {
    return (
      <CollapsibleCard cardId={anchorId ?? `profile-card-${cardId}`} storageId={`profile.${cardId}`} title={title} description={description} forceOpen={hasError}>
        {children}
      </CollapsibleCard>
    );
  }
  return (
    <Surface className={className} id={anchorId}>
      {description ? (
        <div>
          <p className={titleClass}>{title}</p>
          <p className="text-xs text-g-muted">{description}</p>
        </div>
      ) : <p className={titleClass}>{title}</p>}
      {children}
    </Surface>
  );
}

// Glass look for the shadcn Input (its own utilities beat the layered g-input class).
const GLASS_INPUT_CLASS = 'h-[46px] rounded-g-sm border-g-hair bg-black/30 px-3.5 t-cell text-g-text shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]';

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
  imageNote,
  imageDisabled = false,
  saving = false,
  basePaceError,
  personalBestErrors,
  fieldErrors,
  requiredFields = [],
  showDisplayNamePreview = true,
  displayNameLabel,
  displayNameFallback,
  basePaceInputMode = 'select',
  basePacePlaceholder,
  maxHrPlaceholder,
  personalBestsNote,
  personalBestPlaceholder,
  showGoalFields = false,
  runningDetailsNote,
  trainingFieldNotes,
  showPersonalRecordDates = false,
  personalRecordStatuses,
  showHeartRateTrainingFields = false,
  showImageSection = true,
  collapsibleCards = false,
  sections,
  flat = false,
  personalExtra,
}: AthleteProfileEditorSectionsProps) {
  const displayNamePreview = [values.firstName.trim(), values.lastName.trim()].filter(Boolean).join(' ').trim();
  const uid = useId();
  const collapsible = collapsibleCards;
  const errorKeys = Object.keys(fieldErrors ?? {});
  const runningErrorKeys = ['maxHr', 'restingHr', 'lthr'];
  const personalHasError = errorKeys.some((k) => !runningErrorKeys.includes(k) && k !== 'goalTargetTime');
  const runningHasError = Boolean(basePaceError) || errorKeys.some((k) => runningErrorKeys.includes(k));
  const bestsHasError = Object.keys(personalBestErrors ?? {}).length > 0;
  const goalHasError = Boolean(fieldErrors?.goalTargetTime);
  // Glass cards are plain divs: the shadcn Card utilities (bg-card, rounded-xl) would beat g-glass / g-card.
  const Surface = GlassSurfaceDiv;
  const inputClass = GLASS_INPUT_CLASS;
  const cardClass = flat ? 'g-tile g-pad-md flex min-w-0 flex-col gap-3' : 'g-glass g-card g-pad-md flex min-w-0 flex-col gap-3';
  const showSection = (section: EditorSection) => !sections || sections.includes(section);
  const titleClass = 'g-h3';
  const errorClass = 'text-xs text-[var(--g-negative)]';
  const fieldId = (key: string) => `${uid}-${key}`;
  // id + error wiring for an input; the error paragraph uses `${id}-error`.
  const isRequired = (key: string) => (requiredFields as ReadonlyArray<string>).includes(key);
  const field = (key: string, error?: string) => ({
    id: fieldId(key),
    'aria-required': isRequired(key) ? true : undefined,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${fieldId(key)}-error` : undefined,
  });
  // Red asterisk after the label of a required field; the screen reader hears "required" instead of "star".
  const requiredMark = (key: string) => (isRequired(key)
    ? (
      <>
        <span aria-hidden="true" className="ms-0.5 text-[var(--g-negative,#ff6b6b)]" data-testid={`required-${key}`}>*</span>
        <span className="sr-only">{t('(required)')}</span>
      </>
    )
    : null);
  const errorText = (key: string, error?: string) => (error
    ? <p id={`${fieldId(key)}-error`} className={errorClass} role="alert">{error}</p>
    : null);
  const trainingNote = (key: keyof TrainingFieldNotes) => (trainingFieldNotes?.[key]
    ? <p className="text-xs text-g-accent" role="status">{trainingFieldNotes[key]}</p>
    : null);

  return (
    <>
      {showImageSection ? (
      <GlassCard variant="tile" padding="sm" className="space-y-2">
        <p className="text-sm font-semibold">{t('Profile Image')}</p>
        <div className="rounded-lg border border-dashed border-g-hair bg-white/[0.04] p-3">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-g-hair bg-white/[0.04]">
              {values.profileImageUrl ? (
                <img src={values.profileImageUrl} alt={t('Profile preview')} className="h-full w-full object-cover" />
              ) : (
                <ImagePlus className="h-6 w-6 text-g-muted" />
              )}
            </div>
            <div className="flex-1 space-y-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-blue-500 px-3 py-2 text-sm font-medium text-black hover:bg-blue-400">
                <Upload className="h-4 w-4" />
                {t('Upload image')}
                <input
                  type="file"
                  accept={PROFILE_IMAGE_ACCEPT}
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
                  className="text-g-text-2 hover:text-white"
                  disabled={saving}
                  onClick={onRemoveImage}
                >
                  <X className="me-1 h-4 w-4" />
                  {t('Remove image')}
                </Button>
              ) : null}
              <p className="text-xs text-g-muted">{imageNote ?? t('Choose any photo from your phone. You can crop it next.')}</p>
            </div>
          </div>
        </div>
      </GlassCard>
      ) : null}

      {showDisplayNamePreview ? (
        <Surface className="g-glass g-card g-pad-sm">
          <p className="mb-1 text-xs uppercase tracking-wide text-g-muted">{displayNameLabel ?? t('Display name')}</p>
          <p className="text-sm text-g-text">
            {displayNamePreview || displayNameFallback || t('First name + Last name')}
          </p>
        </Surface>
      ) : null}

      {showSection('personal') ? (
      <EditorCard cardId="personal" title={t('Personal Details')} collapsible={collapsible} hasError={personalHasError} className={cardClass} Surface={Surface} titleClass={titleClass}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={fieldId('firstName')}>{t('First name')}{requiredMark('firstName')}</Label>
            <Input {...field('firstName', fieldErrors?.firstName)} value={values.firstName} onChange={(e) => onFieldChange('firstName', e.target.value)} className={inputClass} />
            {errorText('firstName', fieldErrors?.firstName)}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={fieldId('lastName')}>{t('Last name')}{requiredMark('lastName')}</Label>
            <Input {...field('lastName', fieldErrors?.lastName)} value={values.lastName} onChange={(e) => onFieldChange('lastName', e.target.value)} className={inputClass} />
            {errorText('lastName', fieldErrors?.lastName)}
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={fieldId('email')}>{t('Email')}{requiredMark('email')}</Label>
            <Input type="email" autoComplete="email" {...field('email', fieldErrors?.email)} value={values.email} onChange={(e) => onFieldChange('email', e.target.value)} className={inputClass} />
            {emailNote ? <p className="text-xs text-[var(--g-warning)]">{emailNote}</p> : null}
            {errorText('email', fieldErrors?.email)}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={fieldId('phone')}>{t('Phone')}</Label>
            <Input {...field('phone', fieldErrors?.phone)} value={values.phone} onChange={(e) => onFieldChange('phone', e.target.value)} className={inputClass} />
            {errorText('phone', fieldErrors?.phone)}
          </div>
          {showAddress ? (
            <div className="space-y-1.5">
              <Label htmlFor={fieldId('address')}>{t('Address')}</Label>
              <Input {...field('address', fieldErrors?.address)} value={values.address} onChange={(e) => onFieldChange('address', e.target.value)} className={inputClass} />
              {addressNote ? <p className="text-xs text-g-muted">{addressNote}</p> : null}
              {errorText('address', fieldErrors?.address)}
            </div>
          ) : null}
          {showWorkplace ? (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={fieldId('workplaceName')}>{t('Workplace')}</Label>
              <Input {...field('workplaceName', fieldErrors?.workplaceName)} value={values.workplaceName} onChange={(e) => onFieldChange('workplaceName', e.target.value)} className={inputClass} />
              {errorText('workplaceName', fieldErrors?.workplaceName)}
            </div>
          ) : null}
          {showDateOfBirth ? (
            <div className="space-y-1.5 sm:col-span-2">
              <DateInputField
                label={t('Date of birth')}
                value={values.dateOfBirth ?? ''}
                onChange={(value) => onFieldChange('dateOfBirth', value)}
                className="w-full min-w-0 max-w-full"
              />
            </div>
          ) : null}
          {personalExtra}
        </div>
      </EditorCard>
      ) : null}

      {showAthleteFields ? (
        <>
          {showSection('running') ? (
          <EditorCard cardId="running" title={t('Running Details')} collapsible={collapsible} hasError={runningHasError} className={cardClass} anchorId="running-details" Surface={Surface} titleClass={titleClass}>
            {runningDetailsNote ? <p className="text-xs text-g-muted">{runningDetailsNote}</p> : null}
            <Label htmlFor={fieldId('basePace')}>{t('Threshold pace')}{requiredMark('basePace')}</Label>
            {basePaceInputMode === 'text' ? (
              <Input
                {...field('basePace', basePaceError)}
                value={values.basePace}
                onChange={(e) => onFieldChange('basePace', e.target.value)}
                placeholder={basePacePlaceholder}
                className={inputClass}
              />
            ) : (
              <AppSelect
                {...field('basePace', basePaceError)}
                value={values.basePace}
                onChange={(selectedValue) => onFieldChange('basePace', selectedValue)} className="w-full"
              >
                <option value="">{t('Select threshold pace')}</option>
                {basePaceOptions.map((seconds) => (
                  <option key={seconds} value={String(seconds)}>
                    {formatPaceOption(seconds)}
                  </option>
                ))}
              </AppSelect>
            )}
            {basePaceNote ? <p className="text-xs text-g-muted">{basePaceNote}</p> : null}
            {trainingNote('basePace')}
            {errorText('basePace', basePaceError)}
            {showHeartRateTrainingFields ? (
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Label htmlFor={fieldId('maxHr')}>{t('Max HR')}</Label>
                  <Input inputMode="numeric" {...field('maxHr', fieldErrors?.maxHr)} value={values.maxHr} onChange={(e) => onFieldChange('maxHr', e.target.value)} placeholder={maxHrPlaceholder ?? '188'} className={inputClass} />
                  {trainingNote('maxHr')}
                  {errorText('maxHr', fieldErrors?.maxHr)}
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Label htmlFor={fieldId('restingHr')}>{t('Resting HR')}</Label>
                  <Input inputMode="numeric" {...field('restingHr', fieldErrors?.restingHr)} value={values.restingHr ?? ''} onChange={(e) => onFieldChange('restingHr', e.target.value)} placeholder="50" className={inputClass} />
                  {trainingNote('restingHr')}
                  {errorText('restingHr', fieldErrors?.restingHr)}
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Label htmlFor={fieldId('lthr')}>{t('LTHR')}</Label>
                  <Input inputMode="numeric" {...field('lthr', fieldErrors?.lthr)} value={values.lthr ?? ''} onChange={(e) => onFieldChange('lthr', e.target.value)} placeholder="170" className={inputClass} />
                  {trainingNote('lthr')}
                  {errorText('lthr', fieldErrors?.lthr)}
                </div>
                <p className="text-xs text-g-muted sm:col-span-3">
                  {t('Beats per minute. Resting HR 25–120, LTHR (lactate-threshold heart rate) 80–230, and resting < LTHR < max. Leave empty if unknown.')}
                </p>
              </div>
            ) : (
              <>
                <Label htmlFor={fieldId('maxHr')}>{t('Max HR')}</Label>
                <Input {...field('maxHr', fieldErrors?.maxHr)} value={values.maxHr} onChange={(e) => onFieldChange('maxHr', e.target.value)} placeholder={maxHrPlaceholder} className={inputClass} />
                {trainingNote('maxHr')}
                {errorText('maxHr', fieldErrors?.maxHr)}
              </>
            )}
          </EditorCard>
          ) : null}

          {showSection('bests') ? (
          <EditorCard cardId="bests" title={t('Personal Bests')} description={personalBestsNote ?? t('Use the format shown under each race. Leave optional results empty if unknown.')} collapsible={collapsible} hasError={bestsHasError} className={cardClass} Surface={Surface} titleClass={titleClass}>
            <div className={flat ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 gap-3 sm:grid-cols-2'}>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor={fieldId('pb5k')}>{t('5K PB')}</Label>
                  <ApprovalChip status={personalRecordStatuses?.pb5k} />
                </div>
                <Input {...field('pb5k', personalBestErrors?.pb5k)} value={values.pb5k} onChange={(e) => onFieldChange('pb5k', e.target.value)} placeholder="26:32" className={inputClass} />
                {showPersonalRecordDates ? (
                  <DateInputField label={t('5K result date')} value={values.pb5kDate ?? ''} onChange={(value) => onFieldChange('pb5kDate', value)} />
                ) : null}
                <p className="text-xs text-g-muted">{t('Use mm:ss, for example 26:32. Leave empty if unknown.')}</p>
                {errorText('pb5k', personalBestErrors?.pb5k)}
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor={fieldId('pb10k')}>{t('10K PB')}</Label>
                  <ApprovalChip status={personalRecordStatuses?.pb10k} />
                </div>
                <Input {...field('pb10k', personalBestErrors?.pb10k)} value={values.pb10k} onChange={(e) => onFieldChange('pb10k', e.target.value)} placeholder="54:28" className={inputClass} />
                {showPersonalRecordDates ? (
                  <DateInputField label={t('10K result date')} value={values.pb10kDate ?? ''} onChange={(value) => onFieldChange('pb10kDate', value)} />
                ) : null}
                <p className="text-xs text-g-muted">{t('Use mm:ss, for example 54:28. Leave empty if unknown.')}</p>
                {errorText('pb10k', personalBestErrors?.pb10k)}
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor={fieldId('pb15k')}>{t('15K PB')}</Label>
                  <ApprovalChip status={personalRecordStatuses?.pb15k} />
                </div>
                <Input {...field('pb15k', personalBestErrors?.pb15k)} value={values.pb15k} onChange={(e) => onFieldChange('pb15k', e.target.value)} placeholder="1:22:10" className={inputClass} />
                {showPersonalRecordDates ? (
                  <DateInputField label={t('15K result date')} value={values.pb15kDate ?? ''} onChange={(value) => onFieldChange('pb15kDate', value)} />
                ) : null}
                <p className="text-xs text-g-muted">{t('Use h:mm:ss, for example 1:22:10. Leave empty if unknown.')}</p>
                {errorText('pb15k', personalBestErrors?.pb15k)}
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor={fieldId('pbHalf')}>{t('Half Marathon PB')}</Label>
                  <ApprovalChip status={personalRecordStatuses?.pbHalf} />
                </div>
                <Input {...field('pbHalf', personalBestErrors?.pbHalf)} value={values.pbHalf} onChange={(e) => onFieldChange('pbHalf', e.target.value)} placeholder="2:05:56" className={inputClass} />
                {showPersonalRecordDates ? (
                  <DateInputField label={t('Half Marathon result date')} value={values.pbHalfDate ?? ''} onChange={(value) => onFieldChange('pbHalfDate', value)} />
                ) : null}
                <p className="text-xs text-g-muted">{t('Use h:mm:ss, for example 2:05:56. Leave empty if unknown.')}</p>
                {errorText('pbHalf', personalBestErrors?.pbHalf)}
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor={fieldId('pbMarathon')}>{t('Marathon PB')}</Label>
                  <ApprovalChip status={personalRecordStatuses?.pbMarathon} />
                </div>
                <Input {...field('pbMarathon', personalBestErrors?.pbMarathon)} value={values.pbMarathon} onChange={(e) => onFieldChange('pbMarathon', e.target.value)} placeholder="4:30:00" className={inputClass} />
                {showPersonalRecordDates ? (
                  <DateInputField label={t('Marathon result date')} value={values.pbMarathonDate ?? ''} onChange={(value) => onFieldChange('pbMarathonDate', value)} />
                ) : null}
                <p className="text-xs text-g-muted">{t('Use h:mm:ss, for example 4:30:00. Leave empty if unknown.')}</p>
                {errorText('pbMarathon', personalBestErrors?.pbMarathon)}
              </div>
            </div>
          </EditorCard>
          ) : null}

          {showGoalFields && showSection('goal') ? (
            <EditorCard cardId="goal" title={t('Next Goal')} description={t('Set the race or target shown on your Dashboard.')} collapsible={collapsible} hasError={goalHasError} className={cardClass} Surface={Surface} titleClass={titleClass}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor={fieldId('goalName')}>{t('Goal name')}</Label>
                  <Input
                    id={fieldId('goalName')}
                    value={values.goalName ?? ''}
                    onChange={(event) => onFieldChange('goalName', event.target.value)}
                    placeholder={t('Marathon Sevilla')}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1.5">
                  <DateInputField
                    label={t('Goal date')}
                    value={values.goalDate ?? ''}
                    onChange={(value) => onFieldChange('goalDate', value)}
                    className="w-full min-w-0 max-w-full"
                  />
                </div>
                <div className="space-y-1.5">
                  <DurationField
                    label={t('Target time')}
                    value={values.goalTargetTime ?? ''}
                    onChange={(value) => onFieldChange('goalTargetTime', value)}
                    placeholder="1:55:00"
                    invalid={Boolean(fieldErrors?.goalTargetTime)}
                    note={goalPaceHint('', values.goalTargetTime ?? '', values.goalName ?? '')}
                  />
                  <p className="text-xs text-g-muted">{t('Use h:mm:ss or mm:ss, for example 1:55:00. Leave empty if unknown.')}</p>
                  {errorText('goalTargetTime', fieldErrors?.goalTargetTime)}
                </div>
              </div>
            </EditorCard>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/** Small quiet chip next to a personal record the coach has not confirmed yet. */
function ApprovalChip({ status }: { status?: string | null }) {
  const label = personalRecordApprovalLabel(status);
  if (!label) return null;
  return <ToneBadge tone={status === 'rejected' ? 'missed' : 'neutral'} plain>{label}</ToneBadge>;
}
