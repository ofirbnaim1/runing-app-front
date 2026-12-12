import type { ProposalBuildChange, ProposalBuildRun } from '../../../api/proposal-review.ts';
import { t, tn } from '../../../i18n/i18n.ts';

// Pure helpers for the automatic build of the approved suggestions (ProposalBuildRun.tsx).

type RunLike = Pick<ProposalBuildRun, 'state' | 'changes' | 'suggestions' | 'releaseRequestedAt'>;

/** Changes that were built (a suggestion the computer could not build has nothing to decide). */
export function builtChanges(run: Pick<ProposalBuildRun, 'changes'>): ProposalBuildChange[] {
  return run.changes.filter((change) => !change.notBuilt);
}

/** Built changes the coach has not approved or rejected yet. */
export function undecidedChanges(run: Pick<ProposalBuildRun, 'changes'>): number {
  return builtChanges(run).filter((change) => !change.decision).length;
}

export function approvedChanges(run: Pick<ProposalBuildRun, 'changes'>): number {
  return builtChanges(run).filter((change) => change.decision === 'approved').length;
}

/** "לייצור" is offered once every built change has a decision. */
export function canRelease(run: RunLike): boolean {
  return run.state === 'review' && builtChanges(run).length > 0 && undecidedChanges(run) === 0;
}

/** The computer is working (or has not picked the request up yet): the screen asks again by itself. */
export function isWorking(run: Pick<ProposalBuildRun, 'state'> | null | undefined): boolean {
  return run?.state === 'queued' || run?.state === 'building' || run?.state === 'releasing';
}

/** One run of a live-check line: its code (shown left to right) and what follows it ("6 ק"מ"). */
export type ChangeLineRun = { code: string; rest: string };
/** A day's line of the live check: what was proposed before the change and what is proposed with it. */
export type ChangeLineDay = { day: string; before: ChangeLineRun[]; after: ChangeLineRun[] };

const lineRuns = (side: string): ChangeLineRun[] => side.split(' + ').map((run) => {
  const cut = run.lastIndexOf(' · ');
  return cut < 0 ? { code: '', rest: run } : { code: run.slice(0, cut), rest: run.slice(cut + 3) };
});

/**
 * Splits a day line of the live check ("16.12: TMPO·3×(90s@10K+2m@HM) · 6 ק"מ ← TMPO·3×(2m@10K+2m@HM) · 6 ק"מ")
 * into the day, the runs before and the runs after, so each code is drawn left to right on its own and "6 ק"מ"
 * stays together. Any other line (the volume line, an error) returns null and is shown as written.
 */
export function changeLineDay(line: string): ChangeLineDay | null {
  const match = /^(\d{1,2}\.\d{1,2}): (.+) ← (.+)$/.exec(line);
  return match ? { day: match[1], before: lineRuns(match[2]), after: lineRuns(match[3]) } : null;
}

/** The run's state in one short line, for the row on Today and the sheet's header. */
export function buildStateText(run: RunLike): string {
  switch (run.state) {
    case 'queued': return t('Waiting for your computer');
    case 'building': return tn(run.suggestions.length, 'Building and checking {count} suggestions', 'Building and checking {count} suggestions');
    case 'review': {
      const waiting = undecidedChanges(run);
      if (waiting > 0) return tn(waiting, '{count} changes to decide', '{count} changes to decide');
      return builtChanges(run).length > 0 ? t('Ready for production') : t('Nothing was built');
    }
    case 'releasing': return t('Going to production');
    case 'released': return t('In production');
    default: return run.releaseRequestedAt ? t('The release failed') : t('The build failed');
  }
}
