import { t } from '../i18n/i18n.ts';
import { formatClock, formatKm, formatPaceClock, noteText, type PlanRow, type RacePlan } from './raceCalculator.ts';

// Pure helpers for the multi-runner race calculator: 5 km grouping of a per-km plan, a bounded
// parallel map for loading many training profiles, and the WhatsApp text of the runner table.

export type PlanGroup = {
  startKm: number;
  endKm: number;
  segmentSeconds: number;
  paceSecondsPerKm: number;
  cumulativeSeconds: number;
  rows: PlanRow[];
};

/** Groups per-km plan rows into blocks of `size` km (the last block may be shorter: 42.195 -> 9 blocks). */
export function groupPlanRows(rows: PlanRow[], size = 5): PlanGroup[] {
  const groups: PlanGroup[] = [];
  let current: PlanRow[] = [];
  let startKm = 0;
  const flush = () => {
    if (current.length === 0) return;
    const last = current[current.length - 1];
    const seconds = current.reduce((sum, row) => sum + row.segmentSeconds, 0);
    const km = last.endKm - startKm;
    groups.push({
      startKm,
      endKm: last.endKm,
      segmentSeconds: seconds,
      paceSecondsPerKm: km > 0 ? seconds / km : 0,
      cumulativeSeconds: last.cumulativeSeconds,
      rows: current,
    });
    startKm = last.endKm;
    current = [];
  };
  for (const row of rows) {
    current.push(row);
    const reachedBlock = Math.abs(row.endKm / size - Math.round(row.endKm / size)) < 0.0005 && row.endKm > startKm + 0.0005;
    if (reachedBlock) flush();
  }
  flush();
  return groups;
}

/** Runs `worker` over `items` with at most `limit` in flight; results keep the input order. */
export async function mapWithLimit<T, R>(items: readonly T[], limit: number, worker: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const lanes = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(lanes);
  return results;
}

export type RunnerLine = { name: string; seconds: number; paceSecondsPerKm: number; vdot: number | null };

/** The runner table as WhatsApp text. */
export function runnersToText(distanceLabel: string, lines: RunnerLine[]) {
  const out = [t('Race prediction · {distance}', { distance: distanceLabel }), ''];
  for (const line of lines) {
    const vdot = line.vdot != null ? ` · VDOT ${line.vdot.toFixed(1)}` : '';
    out.push(`${line.name}: ${formatClock(line.seconds)} (${formatPaceClock(line.paceSecondsPerKm)}/${t('km')})${vdot}`);
  }
  return out.join('\n');
}

/** One runner's plan in 5 km blocks as WhatsApp text. */
export function runnerPlanToText(name: string, distanceLabel: string, plan: RacePlan, groups: PlanGroup[]) {
  const lines = [
    t('{name} · race plan · {distance}', { name, distance: distanceLabel }),
    t('Goal {time} · average pace {pace}/km', { time: formatClock(plan.goalSeconds), pace: formatPaceClock(plan.averagePace) }),
    '',
  ];
  for (const group of groups) {
    const notes = group.rows.flatMap((row) => row.notes).filter((note) => note.kind !== 'start').map(noteText).join(', ');
    lines.push(`${formatKm(group.startKm)}-${formatKm(group.endKm)} ${t('km')}: ${formatClock(group.cumulativeSeconds)} (${formatPaceClock(group.paceSecondsPerKm)}/${t('km')})${notes ? ` · ${notes}` : ''}`);
  }
  return lines.join('\n');
}
