import { Target } from 'lucide-react';
import type { Athlete } from '../../api/planning-contracts';
import { buildAthleteGoalSummary, localTodayDateOnly } from './athlete-goal';

export function AthleteGoalSummary({ athlete }: { athlete: Athlete }) {
  const summary = buildAthleteGoalSummary(athlete, localTodayDateOnly());

  return (
    <section className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-950 p-3" aria-label="Athlete goal">
      <div className="flex min-w-0 items-start gap-3">
        <div className="mt-0.5 rounded-lg bg-blue-500/10 p-2 text-blue-300" aria-hidden="true">
          <Target className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Goal</p>
          {!summary.configured ? (
            <p className="mt-1 text-sm text-zinc-400">{summary.countdownLabel}</p>
          ) : (
            <div className="mt-1 grid min-w-0 gap-1 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-baseline sm:gap-4">
              <p className="min-w-0 break-words text-sm font-semibold text-white">
                {summary.name}{summary.targetTime ? <span className="font-normal text-zinc-300"> — Target: {summary.targetTime}</span> : null}
              </p>
              {summary.dateLabel ? <p className="text-sm text-zinc-300">{summary.dateLabel}</p> : null}
              <p className="text-sm text-blue-300">{summary.countdownLabel}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
