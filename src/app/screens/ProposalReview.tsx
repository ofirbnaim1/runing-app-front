import { useEffect, useMemo, useState } from 'react';
import { getPlanningAthletes, getWeekAutofillContext } from '../api/coach';
import { getProposalReview, saveProposalReviewNote, type ProposalReviewResponse } from '../api/proposal-review';
import { toApiError } from '../api/client';
import { t } from '../i18n/i18n.ts';
import { getPlanningSession } from '../planning-session';
import { GlassCard, GlassEmptyState, GlassErrorState, GlassLoadingState, PageHeader, StatTile } from '../components/glass';
import { useIsDesktopDialog } from '../components/ui/bottom-sheet';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { ReadinessOverview } from '../components/coach/proposal-review/ReadinessOverview';
import { ProposalNotesReportButton } from '../components/coach/proposal-review/ProposalNotesReport';
import { ProposalDebrief, debriefStatusLabel, type SaveDebriefNote } from '../components/coach/proposal-review/ProposalDebrief';
import {
  MEASURE_FROM,
  athletesOf,
  countVerdicts,
  droppedCount,
  isKeyRow,
  rowsOfWeek,
  weekRangeText,
  weeksOf,
  type ReviewCounts,
} from '../components/coach/proposal-review/proposal-review.ts';
import {
  DEBRIEF_STATUSES,
  athleteWeeks,
  buildDebrief,
  debriefCounts,
  debriefScore,
  notesMap,
  type DebriefStatus,
} from '../components/coach/proposal-review/proposal-debrief.ts';

/** Today in the device's time zone, yyyy-MM-dd. */
const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

type State =
  | { status: 'loading' }
  | { status: 'ready'; review: ProposalReviewResponse; names: Map<string, string> }
  | { status: 'error'; message: string };

/** How many of the newest weeks are asked for the coach's rejections (one request each). */
const REJECTION_WEEKS = 3;

const percent = (value: number | null) => (value == null ? '—' : `${value}%`);

function Summary({ counts, dropped, score }: { counts: ReviewCounts; dropped: number; score: number | null }) {
  const of = counts.proposed ? t('{count} of {total}', { count: String(counts.unchanged), total: String(counts.proposed) }) : t('Nothing approved through the proposal yet');
  return (
    <div className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-6" data-testid="proposal-review-summary">
      <StatTile label={t('Proposal score')} value={score == null ? '—' : String(score)} sub={t('out of 100')} />
      <StatTile label={t('Approved unchanged')} value={percent(counts.keptPercent)} sub={of} />
      <StatTile label={t('Unchanged or small change')} value={percent(counts.closePercent)} />
      <StatTile label={t('Replaced')} value={String(counts.replaced)} />
      <StatTile label={t('Outside the proposal')} value={String(counts.manual + counts.added)} />
      <StatTile label={t('Proposed, not scheduled')} value={String(dropped)} />
    </div>
  );
}

/**
 * "תחקיר הצעות" (coach sub-screen, reached from Home, the week proposal and the desktop sidebar): how much of the
 * week proposal the coach kept, per week and per athlete, and a debrief of every quality session and long run: what
 * was proposed and why, what the coach did with it, a score and the conclusion.
 */
export function ProposalReview() {
  const { clubId, coachEmail } = getPlanningSession();
  const desktop = useIsDesktopDialog();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [week, setWeek] = useState<string | null>(null);
  const [filter, setFilter] = useState<DebriefStatus | 'all'>('all');
  const [reloadKey, setReloadKey] = useState(0);
  const [rejected, setRejected] = useState<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
  const [notes, setNotes] = useState<ReadonlyMap<string, string>>(new Map());

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    Promise.all([getProposalReview(MEASURE_FROM), getPlanningAthletes(clubId)])
      .then(([review, athletes]) => {
        if (cancelled) return;
        const names = new Map((athletes.items ?? []).map((athlete) => [athlete.athleteId, athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim()]));
        setState({ status: 'ready', review: { ...review, rows: (review.rows ?? []).filter(isKeyRow) }, names });
        setNotes(notesMap(review.notes));
      })
      .catch((error) => !cancelled && setState({ status: 'error', message: toApiError(error).message || t('Could not load the proposal review.') }));
    return () => {
      cancelled = true;
    };
  }, [clubId, reloadKey]);

  const ready = state.status === 'ready' ? state : null;

  // The coach's note on one entry: the server answers with that athlete-week's notes, which replace the ones shown.
  const saveNote: SaveDebriefNote = async (item, itemKey, text) => {
    const saved = await saveProposalReviewNote({ athleteId: item.athleteId, weekStart: item.weekStart, itemKey, text });
    setNotes((current) => {
      const prefix = `${item.athleteId}|${item.weekStart}|`;
      const next = new Map([...current].filter(([key]) => !key.startsWith(prefix)));
      for (const [key, value] of notesMap(saved)) next.set(key, value);
      return next;
    });
  };

  // The coach's rejections live with the week's settings: asked for the newest weeks that have an unscheduled proposal.
  const openWeeks = useMemo(
    () => [...new Set((ready?.review.unscheduled ?? []).map((item) => item.weekStart))].sort().reverse().slice(0, REJECTION_WEEKS).join(','),
    [ready],
  );
  useEffect(() => {
    if (!openWeeks) return;
    let cancelled = false;
    Promise.all(openWeeks.split(',').map((weekStart) => getWeekAutofillContext({ clubId, coachEmail, weekStart }).then((context) => ({ weekStart, context })).catch(() => null)))
      .then((results) => {
        if (cancelled) return;
        const map = new Map<string, ReadonlySet<string>>();
        for (const result of results) {
          for (const athlete of result?.context.athletes ?? []) {
            const days = new Set<string>(athlete.rejectedDatesThisWeek ?? []);
            if (athlete.rejectedAllThisWeek) days.add('all');
            if (days.size) map.set(`${athlete.athleteId}|${result!.weekStart}`, days);
          }
        }
        setRejected(map);
      });
    return () => {
      cancelled = true;
    };
  }, [clubId, coachEmail, openWeeks]);

  const rows = ready?.review.rows ?? [];
  const weeks = useMemo(() => (ready ? weeksOf(ready.review.rows) : []), [ready]);
  const weekRows = useMemo(() => (ready ? rowsOfWeek(ready.review.rows, week) : []), [ready, week]);
  const counts = useMemo(() => countVerdicts(weekRows), [weekRows]);
  const athletes = useMemo(() => (ready ? athletesOf(weekRows, ready.names) : []), [ready, weekRows]);
  const today = localToday();
  const dropped = ready ? droppedCount(ready.review.unscheduled, week, today) : 0;
  const debrief = useMemo(() => (ready ? buildDebrief(ready.review, today, rejected) : []), [ready, rejected, today]);
  const weekDebrief = useMemo(() => (week ? debrief.filter((item) => item.weekStart === week) : debrief), [debrief, week]);
  const statusCounts = useMemo(() => debriefCounts(weekDebrief), [weekDebrief]);
  const blocks = useMemo(
    () => (ready ? athleteWeeks(filter === 'all' ? weekDebrief : weekDebrief.filter((item) => item.status === filter), ready.names, ready.review.weeks) : []),
    [filter, ready, weekDebrief],
  );

  return (
    <div className="g-page-stack flex w-full min-w-0 flex-col px-4 pb-10 pt-safe lg:px-0 lg:pb-0 lg:pt-0" data-testid="proposal-review">
      <PageHeader
        leading={<PageBackNavigation fallback={{ to: '/planning', label: t('Today') }} allowedOrigins={[{ to: '/planning/assignments', label: t('Proposed week') }]} />}
        title={t('Proposal review')}
        subtitle={t('Quality sessions and long runs: how many you approved as proposed')}
        actions={<ProposalNotesReportButton />}
      />

      {state.status === 'loading' ? (
        <GlassLoadingState label={t('Loading the proposal review...')} />
      ) : state.status === 'error' ? (
        <GlassErrorState title={t('Could not load the proposal review.')} description={state.message} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : rows.length === 0 && debrief.length === 0 ? (
        <div className="flex min-w-0 flex-col gap-4">
          <GlassEmptyState title={t('No measured week yet')}
            description={t('Approve a week through the proposal and it shows here: what was proposed, what you scheduled, and what changed. Measuring starts with the week of 29.11.')} />
          <ReadinessOverview names={state.names} />
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label={t('Week')}>
            <button type="button" className="g-chip g-chip-sm" aria-pressed={week === null} onClick={() => setWeek(null)}>{t('All weeks')}</button>
            {weeks.map((start) => (
              <button key={start} type="button" className="g-chip g-chip-sm" aria-pressed={week === start} onClick={() => setWeek(start)}>
                <bdi dir="ltr">{weekRangeText(start)}</bdi>
              </button>
            ))}
          </div>

          <Summary counts={counts} dropped={dropped} score={debriefScore(weekDebrief)} />
          <p className="g-small g-muted m-0">
            {t('Only quality sessions and long runs are counted; easy runs are not. Every session you schedule is compared with my proposal, from any screen.')}
          </p>

          <GlassCard>
            <div className="flex min-w-0 flex-col gap-3">
              <h2 className="t-body m-0 font-semibold text-g-text">{t('By athlete')}</h2>
              {desktop ? null : (
                <ul className="m-0 flex min-w-0 list-none flex-col gap-2 p-0" data-testid="proposal-review-athletes">
                  {athletes.map((athlete) => (
                    <li key={athlete.athleteId} className="flex min-w-0 items-baseline justify-between gap-3">
                      <span className="flex min-w-0 flex-col">
                        <span className="text-g-text">{athlete.name || '—'}</span>
                        <span className="g-small g-muted">
                          {athlete.counts.proposed
                            ? t('{count} of {total} unchanged', { count: String(athlete.counts.unchanged), total: String(athlete.counts.proposed) })
                            : t('Nothing approved through the proposal yet')}
                          {athlete.counts.manual + athlete.counts.added ? <> · {t('{count} outside the proposal', { count: String(athlete.counts.manual + athlete.counts.added) })}</> : null}
                        </span>
                      </span>
                      <span className="g-num shrink-0 font-semibold text-g-text">{percent(athlete.counts.keptPercent)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="g-table-scroll" hidden={!desktop}>
                <table className="g-table g-rf-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('Athlete')}</th>
                      <th scope="col">{t('Unchanged')}</th>
                      <th scope="col">{t('Small change')}</th>
                      <th scope="col">{t('Replaced')}</th>
                      <th scope="col">{t('Outside the proposal')}</th>
                      <th scope="col">{t('Approved unchanged')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {athletes.map((athlete) => (
                      <tr key={athlete.athleteId}>
                        <td>{athlete.name || '—'}</td>
                        <td className="g-num">{athlete.counts.unchanged}</td>
                        <td className="g-num">{athlete.counts.minor}</td>
                        <td className="g-num">{athlete.counts.replaced}</td>
                        <td className="g-num">{athlete.counts.manual + athlete.counts.added}</td>
                        <td className="g-num">{percent(athlete.counts.keptPercent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </GlassCard>

          <ReadinessOverview names={state.names} />

          <h2 className="t-body m-0 font-semibold text-g-text">{t('Debrief by session')}</h2>
          <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label={t('Status')}>
            <button type="button" className="g-chip g-chip-sm" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>{t('All')}</button>
            {DEBRIEF_STATUSES.filter((status) => statusCounts[status] > 0 || filter === status).map((status) => (
              <button key={status} type="button" className="g-chip g-chip-sm" aria-pressed={filter === status} onClick={() => setFilter(status)}>
                {debriefStatusLabel(status)} · {statusCounts[status]}
              </button>
            ))}
          </div>

          {blocks.length === 0 ? (
            <GlassEmptyState title={t('No runs here')} description={t('Choose another week or another filter.')} />
          ) : (
            <ProposalDebrief blocks={blocks} notes={notes} onSaveNote={saveNote} />
          )}
        </div>
      )}
    </div>
  );
}
