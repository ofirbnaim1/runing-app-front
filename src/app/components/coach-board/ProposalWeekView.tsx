import { Fragment, useState, type ReactNode, type SyntheticEvent } from 'react';
import { Info, Lock } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import type { AssignedWorkout, WeekAutofillAthleteContext } from '../../api/planning-contracts';
import { GlassCard } from '../glass';
import { describeBoardDay } from '../planning/assignment-board';
import { normalizeWorkoutType } from '../planning/workout-code.ts';
import { workoutTypeLabel } from '../../utils/athleteWeek';
import { WorkoutTypeTag } from './LibraryRecipeCard';
import { typeColor } from './mobile-board.ts';
import type { RaceDayPlan } from './race-plan.ts';
import { isAutofillOrigin, isLiveAssignment, weekDates, type AutofillSuggestion } from './week-autofill.ts';
import { isCatalogPick } from './week-proposal-catalog.ts';
import { shortDate, type StripCell } from './week-proposal-view.ts';

// The week as the proposal shows it: the seven-day strip, the km / quality / long numbers and the day rows.
// The "שבוע מוצע" screen and the season week editor both draw a week with these, so it reads the same everywhere.

const weekday = (date: string) => describeBoardDay(date)?.weekday ?? '';

export function suggestionTitle(item: AutofillSuggestion): string {
  if (item.kind === 'easy') return workoutTypeLabel('easy');
  if (item.kind === 'long') return workoutTypeLabel('long');
  return workoutTypeLabel(item.workoutType) || item.name || t('Workout');
}

/** The (i) beside a proposed run's name: the reason it was picked opens under the row only when asked. It lives
 * inside the row's button, so it is a focusable span that keeps its tap from opening the edit sheet. */
export function WhyInfo({ why }: { why: string }) {
  const [open, setOpen] = useState(false);
  const toggle = (event: SyntheticEvent) => {
    event.stopPropagation();
    event.preventDefault();
    setOpen((value) => !value);
  };
  return (
    <>
      <span role="button" tabIndex={0} className="g-wp-why" aria-expanded={open} aria-label={t('Why this workout')}
        onClick={toggle} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') toggle(event); }}>
        <Info aria-hidden="true" className="h-3.5 w-3.5" />
      </span>
      {open ? <span className="g-wp-why-text g-caption" onClick={toggle}>{why}</span> : null}
    </>
  );
}

/** Seven small day cells in the type colours; the coach's own sessions solid, proposals dashed. */
export function ProposalStrip({ weekStart, cells, faint }: { weekStart: string; cells: ReadonlyArray<StripCell | null>; faint?: boolean }) {
  const days = weekDates(weekStart);
  return (
    <div className="g-wp-strip" data-faint={faint || undefined} aria-hidden="true">
      {cells.map((cell, index) => (
        <span key={days[index]} className="g-wp-sd" data-rest={!cell || undefined} data-fixed={cell?.fixed || undefined}
          style={cell ? { color: typeColor(cell.type), borderColor: typeColor(cell.type) } : undefined}>
          <span className="g-wp-sd-day">{weekday(days[index])}</span>
          {cell ? <><b dir="auto">{cell.label}</b><small className="g-num">{cell.km}</small></> : <small>—</small>}
        </span>
      ))}
    </div>
  );
}

/** The week's km, quality sessions and long run, in big numbers. */
export function ProposalStats({ km, quality, longKm }: { km: number; quality: number; longKm: number | null }) {
  return (
    <div className="g-wp-stats">
      <span><b className="g-num">{km}</b>{t('km')}</span>
      <span><b className="g-num">{quality}</b>{t('Quality')}</span>
      <span><b className="g-num">{longKm ?? '—'}</b>{t('Long')}</span>
    </div>
  );
}

export function DayName({ date }: { date: string }) {
  return <span className="g-wp-dn">{weekday(date)}<small className="g-num">{shortDate(date)}</small></span>;
}

export function Km({ km, locked }: { km: number; locked?: boolean }) {
  return (
    <span className="g-num g-body whitespace-nowrap font-semibold">
      {locked ? <Lock className="me-1 inline h-3 w-3 text-g-muted" aria-label={t('Locked')} /> : null}
      {Math.round(km * 10) / 10}<small className="g-caption g-muted"> {t('km')}</small>
    </span>
  );
}

type DayItem =
  | { kind: 'own'; assignment: AssignedWorkout }
  | { kind: 'suggestion'; suggestion: AutofillSuggestion };

export type ProposalDayRowsProps = {
  weekStart: string;
  /** The athlete's own sessions (only the live ones of this week show). */
  assignments: readonly AssignedWorkout[];
  suggestions: readonly AutofillSuggestion[];
  racePlans?: readonly RaceDayPlan[];
  blockedDates?: WeekAutofillAthleteContext['blockedDates'];
  /** A proposed run opens its edit sheet; without it the rows only show. Not editable: the button stays, off. */
  onEdit?: (date: string, suggestionId: string) => void;
  editable?: boolean;
  /** The race day row; without it a race day reads like a blocked one. */
  renderRacePlan?: (plan: RaceDayPlan, name: ReactNode) => ReactNode;
};

/** One row per day: the coach's sessions, then the proposed runs; a day with neither says rest, race or not available. */
export function ProposalDayRows({ weekStart, assignments, suggestions, racePlans = [], blockedDates = [], onEdit, editable = true, renderRacePlan }: ProposalDayRowsProps) {
  return (
    <GlassCard padding="sm" className="flex min-w-0 flex-col">
      {weekDates(weekStart).map((date) => {
        const items: DayItem[] = [
          ...assignments
            .filter((item) => isLiveAssignment(item) && item.scheduledDate.slice(0, 10) === date)
            .map((assignment): DayItem => ({ kind: 'own', assignment })),
          ...suggestions.filter((item) => item.date === date).map((suggestion): DayItem => ({ kind: 'suggestion', suggestion })),
        ];
        const racePlan = racePlans.find((plan) => plan.date === date);
        const raceRow = racePlan && renderRacePlan ? renderRacePlan(racePlan, <DayName date={date} />) : null;
        if (items.length === 0 && !raceRow) {
          const block = blockedDates.find((item) => item.date === date);
          const text = block?.reason === 'race' || racePlan ? `${t('Race')}${block?.title ? ` · ${block.title}` : ''}` : block ? t('Not available') : t('Rest');
          return (
            <div key={date} className="g-wp-dr" data-static="">
              <DayName date={date} /><span className="g-wp-bar" data-rest="" /><span className="g-small g-muted">{text}</span>
            </div>
          );
        }
        const rows = items.map((item, index) => {
          const name = index === 0 && !raceRow ? <DayName date={date} /> : <span className="g-wp-dn" />;
          if (item.kind === 'own') {
            const type = normalizeWorkoutType(item.assignment.workoutType ?? '') || 'easy';
            const approved = isAutofillOrigin(item.assignment);
            return (
              <div key={item.assignment.assignedWorkoutId} className="g-wp-dr" data-static="">
                {name}<span className="g-wp-bar" style={{ background: typeColor(type) }} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <WorkoutTypeTag workoutType={type} className="g-type-tag-sm" />
                    <span className="g-caption g-muted">{approved ? t('Approved · sent') : t('Scheduled by you')}</span>
                  </span>
                  {item.assignment.code ? <bdi dir="ltr" className="g-num g-small text-g-text-2 text-start">{item.assignment.code}</bdi> : null}
                </span>
                <Km km={(item.assignment.estimatedDistanceMeters ?? 0) / 1000} />
              </div>
            );
          }
          const run = item.suggestion;
          const type = run.kind === 'quality' ? normalizeWorkoutType(run.workoutType ?? '') || 'other' : run.kind;
          const body = (
            <>
              {name}<span className="g-wp-bar" style={{ background: typeColor(type) }} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-start">
                <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {run.kind === 'quality' || run.kind === 'long'
                    ? <WorkoutTypeTag workoutType={type} className="g-type-tag-sm" />
                    : <span className="g-small font-semibold text-g-text">{suggestionTitle(run)}</span>}
                  {run.why ? <WhyInfo why={run.why} /> : null}
                </span>
                {run.code ? <bdi dir="ltr" className="g-num g-small text-g-text-2 text-start">{run.code}</bdi> : null}
                {run.kind === 'easy' ? <span className="g-caption g-muted">{t('No pace target')}</span> : null}
                {isCatalogPick(run.templateId) ? <span className="g-caption g-muted">{t('From the catalog: saved to your Library on approval')}</span> : null}
              </span>
              <Km km={run.km} locked={run.locked} />
            </>
          );
          return onEdit === undefined
            ? <div key={run.id} className="g-wp-dr" data-static="">{body}</div>
            : (
              <button key={run.id} type="button" className="g-wp-dr" disabled={!editable}
                onClick={() => onEdit(date, run.id)}>
                {body}
              </button>
            );
        });
        return (
          <Fragment key={date}>
            {raceRow}
            {rows}
          </Fragment>
        );
      })}
    </GlassCard>
  );
}
