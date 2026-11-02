import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link2, Plus, Unlink } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { withBackNavigation } from '../../navigation/backNavigation';
import type { AthleteTrainingProfileDto, TrainingLoadResponseDto } from '../../api/contracts';
import type { AthleteWeeklySummaryResponse } from '../../api/planning-contracts';
import {
  linkAssignmentActivity,
  resetCoachAthleteHrZones,
  unlinkAssignmentActivity,
  updateCoachAthleteHrZones,
} from '../../api/coach';
import { toApiError } from '../../api/client';
import { t, tn } from '../../i18n/i18n.ts';
import { CardFooter, CardHeader, CardHeaderAction, GlassCard, ProgressBar, Ring, StatTile, StatusBadge, ToneBadge } from '../glass';
import { ADHERENCE_HINT, ADHERENCE_LABEL, EXECUTION_HINT, EXECUTION_LABEL, buildPlanScores } from '../../utils/planScores';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { FeedbackChips } from '../workouts/AthleteFeedback';
import { CalendarEventChip } from '../calendar-events/CalendarEventChip';
import { eventsOnDate } from '../calendar-events/calendar-events';
import type { CalendarEvent } from '../../api/range-events-contracts.ts';
import { describeVdotSource, formatVdotValue, mapPaceTableForDisplay, mapZonesForDisplay } from '../../utils/trainingProfile';
import {
  buildTrainingLoadBars,
  buildWeekWorkoutRows,
  canLinkRun,
  describeCoachZoneMethod,
  formatShortDay,
  getUnplannedRuns,
  groupWeekRowsByDay,
  hasAnyTrainingLoad,
  toZoneEditorRows,
  updateZoneEditorRow,
  validateZoneEditor,
  ZONE_BPM_RANGE,
  type WeekWorkoutRow,
  type ZoneEditorRow,
} from '../../utils/coachGlass';
import { FitOneLine } from '../brand/FitOneLine';

// Glass coach athlete view sections (backend docs/api-contract.md D1/D3/D5). Each card takes a
// Loadable so a 404 / 501 (endpoint not deployed yet) renders a neutral "not available" line
// instead of an error, and sections without data stay hidden or say so plainly.

export type Loadable<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

function CardShell({ title, labelId, children, className = '', action, bare = false }: { title: ReactNode; labelId: string; children: ReactNode; className?: string; action?: ReactNode; bare?: boolean }) {
  // `bare`: the content only, for a card that hosts it inside another card (a tab of the merged load card, a section).
  if (bare) {
    return (
      <div className="flex min-w-0 flex-col gap-3" data-bare-card={labelId}>
        {children}
        {action ? <CardFooter>{action}</CardFooter> : null}
      </div>
    );
  }
  return (
    <GlassCard as="section" aria-labelledby={labelId} className={`flex min-w-0 flex-col gap-3 ${className}`}>
      <CardHeader id={labelId} title={title} />
      {children}
      {action ? <CardFooter>{action}</CardFooter> : null}
    </GlassCard>
  );
}

function LoadableNote({ state, unavailable }: { state: Loadable<unknown>; unavailable: string }) {
  if (state.status === 'loading' || state.status === 'idle') return <p className="g-small g-muted m-0" role="status">{t('Loading...')}</p>;
  if (state.status === 'unavailable') return <p className="g-small g-muted m-0">{unavailable}</p>;
  if (state.status === 'error') return <p className="g-small g-warn m-0" role="alert">{state.message}</p>;
  return null;
}

// ---------------------------------------------------------------------------------------------
// VDOT pace table

export function VdotPacesCard({ profile, athleteId }: { profile: Loadable<AthleteTrainingProfileDto>; athleteId?: string }) {
  const location = useLocation();
  const data = profile.status === 'ready' ? profile.data : null;
  const vdot = formatVdotValue(data?.vdot);
  const rows = mapPaceTableForDisplay(data);
  const vdotSource = describeVdotSource(data?.vdot);
  return (
    <CardShell
      labelId="athlete-vdot"
      action={athleteId ? (
        <CardHeaderAction to={`/planning/race-calculator?athleteId=${encodeURIComponent(athleteId)}`} state={withBackNavigation({}, { to: `${location.pathname}${location.search}`, label: t('Athlete') })}>{t('Race calculator')}</CardHeaderAction>
      ) : undefined}
      title={vdot ? (data?.vdot?.isProvisional ? t('VDOT paces · {vdot} (estimate)', { vdot }) : t('VDOT paces · {vdot}', { vdot })) : t('VDOT paces')}
    >
      {data ? (
        rows.length === 0 ? (
          <p className="g-small g-muted m-0">{t('No VDOT yet. Add a recent race or a threshold pace to the athlete profile.')}</p>
        ) : (
          <>
          {vdotSource ? <p className="g-small g-muted m-0 mb-2" data-testid="vdot-source">{vdotSource}</p> : null}
          <ul className="g-small m-0 flex list-none flex-col gap-2 p-0">
            {rows.map((row) => (
              <li key={row.code} className="flex min-w-0 items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`g-dot ${row.zoneColorClass ?? ''}`} aria-hidden="true" />
                  <FitOneLine>{row.name}</FitOneLine>
                </span>
                <span dir="ltr" className="g-num shrink-0 [unicode-bidi:isolate]">{row.pace}</span>
              </li>
            ))}
          </ul>
          </>
        )
      ) : (
        <LoadableNote state={profile} unavailable={t('VDOT paces are not available yet.')} />
      )}
    </CardShell>
  );
}

// ---------------------------------------------------------------------------------------------
// Week target and compliance

export function WeekTargetCard({ weekly }: { weekly: Loadable<AthleteWeeklySummaryResponse> }) {
  const data = weekly.status === 'ready' ? weekly.data : null;
  const distance = typeof data?.distanceKm === 'number' ? data.distanceKm : null;
  const target = typeof data?.targetKm === 'number' && data.targetKm > 0 ? data.targetKm : null;
  return (
    <CardShell labelId="athlete-week-target" title={t('Week target')} className="items-stretch">
      {data ? (
        target !== null ? (
          <div className="flex justify-center">
            <Ring
              value={distance ?? 0}
              max={target}
              size={132}
              strokeWidth={10}
              label={(distance ?? 0).toFixed(1)}
              sub={t('of {target} km', { target: target.toFixed(0) })}
              ariaLabel={t('{distance} of {target} kilometres, {percent} percent', { distance: (distance ?? 0).toFixed(1), target: target.toFixed(0), percent: Math.round(((distance ?? 0) / target) * 100) })}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <span className="g-mid g-num">{(distance ?? 0).toFixed(1)}<span className="g-unit"> {t('km')}</span></span>
            <span className="g-small g-muted">{t('No weekly goal for this week.')}</span>
          </div>
        )
      ) : (
        <LoadableNote state={weekly} unavailable={t('Weekly totals are not available yet.')} />
      )}
    </CardShell>
  );
}

/** The week's plan as two numbers: adherence (done of due) and execution (on target), never blended. */
export function WeekComplianceCard({ weekly }: { weekly: Loadable<AthleteWeeklySummaryResponse> }) {
  const data = weekly.status === 'ready' ? weekly.data : null;
  const scores = buildPlanScores({
    doneCount: data?.doneCount,
    dueCount: data?.dueCount,
    missedCount: data?.missedCount,
    adherenceRate: data?.adherenceRate,
    executionScore: data?.avgComplianceScore,
  });
  const scored = typeof data?.scoredCount === 'number' ? data.scoredCount : null;
  return (
    <CardShell labelId="athlete-week-plan" title={t("This week's plan")}>
      {data ? (
        <div className="flex min-w-0 flex-col gap-3">
          {scores.adherence || scores.execution ? (
            <div className="grid min-w-0 grid-cols-2 gap-3">
              {scores.adherence ? (
                <StatTile variant="none" label={<span title={t(ADHERENCE_HINT)}>{t(ADHERENCE_LABEL)}</span>} value={scores.adherence.value} tone={scores.adherence.tone} />
              ) : null}
              {scores.execution ? (
                <StatTile
                  variant="none"
                  label={<span title={t(EXECUTION_HINT)}>{t(EXECUTION_LABEL)}</span>}
                  value={scores.execution.value}
                  tone={scores.execution.tone}
                  sub={scored ? tn(scored, 'across {count} run', 'across {count} runs') : undefined}
                />
              ) : null}
            </div>
          ) : (
            <span className="g-small g-muted">{t('Nothing due yet this week.')}</span>
          )}
          <ul className="g-small m-0 flex list-none flex-col gap-1 p-0">
            <li className="g-sub"><span className="g-num text-g-text">{data.plannedCount ?? 0}</span> {t('planned')}</li>
            {data.missedCount ? <li className="text-missed"><span className="g-num">{data.missedCount}</span> {t('missed')}</li> : null}
            {data.upcomingCount ? <li className="g-sub"><span className="g-num">{data.upcomingCount}</span> {t('still to come')}</li> : null}
            {data.unplannedRunCount ? <li className="g-sub"><span className="g-num">{data.unplannedRunCount}</span> {tn(data.unplannedRunCount, 'extra run', 'extra runs')}</li> : null}
          </ul>
        </div>
      ) : (
        <LoadableNote state={weekly} unavailable={t('The weekly plan is not available yet.')} />
      )}
    </CardShell>
  );
}

// ---------------------------------------------------------------------------------------------
// Planned vs actual for the selected week, with the coach manual link / unlink

type WeekWorkoutsCardProps = {
  weekly: Loadable<AthleteWeeklySummaryResponse>;
  todayIso: string;
  navigator: ReactNode;
  onOpen: (row: WeekWorkoutRow) => void;
  /** Called after a successful link / unlink so the screen can reload its data. */
  onChanged: () => void;
  /**
   * Day-by-day mode: when given, the week renders as seven days and an empty day shows a "+" that links here
   * (the Library on that day). Without it the card keeps the planned-vs-actual table.
   */
  dayList?: {
    weekStart: string;
    addHref: (date: string) => string;
    /** The athlete's races, notes and away days: each day shows its own as a chip, like the board (QA R4). */
    events?: ReadonlyArray<CalendarEvent>;
  };
};

function formatPlanned(row: WeekWorkoutRow) {
  return row.plannedDistanceKm !== null ? `${row.plannedDistanceKm.toFixed(1)} ${t('km')}` : '—';
}

function formatActual(row: WeekWorkoutRow) {
  return row.actualDistanceKm !== null ? `${row.actualDistanceKm.toFixed(1)} ${t('km')}` : '—';
}

function StepsHit({ row }: { row: WeekWorkoutRow }) {
  if (row.stepsHit !== null && row.stepsTotal !== null && row.stepsTotal > 0) {
    return (
      <ProgressBar
        value={row.stepsHit}
        max={row.stepsTotal}
        tone={row.status === 'partial' ? 'partial' : 'actual'}
        valueLabel={`${row.stepsHit}/${row.stepsTotal}`}
        ariaLabel={t('{hit} of {total} steps hit', { hit: row.stepsHit, total: row.stepsTotal })}
      />
    );
  }
  if (row.compliancePercent !== null) return <span className="g-num">{row.compliancePercent}%</span>;
  return <span className="g-muted">—</span>;
}

export function WeekWorkoutsCard({ weekly, todayIso, navigator, onOpen, onChanged, dayList }: WeekWorkoutsCardProps) {
  const data = weekly.status === 'ready' ? weekly.data : null;
  const rows = useMemo(() => buildWeekWorkoutRows(data), [data]);
  const extraRuns = useMemo(() => getUnplannedRuns(data), [data]);
  const [linkTarget, setLinkTarget] = useState<WeekWorkoutRow | null>(null);
  const [unlinkTarget, setUnlinkTarget] = useState<WeekWorkoutRow | null>(null);
  const [selectedRunId, setSelectedRunId] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    setSelectedRunId('');
    setActionError('');
  }, [linkTarget, unlinkTarget]);

  const confirmLink = async () => {
    if (!linkTarget || !selectedRunId) return;
    try {
      setBusy(true);
      setActionError('');
      await linkAssignmentActivity(linkTarget.assignedWorkoutId, selectedRunId);
      setLinkTarget(null);
      onChanged();
    } catch (error) {
      setActionError(toApiError(error).message || t('Could not link the run.'));
    } finally {
      setBusy(false);
    }
  };

  const confirmUnlink = async () => {
    if (!unlinkTarget) return;
    try {
      setBusy(true);
      setActionError('');
      await unlinkAssignmentActivity(unlinkTarget.assignedWorkoutId);
      setUnlinkTarget(null);
      onChanged();
    } catch (error) {
      setActionError(toApiError(error).message || t('Could not unlink the run.'));
    } finally {
      setBusy(false);
    }
  };

  const rowActions = (row: WeekWorkoutRow) => (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      <CardHeaderAction onClick={() => onOpen(row)} aria-label={t('Open {name}', { name: row.name })}>
        {t('Workout details')}
      </CardHeaderAction>
      {row.activityId ? (
        <button type="button" className="g-icon-btn" onClick={() => setUnlinkTarget(row)} aria-label={t('Unlink run from {name}', { name: row.name })} title={t('Unlink run')}>
          <Unlink className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : canLinkRun(row, todayIso) ? (
        <button type="button" className="g-icon-btn" onClick={() => setLinkTarget(row)} aria-label={t('Link a run to {name}', { name: row.name })} title={t('Link a run')}>
          <Link2 className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );

  return (
    <GlassCard as="section" aria-labelledby="athlete-week-workouts" className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <h2 className="g-label m-0" id="athlete-week-workouts">{t('Workouts · planned vs actual')}</h2>
        {navigator}
      </div>

      {!data ? (
        <LoadableNote state={weekly} unavailable={t('The weekly planned-vs-actual view is not available yet. The full workout list below still works.')} />
      ) : dayList ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="athlete-week-days">
          {groupWeekRowsByDay(dayList.weekStart, rows).map((day) => (
            <li key={day.date} className={`g-tile flex min-w-0 items-stretch gap-3 p-3 ${day.date === todayIso ? 'ring-1 ring-[var(--g-hair-strong,var(--g-hair))]' : ''}`} data-today={day.date === todayIso ? 'true' : undefined}>
              <span className="g-small g-sub w-14 shrink-0 pt-1 font-semibold">{formatShortDay(day.date)}</span>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                {eventsOnDate(dayList.events ?? [], day.date).map((event) => (
                  <CalendarEventChip key={event.eventId} event={event} today={todayIso} className="w-fit" />
                ))}
                {day.rows.length === 0 ? (
                  <Link
                    className="g-btn g-btn-sm w-fit"
                    to={dayList.addHref(day.date)}
                    aria-label={t('Schedule a workout on {day}', { day: formatShortDay(day.date) })}
                    title={t('Schedule a workout on {day}', { day: formatShortDay(day.date) })}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : day.rows.map((row) => (
                  <div key={row.assignedWorkoutId} className="flex min-w-0 flex-col gap-1.5">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span className="t-body min-w-0 break-words font-medium text-g-text">{row.name}</span>
                      {row.status ? <StatusBadge status={row.status} /> : null}
                    </div>
                    <div className="g-small flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="g-sub g-num">{t('Plan {distance}', { distance: formatPlanned(row) })}</span>
                      {row.actualDistanceKm !== null ? <span className="g-num">{formatActual(row)}</span> : null}
                    </div>
                    {row.athleteFeedback ? <FeedbackChips feedback={row.athleteFeedback} /> : null}
                    {rowActions(row)}
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
      ) : rows.length === 0 ? (
        <p className="g-small g-muted m-0 py-2">{t('No planned workouts this week.')}</p>
      ) : (
        <>
          <div className="g-table-scroll hidden lg:block">
            <table className="g-table">
              <thead>
                <tr>
                  <th scope="col">{t('Date')}</th>
                  <th scope="col">{t('Workout')}</th>
                  <th scope="col">{t('Planned')}</th>
                  <th scope="col">{t('Actual')}</th>
                  <th scope="col" className="w-[18%]">{t('Steps hit')}</th>
                  <th scope="col">{t('Status')}</th>
                  <th scope="col"><span className="sr-only">{t('Actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.assignedWorkoutId}>
                    <td className="whitespace-nowrap">{formatShortDay(row.date)}</td>
                    <td className="text-g-text">
                      {row.name}
                      {row.athleteFeedback ? <FeedbackChips feedback={row.athleteFeedback} className="mt-1 flex" /> : null}
                    </td>
                    <td className="g-sub g-num whitespace-nowrap">{formatPlanned(row)}</td>
                    <td className="g-num whitespace-nowrap">{formatActual(row)}</td>
                    <td><StepsHit row={row} /></td>
                    <td>{row.status ? <StatusBadge status={row.status} /> : <span className="g-muted">—</span>}</td>
                    <td>{rowActions(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="m-0 flex list-none flex-col gap-3 p-0 lg:hidden">
            {rows.map((row) => (
              <li key={row.assignedWorkoutId} className="g-tile flex min-w-0 flex-col gap-2 p-3.5">
                <div className="flex min-w-0 items-center justify-between gap-3">
                  <span className="g-small g-sub">{formatShortDay(row.date)}</span>
                  {row.status ? <StatusBadge status={row.status} /> : null}
                </div>
                <span className="g-h3 break-words">{row.name}</span>
                {row.athleteFeedback ? <FeedbackChips feedback={row.athleteFeedback} /> : null}
                <div className="g-small flex min-w-0 items-center justify-between gap-3">
                  <span className="g-sub">{t('Plan {distance}', { distance: formatPlanned(row) })}</span>
                  <span className="g-num">{row.actualDistanceKm !== null ? formatActual(row) : ''}</span>
                </div>
                {row.stepsHit !== null && row.stepsTotal ? <StepsHit row={row} /> : null}
                {rowActions(row)}
              </li>
            ))}
          </ul>
        </>
      )}

      {data && extraRuns.length > 0 ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="g-small g-muted">{t('Extra runs:')}</span>
          {extraRuns.map((run) => (
            <ToneBadge key={run.activityId} tone="neutral">
              {formatShortDay(run.localDate ?? '')}{typeof run.distanceKm === 'number' ? ` · ${run.distanceKm.toFixed(1)} ${t('km')}` : ''}
            </ToneBadge>
          ))}
        </div>
      ) : null}

      <Dialog open={Boolean(linkTarget)} onOpenChange={(open) => (!open && !busy ? setLinkTarget(null) : undefined)}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Link a run')}</DialogTitle>
            <DialogDescription>
              {linkTarget ? t('Choose the run that counts for "{name}" ({date}). A manual link is kept even if the activity syncs again.', { name: linkTarget.name, date: formatShortDay(linkTarget.date) }) : ''}
            </DialogDescription>
          </DialogHeader>
          {extraRuns.length === 0 ? (
            <p className="g-small g-muted m-0">{t('No unlinked runs this week. Runs appear here after they sync from Garmin.')}</p>
          ) : (
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="sr-only">{t('Unlinked runs this week')}</legend>
              {extraRuns.map((run) => (
                <label key={run.activityId} className="g-tile flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
                  <input
                    type="radio"
                    name="link-run"
                    value={run.activityId}
                    checked={selectedRunId === run.activityId}
                    onChange={() => setSelectedRunId(run.activityId)}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm">{run.name?.trim() || t('Run')}</span>
                    <span className="g-small g-muted">
                      {formatShortDay(run.localDate ?? '')}
                      {typeof run.distanceKm === 'number' ? ` · ${run.distanceKm.toFixed(1)} ${t('km')}` : ''}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {actionError ? <p className="g-small text-missed m-0" role="alert">{actionError}</p> : null}
          <DialogFooter>
            <button type="button" className="g-btn" onClick={() => setLinkTarget(null)} disabled={busy}>{t('Cancel')}</button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void confirmLink()} disabled={busy || !selectedRunId}>
              {busy ? t('Linking...') : t('Link run')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(unlinkTarget)} onOpenChange={(open) => (!open && !busy ? setUnlinkTarget(null) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Unlink this run?')}</DialogTitle>
            <DialogDescription>
              {unlinkTarget ? t('"{name}" goes back to planned or missed, and this run will not be matched to it automatically again.', { name: unlinkTarget.name }) : ''}
            </DialogDescription>
          </DialogHeader>
          {actionError ? <p className="g-small text-missed m-0" role="alert">{actionError}</p> : null}
          <DialogFooter>
            <button type="button" className="g-btn" onClick={() => setUnlinkTarget(null)} disabled={busy}>{t('Cancel')}</button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void confirmUnlink()} disabled={busy}>
              {busy ? t('Unlinking...') : t('Unlink run')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </GlassCard>
  );
}

// ---------------------------------------------------------------------------------------------
// HR zones with the coach editor

type HrZonesCardProps = {
  athleteId: string;
  profile: Loadable<AthleteTrainingProfileDto>;
  onProfileChange: (profile: AthleteTrainingProfileDto) => void;
  /** Content only, to sit inside a section of the profile. */
  bare?: boolean;
};

export function HrZonesCard({ athleteId, profile, onProfileChange, bare = false }: HrZonesCardProps) {
  const data = profile.status === 'ready' ? profile.data : null;
  const zones = mapZonesForDisplay(data);
  const hasCustom = Boolean(data?.customZones?.zones?.length);
  const [editorOpen, setEditorOpen] = useState(false);
  const [rows, setRows] = useState<ZoneEditorRow[]>([]);
  const [rowErrors, setRowErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const openEditor = () => {
    setRows(toZoneEditorRows(data));
    setRowErrors([]);
    setSaveError('');
    setEditorOpen(true);
  };

  const save = async () => {
    const validation = validateZoneEditor(rows);
    setRowErrors(validation.rowErrors);
    if (!validation.payload) return;
    try {
      setSaving(true);
      setSaveError('');
      onProfileChange(await updateCoachAthleteHrZones(athleteId, validation.payload));
      setEditorOpen(false);
    } catch (error) {
      setSaveError(toApiError(error).message || t('Could not save the zones.'));
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    try {
      setSaving(true);
      setSaveError('');
      onProfileChange(await resetCoachAthleteHrZones(athleteId));
      setEditorOpen(false);
    } catch (error) {
      setSaveError(toApiError(error).message || t('Could not reset the zones.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <CardShell
      labelId="athlete-hr-zones"
      bare={bare}
      title={t('Heart-rate zones')}
      action={data ? (
        <CardHeaderAction onClick={openEditor}>{t('Edit zones')}</CardHeaderAction>
      ) : null}
    >
      {data ? (
        zones.length === 0 ? (
          <p className="g-small g-muted m-0">{t('No zones yet. Add max HR, resting HR or LTHR to the athlete profile, or set zones manually.')}</p>
        ) : (
          <>
            <p className="g-small g-sub m-0">{describeCoachZoneMethod(data.zones?.method)}</p>
            <ul className="g-small m-0 flex list-none flex-col gap-2 p-0">
              {zones.map((zone) => (
                <li key={zone.zone} className="flex min-w-0 items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={`g-dot ${zone.colorClass}`} aria-hidden="true" />
                    <span className="truncate" dir="auto">Z{zone.zone} {zone.name}</span>
                  </span>
                  <span className="g-num shrink-0">{zone.range}</span>
                </li>
              ))}
            </ul>
          </>
        )
      ) : (
        <LoadableNote state={profile} unavailable={t('Heart-rate zones are not available yet.')} />
      )}

      <Dialog open={editorOpen} onOpenChange={(open) => (!open && !saving ? setEditorOpen(false) : undefined)}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('Edit heart-rate zones')}</DialogTitle>
            <DialogDescription>
              {t('Five zones in whole bpm ({min}–{max}). Each zone starts 1 bpm above the previous one; changing a bound moves its neighbour.', { min: ZONE_BPM_RANGE.min, max: ZONE_BPM_RANGE.max })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {rows.map((row, index) => {
              const lowId = `zone-${row.zone}-low`;
              const highId = `zone-${row.zone}-high`;
              const errorId = `zone-${row.zone}-error`;
              return (
                <div key={row.zone} className="flex min-w-0 flex-col gap-1.5">
                  <div className="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1fr)] items-end gap-2">
                    <span className="flex items-center gap-2 pb-3 text-sm">
                      <span className={`g-dot g-z${row.zone}`} aria-hidden="true" />
                      Z{row.zone}
                    </span>
                    <div className="g-field">
                      <label htmlFor={lowId}>{t('Low (bpm)')}</label>
                      <input
                        id={lowId}
                        inputMode="numeric"
                        value={row.low}
                        aria-invalid={Boolean(rowErrors[index])}
                        aria-describedby={rowErrors[index] ? errorId : undefined}
                        onChange={(event) => setRows((current) => updateZoneEditorRow(current, index, 'low', event.target.value))}
                      />
                    </div>
                    <div className="g-field">
                      <label htmlFor={highId}>{t('High (bpm)')}</label>
                      <input
                        id={highId}
                        inputMode="numeric"
                        value={row.high}
                        aria-invalid={Boolean(rowErrors[index])}
                        aria-describedby={rowErrors[index] ? errorId : undefined}
                        onChange={(event) => setRows((current) => updateZoneEditorRow(current, index, 'high', event.target.value))}
                      />
                    </div>
                  </div>
                  {rowErrors[index] ? <p id={errorId} className="g-small text-missed m-0">{rowErrors[index]}</p> : null}
                </div>
              );
            })}
          </div>
          {saveError ? <p className="g-small text-missed m-0" role="alert">{saveError}</p> : null}
          <DialogFooter className="flex-wrap gap-2">
            {hasCustom ? (
              <button type="button" className="g-btn sm:me-auto" onClick={() => void reset()} disabled={saving}>{t('Reset to calculated')}</button>
            ) : null}
            <button type="button" className="g-btn" onClick={() => setEditorOpen(false)} disabled={saving}>{t('Cancel')}</button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={saving}>
              {saving ? t('Saving...') : t('Save zones')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CardShell>
  );
}

// ---------------------------------------------------------------------------------------------
// Training load (weekly TRIMP)

export function TrainingLoadCard({ load, bare = false }: { load: Loadable<TrainingLoadResponseDto>; bare?: boolean }) {
  const data = load.status === 'ready' ? load.data : null;
  const bars = useMemo(() => buildTrainingLoadBars(data?.weeks), [data]);
  const withoutHr = bars.reduce((sum, bar) => sum + bar.activitiesWithoutHr, 0);
  const description = bars.map((bar) => (bar.isCurrentWeek ? t('Week of {label}: {value} (so far)', { label: bar.label, value: Math.round(bar.trimp) }) : t('Week of {label}: {value}', { label: bar.label, value: Math.round(bar.trimp) }))).join(', ');

  return (
    <CardShell labelId="athlete-training-load" title={t('Training load · TRIMP')} bare={bare}>
      {!data ? (
        <LoadableNote state={load} unavailable={t('Training load is not available yet.')} />
      ) : data.garminConnected === false ? (
        <p className="g-small g-muted m-0">{t('No Garmin connection, so there is no training load to show.')}</p>
      ) : data.hrInputsAvailable === false ? (
        <p className="g-small g-muted m-0">{t('Add resting HR and max HR to the athlete profile to see training load.')}</p>
      ) : !hasAnyTrainingLoad(bars) ? (
        <p className="g-small g-muted m-0">{t('No scored runs in these weeks yet.')}</p>
      ) : (
        <>
          <div className="flex h-28 min-w-0 items-end gap-1.5" role="img" aria-label={t('Weekly training load: {description}', { description })}>
            {bars.map((bar) => (
              <div key={bar.weekStart} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${bar.label}: ${Math.round(bar.trimp)}`}>
                <div
                  className="w-full rounded-t-[6px]"
                  style={{
                    height: `${bar.heightPercent}%`,
                    background: bar.isCurrentWeek ? 'var(--g-partial)' : 'var(--g-actual)',
                    opacity: bar.isCurrentWeek ? 0.75 : 1,
                  }}
                />
              </div>
            ))}
          </div>
          <div className="g-small g-muted flex min-w-0 justify-between gap-2" aria-hidden="true">
            <span>{bars[0]?.label}</span>
            <span>{t('This week (so far)')}</span>
          </div>
          {withoutHr > 0 ? (
            <p className="g-small g-muted m-0">{tn(withoutHr, '{count} run has no heart-rate data and is not counted.', '{count} runs have no heart-rate data and are not counted.')}</p>
          ) : null}
        </>
      )}
    </CardShell>
  );
}
