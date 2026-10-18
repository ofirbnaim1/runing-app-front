import { useEffect, useState } from 'react';
import { DateRangeFields } from '../DateRangeFields';
import { BottomSheet } from '../glass';
import { t } from '../../i18n/i18n.ts';
import { WORKOUT_KINDS, type WorkoutKind } from '../../utils/workoutKinds.ts';
import { WORKOUTS_TABS, getRangePresetLabel, type WorkoutsRangePreset, type WorkoutsTab } from '../../utils/workoutsList.ts';
import { DISTANCE_BANDS, type WorkoutDistanceBand } from '../../utils/workoutsUrlState.ts';

const RANGE_PRESETS: WorkoutsRangePreset[] = ['all', 'week', 'month', 'last-month', '90d', 'custom'];

export type WorkoutsFilterValue = {
  range: WorkoutsRangePreset;
  from: string;
  to: string;
  kinds: WorkoutKind[];
  tab: WorkoutsTab;
  distance: WorkoutDistanceBand;
};

type WorkoutsFilterSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: WorkoutsFilterValue;
  today: Date;
  onApply: (value: WorkoutsFilterValue) => void;
  /** The athlete history list is completed runs only, so it has no status group. */
  showStatus?: boolean;
};

const EMPTY: WorkoutsFilterValue = { range: 'all', from: '', to: '', kinds: [], tab: 'all', distance: 'all' };

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
      <legend className="g-label mb-2 p-0">{title}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

/** The one filter sheet: date range, workout kind, distance, status. Applies on "Apply" so the list does not jump while choosing. */
export function WorkoutsFilterSheet({ open, onOpenChange, value, today, onApply, showStatus = true }: WorkoutsFilterSheetProps) {
  const [draft, setDraft] = useState<WorkoutsFilterValue>(value);

  useEffect(() => {
    if (open) setDraft(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggleKind = (kind: WorkoutKind) => setDraft((current) => ({
    ...current,
    kinds: current.kinds.includes(kind) ? current.kinds.filter((item) => item !== kind) : [...current.kinds, kind],
  }));

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('Filter')}
      size="md"
      data-testid="workouts-filter-sheet"
      footer={(
        <>
          <button type="button" className="g-btn g-btn-accent" onClick={() => { onApply(draft); onOpenChange(false); }}>{t('Apply')}</button>
          <button type="button" className="g-btn" onClick={() => setDraft(EMPTY)}>{t('Clear all filters')}</button>
        </>
      )}
    >
      <div className="g-card-stack flex min-w-0 flex-col gap-5">
        <Group title={t('Date range')}>
          {RANGE_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className="g-chip g-chip-sm g-filter-chip"
              aria-pressed={draft.range === preset}
              onClick={() => setDraft((current) => ({ ...current, range: preset, from: preset === 'custom' ? current.from : '', to: preset === 'custom' ? current.to : '' }))}
            >
              {getRangePresetLabel(preset, today)}
            </button>
          ))}
        </Group>
        {draft.range === 'custom' ? (
          <DateRangeFields
            startDate={draft.from}
            endDate={draft.to}
            onStartDateChange={(from) => setDraft((current) => ({ ...current, from }))}
            onEndDateChange={(to) => setDraft((current) => ({ ...current, to }))}
            className="w-full min-w-0 max-w-full"
          />
        ) : null}
        <Group title={t('Workout type')}>
          {WORKOUT_KINDS.map((kind) => (
            <button key={kind.value} type="button" className="g-chip g-chip-sm g-filter-chip" aria-pressed={draft.kinds.includes(kind.value)} onClick={() => toggleKind(kind.value)}>
              {t(kind.label)}
            </button>
          ))}
        </Group>
        <Group title={t('Distance')}>
          {DISTANCE_BANDS.map((band) => (
            <button key={band.value} type="button" className="g-chip g-chip-sm g-filter-chip" aria-pressed={draft.distance === band.value} onClick={() => setDraft((current) => ({ ...current, distance: band.value }))}>
              {t(band.label)}
            </button>
          ))}
        </Group>
        {showStatus ? (
          <Group title={t('Status')}>
            {WORKOUTS_TABS.map((tab) => (
              <button key={tab.value} type="button" className="g-chip g-chip-sm g-filter-chip" aria-pressed={draft.tab === tab.value} onClick={() => setDraft((current) => ({ ...current, tab: tab.value }))}>
                {t(tab.label)}
              </button>
            ))}
          </Group>
        ) : null}
      </div>
    </BottomSheet>
  );
}
