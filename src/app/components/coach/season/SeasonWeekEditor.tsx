import { useState } from 'react';
import type { SeasonPlan, SeasonWeek } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { blockLongWeeks, blockOf, kmText, RACE_SLOTS, raceSlot, raceSlotFlags, raceSlotLabel, type RaceSlot, parseKm, SESSION_KINDS, sessionLabel, weekSessions } from '../../../utils/seasonPlan.ts';
import { readShape, shapePace, vdotLongPaces } from '../../../utils/longRunShapes.ts';
import { sizeSegments } from '../../../utils/longSegments.ts';
import { ChoiceChips, GroupedInputRow, GroupedRow, GroupedSection } from '../../glass';
import { LongShapePicker } from './LongShapePicker';

export type SeasonWeekEditorProps = {
  plan: SeasonPlan;
  week: SeasonWeek;
  onChange: (week: SeasonWeek) => void;
  /** The athlete's VDOT: the long's preview shows their paces. */
  vdot?: number | null;
};

const INHERIT = 'inherit';

/** One week of the season, as a grouped list. Choices left on "From the block" follow the block. */
export function SeasonWeekEditor({ plan, week, onChange, vdot }: SeasonWeekEditorProps) {
  const [openRow, setOpenRow] = useState('');
  const [km, setKm] = useState(kmText(week.plannedKm));
  const [longKm, setLongKm] = useState(kmText(week.longKm));
  const block = blockOf(plan, week);
  const previous = plan.weeks.find((item) => item.number === week.number - 1);
  const toggle = (row: string) => setOpenRow((current) => (current === row ? '' : row));
  const sessions = weekSessions(plan, { ...week, keySessionCode: null });
  const race = week.races[0];
  // The week's own long shape, and what it follows when it has none: its turn, else the block's.
  const own = week.longRun ? readShape(week.longRun, week.longRunPace) : { shape: null, pace: null };
  const inherited = readShape(week.longRunTurn || block?.longRun, block?.longRunPace);
  // The block's segments for this week, sized for the long km typed here.
  const blockRow = block?.longRunSegments?.length ? blockLongWeeks(plan, block).find((item) => item.week.weekStart === week.weekStart) : undefined;
  const blockSegments = block?.longRunSegments?.length && blockRow?.blockSegments ? sizeSegments(block.longRunSegments, week.longKm, blockRow.step) : null;

  const secondOptions = [
    { value: INHERIT, label: t('From the block') },
    ...SESSION_KINDS.map((value) => ({ value, label: sessionLabel(value) })),
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="season-week-editor">
      <GroupedSection
        note={previous?.plannedKm != null
          ? t('Previous week: {km} km, long {long} km', { km: previous.plannedKm, long: previous.longKm ?? '—' })
          : undefined}
      >
        <GroupedInputRow
          label={t('Volume')}
          value={km}
          inputMode="decimal"
          unit={t('km')}
          onChange={(value) => { setKm(value); onChange({ ...week, plannedKm: parseKm(value) }); }}
          data-testid="season-week-km"
        />
        <GroupedInputRow
          label={t('Long run')}
          value={longKm}
          inputMode="decimal"
          unit={t('km')}
          onChange={(value) => { setLongKm(value); onChange({ ...week, longKm: parseKm(value) }); }}
        />
      </GroupedSection>

      <GroupedSection>
        <GroupedInputRow
          label={t('Key session')}
          value={week.keySessionCode ?? ''}
          placeholder={sessions.key}
          dir={week.keySessionCode ? 'ltr' : undefined}
          maxLength={200}
          className="g-season-note"
          onChange={(value) => onChange({ ...week, keySessionCode: value || null })}
        />
        <GroupedRow
          label={t('Second session')}
          value={sessions.second}
          placeholder={t('Not chosen')}
          open={openRow === 'second'}
          onToggle={() => toggle('second')}
        >
          <ChoiceChips
            ariaLabel={t('Second session')}
            options={secondOptions}
            value={week.secondSession || INHERIT}
            onChange={(value) => onChange({ ...week, secondSession: value === INHERIT ? null : value })}
          />
        </GroupedRow>
        <GroupedRow
          label={t('Long run type')}
          value={sessions.longRun}
          placeholder={t('Not chosen')}
          open={openRow === 'long'}
          onToggle={() => toggle('long')}
        >
          <LongShapePicker
            mode="week"
            value={{ shape: own.shape, pace: week.longRunPace ?? null, fastKm: week.longFastKm ?? null, segments: week.longRunSegments }}
            inheritedPace={{ shape: inherited.shape, pace: shapePace(inherited.shape, inherited.pace, plan.raceDistanceKm) }}
            inheritedSegments={blockSegments}
            onChange={(patch) => onChange({
              ...week,
              ...('shape' in patch ? { longRun: patch.shape ?? null } : {}),
              ...('pace' in patch ? { longRunPace: patch.pace ?? null } : {}),
              ...('fastKm' in patch ? { longFastKm: patch.fastKm ?? null } : {}),
              ...('segments' in patch ? { longRunSegments: patch.segments ?? null } : {}),
            })}
            raceKm={plan.raceDistanceKm}
            sampleKm={week.longKm}
            paces={vdotLongPaces(vdot)}
          />
        </GroupedRow>
      </GroupedSection>

      <GroupedSection note={race?.name}>
        <GroupedRow
          label={t('Lighter week')}
          value={week.deload ? t('Yes') : t('No')}
          open={openRow === 'deload'}
          onToggle={() => toggle('deload')}
        >
          <ChoiceChips
            ariaLabel={t('Lighter week')}
            options={[{ value: 'yes', label: t('Yes') }, { value: 'no', label: t('No') }]}
            value={week.deload ? 'yes' : 'no'}
            onChange={(value) => onChange({ ...week, deload: value === 'yes' })}
          />
        </GroupedRow>
        {race ? (
          <GroupedRow
            label={t('Race instead of')}
            value={raceSlotLabel(raceSlot(race))}
            open={openRow === 'race'}
            onToggle={() => toggle('race')}
          >
            <ChoiceChips
              ariaLabel={t('Race instead of')}
              options={RACE_SLOTS.map((value) => ({ value, label: raceSlotLabel(value) }))}
              value={raceSlot(race)}
              onChange={(value) => onChange({
                ...week,
                races: week.races.map((item) => ({ ...item, ...raceSlotFlags(value as RaceSlot) })),
              })}
            />
            {raceSlot(race) === 'other' ? <p className="g-small g-muted">{t('The race comes on top of the week: no session moves')}</p> : null}
          </GroupedRow>
        ) : null}
        <GroupedInputRow
          label={t('Note')}
          value={week.note ?? ''}
          maxLength={500}
          className="g-season-note"
          onChange={(value) => onChange({ ...week, note: value || null })}
        />
      </GroupedSection>
    </div>
  );
}
