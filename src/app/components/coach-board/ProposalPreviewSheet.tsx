import { t } from '../../i18n/i18n.ts';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { BottomSheet } from '../glass';
import { describeBoardDay } from '../planning/assignment-board';
import { normalizeWorkoutType } from '../planning/workout-code.ts';
import { workoutTypeLabel } from '../../utils/athleteWeek';
import { typeColor } from './mobile-board.ts';
import { suggestionTitle } from './ProposalWeekView';
import { planTotals, raceCode, raceName, warmupCode, warmupKm } from './race-plan.ts';
import type { WeekAutofillApi } from './useWeekAutofill';
import { isLiveAssignment, weekDates } from './week-autofill.ts';
import { shortDate } from './week-proposal-view.ts';

// "כך הספורטאי יראה": the proposed week as the athlete gets it after approval. Shared by the board's
// suggestions (computer tab and phone sheet) and the week proposal screen.

type Line = { id: string; date: string; type: string; title: string; code: string; km: number };

const weekday = (date: string) => describeBoardDay(date)?.weekday ?? '';

/** The race and its warm-up as the athlete gets them after approval. */
function raceLines(autofill: WeekAutofillApi, athleteId: string, date: string): Line[] {
  const plan = autofill.results.get(athleteId)?.racePlans.find((item) => item.date === date && item.status === 'ok');
  if (!plan) return [];
  const race = { id: `race:${date}`, date, type: 'race', title: raceName(plan), code: raceCode(plan), km: planTotals(plan.segments).km };
  return plan.warmup.enabled
    ? [{ id: `warmup:${date}`, date, type: 'easy', title: t('Race warm-up'), code: warmupCode(plan.warmup), km: warmupKm(plan.warmup) }, race]
    : [race];
}

export function previewLines(weekStart: string, autofill: WeekAutofillApi, assignments: readonly AssignedWorkout[], athleteId: string): Line[] {
  return weekDates(weekStart).flatMap((date) => {
    const own = assignments
      .filter((item) => item.athleteId === athleteId && isLiveAssignment(item) && item.scheduledDate.slice(0, 10) === date)
      .map((item): Line => {
        const type = normalizeWorkoutType(item.workoutType ?? '') || 'easy';
        return { id: item.assignedWorkoutId, date, type, title: item.name || workoutTypeLabel(type), code: item.code ?? '', km: (item.estimatedDistanceMeters ?? 0) / 1000 };
      });
    const runs = (autofill.results.get(athleteId)?.suggestions ?? [])
      .filter((item) => item.date === date)
      .map((run): Line => {
        const type = run.kind === 'quality' ? normalizeWorkoutType(run.workoutType ?? '') || 'other' : run.kind;
        return { id: run.id, date, type, title: run.kind === 'quality' ? run.name || suggestionTitle(run) : suggestionTitle(run), code: run.code ?? '', km: run.km };
      });
    return [...raceLines(autofill, athleteId, date), ...own, ...runs];
  });
}

/** What the athlete gets after approval: plain workouts, no "proposed", no reasons and no phase. */
export function ProposalPreviewSheet({ weekStart, autofill, assignments, athlete, onClose }: {
  weekStart: string;
  autofill: WeekAutofillApi;
  assignments: readonly AssignedWorkout[];
  athlete: { athleteId: string; name: string } | null | undefined;
  onClose: () => void;
}) {
  const lines = athlete ? previewLines(weekStart, autofill, assignments, athlete.athleteId) : [];
  return (
    <BottomSheet open={Boolean(athlete)} onOpenChange={(next) => { if (!next) onClose(); }} size="md"
      title={athlete ? t('How {name} will see the week', { name: athlete.name }) : ''}>
      {athlete ? (
        <div className="flex min-w-0 flex-col gap-2" data-testid="proposal-preview">
          <span className="g-small text-g-text-2">{t('Regular workouts, like any workout you schedule. No "proposed", no reasons and no phase.')}</span>
          <div className="g-wp-group">
            {lines.map((line) => (
              <div key={line.id} className="g-wp-gr" data-static="">
                <span className="g-wp-bar" style={{ background: typeColor(line.type) }} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <b className="t-small font-semibold text-g-text">{weekday(line.date)} {shortDate(line.date)} · {line.title}</b>
                  {/* A suggested quality session without a name shows its code as the title: no second copy under it. */}
                  {line.code && line.code !== line.title ? <bdi dir="ltr" className="g-num t-caption text-start text-g-muted">{line.code}</bdi> : null}
                </span>
                <span className="g-num g-small whitespace-nowrap">{t('{km} km', { km: Math.round(line.km * 10) / 10 })}</span>
              </div>
            ))}
            {lines.length === 0 ? <div className="g-wp-gr g-small" data-static="">{t('No workouts this week')}</div> : null}
          </div>
        </div>
      ) : null}
    </BottomSheet>
  );
}
