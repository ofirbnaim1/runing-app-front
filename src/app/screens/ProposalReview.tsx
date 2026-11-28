import { useEffect, useMemo, useState } from 'react';
import { getPlanningAthletes } from '../api/coach';
import { getProposalReview, type ProposalReviewResponse, type ProposalReviewRow } from '../api/proposal-review';
import { toApiError } from '../api/client';
import { t } from '../i18n/i18n.ts';
import { getPlanningSession } from '../planning-session';
import { GlassCard, GlassEmptyState, GlassErrorState, GlassLoadingState, PageHeader, StatTile, ToneBadge } from '../components/glass';
import type { GlassTone } from '../components/glass/glass-utils.ts';
import { useIsDesktopDialog } from '../components/ui/bottom-sheet';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { WEEK_PROPOSAL_PATH } from '../components/coach-board/WeekProposalCard';
import { raceDayText } from '../utils/raceForecast.ts';
import { ReadinessOverview } from '../components/coach/proposal-review/ReadinessOverview';
import {
  MEASURE_FROM,
  REVIEW_VERDICTS,
  athletesOf,
  countVerdicts,
  droppedCount,
  isKeyRow,
  rowVerdict,
  rowsOfWeek,
  weekRangeText,
  weeksOf,
  type ReviewCounts,
  type ReviewVerdict,
} from '../components/coach/proposal-review/proposal-review.ts';

/** Today in the device's time zone, yyyy-MM-dd. */
const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

type State =
  | { status: 'loading' }
  | { status: 'ready'; rows: ProposalReviewRow[]; names: Map<string, string>; unscheduled: ProposalReviewResponse['unscheduled'] }
  | { status: 'error'; message: string };

const VERDICT_TONE: Readonly<Record<ReviewVerdict, GlassTone>> = {
  unchanged: 'good',
  minor: 'partial',
  replaced: 'bad',
  added: 'planned',
  manual: 'neutral',
};

function verdictLabel(verdict: ReviewVerdict): string {
  switch (verdict) {
    case 'unchanged': return t('Unchanged');
    case 'minor': return t('Small change');
    case 'replaced': return t('Replaced');
    case 'added': return t('Added in the proposal');
    default: return t('Outside the proposal');
  }
}

const percent = (value: number | null) => (value == null ? '—' : `${value}%`);
const km = (value?: number | null) => (value ? `${Math.round(value * 10) / 10} ${t('km')}` : '');

/** The workout as one line: its code when it has one, else its name. Codes are Latin, so they stay left to right. */
function WorkoutLine({ code, name, distanceKm }: { code?: string | null; name?: string | null; distanceKm?: number | null }) {
  const text = (code || name || '').trim();
  if (!text) return <span className="g-muted">—</span>;
  return (
    <span className="min-w-0 break-words">
      <bdi dir={code ? 'ltr' : undefined}>{text}</bdi>
      {distanceKm ? <span className="g-small g-muted"> · {km(distanceKm)}</span> : null}
    </span>
  );
}

function ProposedLine({ row }: { row: ProposalReviewRow }) {
  const proposal = row.proposal;
  if (!proposal || proposal.kind === 'none') return <span className="g-small g-muted">{t('Nothing was proposed here')}</span>;
  const moved = proposal.date && proposal.date.slice(0, 10) !== row.scheduledDate.slice(0, 10);
  return (
    <span className="min-w-0 break-words">
      <WorkoutLine code={proposal.code} name={proposal.name} distanceKm={proposal.distanceKm} />
      {moved ? <span className="g-small g-muted"> · {raceDayText(proposal.date)}</span> : null}
    </span>
  );
}

function Summary({ counts, dropped }: { counts: ReviewCounts; dropped: number }) {
  const of = counts.proposed ? t('{count} of {total}', { count: String(counts.unchanged), total: String(counts.proposed) }) : t('Nothing approved through the proposal yet');
  return (
    <div className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-5" data-testid="proposal-review-summary">
      <StatTile label={t('Approved unchanged')} value={percent(counts.keptPercent)} sub={of} />
      <StatTile label={t('Unchanged or small change')} value={percent(counts.closePercent)} />
      <StatTile label={t('Replaced')} value={String(counts.replaced)} />
      <StatTile label={t('Outside the proposal')} value={String(counts.manual + counts.added)} />
      <StatTile label={t('Proposed, not scheduled')} value={String(dropped)} />
    </div>
  );
}

/**
 * "בקרת הצעות" (coach sub-screen, reached from the week proposal and the desktop sidebar): how much of the week
 * proposal the coach kept, per week and per athlete, and every scheduled run next to what was proposed for it.
 */
export function ProposalReview() {
  const { clubId } = getPlanningSession();
  const desktop = useIsDesktopDialog();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [week, setWeek] = useState<string | null>(null);
  const [filter, setFilter] = useState<ReviewVerdict | 'all'>('all');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    Promise.all([getProposalReview(MEASURE_FROM), getPlanningAthletes(clubId)])
      .then(([review, athletes]) => {
        if (cancelled) return;
        const names = new Map((athletes.items ?? []).map((athlete) => [athlete.athleteId, athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim()]));
        setState({ status: 'ready', rows: (review.rows ?? []).filter(isKeyRow), names, unscheduled: review.unscheduled ?? [] });
      })
      .catch((error) => !cancelled && setState({ status: 'error', message: toApiError(error).message || t('Could not load the proposal review.') }));
    return () => {
      cancelled = true;
    };
  }, [clubId, reloadKey]);

  const ready = state.status === 'ready' ? state : null;
  const weeks = useMemo(() => (ready ? weeksOf(ready.rows) : []), [ready]);
  const weekRows = useMemo(() => (ready ? rowsOfWeek(ready.rows, week) : []), [ready, week]);
  const counts = useMemo(() => countVerdicts(weekRows), [weekRows]);
  const dropped = ready ? droppedCount(ready.unscheduled, week, localToday()) : 0;
  const athletes = useMemo(() => (ready ? athletesOf(weekRows, ready.names) : []), [ready, weekRows]);
  const shown = filter === 'all' ? weekRows : weekRows.filter((row) => rowVerdict(row) === filter);
  const nameOf = (athleteId: string) => ready?.names.get(athleteId) || '—';

  return (
    <div className="g-page-stack flex w-full min-w-0 flex-col px-4 pb-10 pt-safe lg:px-0 lg:pb-0 lg:pt-0" data-testid="proposal-review">
      <PageHeader
        leading={<PageBackNavigation fallback={{ to: '/planning', label: t('Today') }} allowedOrigins={[{ to: WEEK_PROPOSAL_PATH, label: t('Proposed week') }]} />}
        title={t('Proposal review')}
        subtitle={t('Quality sessions and long runs: how many you approved as proposed')}
      />

      {state.status === 'loading' ? (
        <GlassLoadingState label={t('Loading the proposal review...')} />
      ) : state.status === 'error' ? (
        <GlassErrorState title={t('Could not load the proposal review.')} description={state.message} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : state.rows.length === 0 ? (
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

          <Summary counts={counts} dropped={dropped} />
          <p className="g-small g-muted m-0">
            {t('Only quality sessions and long runs are counted; easy runs are not. A proposed session you rejected is not saved, so it is not counted.')}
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

          <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label={t('What changed')}>
            <button type="button" className="g-chip g-chip-sm" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>{t('All')}</button>
            {REVIEW_VERDICTS.map((verdict) => (
              <button key={verdict} type="button" className="g-chip g-chip-sm" aria-pressed={filter === verdict} onClick={() => setFilter(verdict)}>
                {verdictLabel(verdict)} · {counts[verdict]}
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <GlassEmptyState title={t('No runs here')} description={t('Choose another week or another filter.')} />
          ) : desktop ? (
            <GlassCard>
              <div className="g-table-scroll">
                <table className="g-table g-rf-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('Athlete')}</th>
                      <th scope="col">{t('Day')}</th>
                      <th scope="col">{t('Scheduled')}</th>
                      <th scope="col">{t('Proposed')}</th>
                      <th scope="col">{t('What changed')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((row) => {
                      const verdict = rowVerdict(row);
                      return (
                        <tr key={row.assignedWorkoutId}>
                          <td>{nameOf(row.athleteId)}</td>
                          <td>{raceDayText(row.scheduledDate)}</td>
                          <td className="g-rf-wrap"><WorkoutLine code={row.code} name={row.name} distanceKm={row.distanceKm} /></td>
                          <td className="g-rf-wrap"><ProposedLine row={row} /></td>
                          <td><ToneBadge tone={VERDICT_TONE[verdict]}>{verdictLabel(verdict)}</ToneBadge></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </GlassCard>
          ) : (
            <div className="flex min-w-0 flex-col gap-3">
              {shown.map((row) => {
                const verdict = rowVerdict(row);
                return (
                  <GlassCard key={row.assignedWorkoutId} as="article">
                    <div className="flex min-w-0 flex-col gap-2">
                      <div className="flex min-w-0 items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-col">
                          <span className="t-body font-semibold text-g-text">{nameOf(row.athleteId)}</span>
                          <span className="g-small g-muted">{raceDayText(row.scheduledDate)}</span>
                        </div>
                        <ToneBadge tone={VERDICT_TONE[verdict]}>{verdictLabel(verdict)}</ToneBadge>
                      </div>
                      <div className="flex min-w-0 flex-col"><span className="g-label">{t('Scheduled')}</span><WorkoutLine code={row.code} name={row.name} distanceKm={row.distanceKm} /></div>
                      {verdict === 'unchanged' ? null : (
                        <div className="flex min-w-0 flex-col"><span className="g-label">{t('Proposed')}</span><ProposedLine row={row} /></div>
                      )}
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
