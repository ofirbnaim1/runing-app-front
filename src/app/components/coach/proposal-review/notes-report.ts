import type { ProposalNotesReport } from '../../../api/proposal-review.ts';

// Pure helpers for Claude's daily reading of the coach's debrief notes (ProposalNotesReport.tsx).

const FSI = '⁨';
const PDI = '⁩';

/**
 * Isolates every Latin run in Claude's Hebrew text ("הוצע LONG·24K, שובץ PROG·11K[3]:6K@M›4K@T"), so a code or a
 * "5×(1.5K+90s)" keeps its order inside a right-to-left line. A run starts at a Latin letter or a digit and goes on
 * while no Hebrew letter comes; trailing sentence punctuation and spaces stay outside it.
 */
export function isolateLatin(text: string): string {
  return text.replace(/[A-Za-z0-9][^֐-׿]*/g, (run) => {
    let body = run.replace(/[\s.,;:!?]+$/, '');
    // "(~30.3 ק"מ)": a bracket that closes after Hebrew stays outside, or the pair splits across the isolate.
    while (count(body, '(') > count(body, ')')) body = body.slice(0, body.lastIndexOf('(')).replace(/[\s.,;:!?]+$/, '');
    if (!/[A-Za-z]/.test(body)) return run;
    return `${FSI}${body}${PDI}${run.slice(body.length)}`;
  });
}

const count = (text: string, char: string) => text.split(char).length - 1;

/** Suggestions the coach has not approved or rejected yet. */
export function undecidedCount(report: Pick<ProposalNotesReport, 'suggestions'>): number {
  return report.suggestions.filter((item) => !item.decision).length;
}

export type ReportNote = ProposalNotesReport['notes'][number];

/** The report's notes by athlete, in the order the report lists them. */
export function notesByAthlete(notes: readonly ReportNote[]): Array<{ athleteId: string; name: string; notes: ReportNote[] }> {
  const groups = new Map<string, { athleteId: string; name: string; notes: ReportNote[] }>();
  for (const note of notes) {
    const group = groups.get(note.athleteId) ?? { athleteId: note.athleteId, name: note.athleteName || note.athleteId, notes: [] };
    group.notes.push(note);
    groups.set(note.athleteId, group);
  }
  return [...groups.values()];
}

/** "11.12 · 06:03" in the coach's own time. */
export function reportTimeText(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return '';
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${date.getDate()}.${date.getMonth() + 1} · ${time}`;
}
