import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link2, Unlink } from 'lucide-react';
import type { AthleteTrainingProfileDto, TrainingLoadResponseDto } from '../../api/contracts';
import type { AthleteWeeklySummaryResponse } from '../../api/planning-contracts';
import {
  linkAssignmentActivity,
  resetCoachAthleteHrZones,
  unlinkAssignmentActivity,
  updateCoachAthleteHrZones,
} from '../../api/coach';
import { toApiError } from '../../api/client';
import { GlassCard, ProgressBar, Ring, StatTile, StatusBadge, ToneBadge } from '../glass';
import { ADHERENCE_HINT, ADHERENCE_LABEL, EXECUTION_HINT, EXECUTION_LABEL, buildPlanScores } from '../../utils/planScores';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { FeedbackChips } from '../workouts/AthleteFeedback';
import { formatVdotValue, mapPaceTableForDisplay, mapZonesForDisplay } from '../../utils/trainingProfile';
import {
  buildTrainingLoadBars,
  buildWeekWorkoutRows,
  canLinkRun,
  describeCoachZoneMethod,
  formatShortDay,
  getUnplannedRuns,
  hasAnyTrainingLoad,
  toZoneEditorRows,
  updateZoneEditorRow,
  validateZoneEditor,
  ZONE_BPM_RANGE,
  type WeekWorkoutRow,
  type ZoneEditorRow,
} from '../../utils/coachGlass';

// Glass coach athlete view sections (backend docs/api-contract.md D1/D3/D5). Each card takes a
// Loadable so a 404 / 501 (endpoint not deployed yet) renders a neutral "not available" line
// instead of an error, and sections without data stay hidden or say so plainly.

export type Loadable<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

function CardShell({ title, labelId, children, className = '', action }: { title: ReactNode; labelId: string; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <GlassCard as="section" aria-labelledby={labelId} className={`flex min-w-0 flex-col gap-3 ${className}`}>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <h2 className="g-label m-0 truncate" id={labelId}>{title}</h2>
        {action}
      </div>
      {children}
    </GlassCard>
  );
}

function LoadableNote({ state, unavailable }: { state: Loadable<unknown>; unavailable: string }) {
  if (state.status === 'loading' || state.status === 'idle') return <p className="g-small g-muted m-0" role="status">Loading...</p>;
  if (state.status === 'unavailable') return <p className="g-small g-muted m-0">{unavailable}</p>;
  if (state.status === 'error') return <p className="g-small g-warn m-0" role="alert">{state.message}</p>;
  return null;
}

// ---------------------------------------------------------------------------------------------
// VDOT pace table

export function VdotPacesCard({ profile }: { profile: Loadable<AthleteTrainingProfileDto> }) {
  const data = profile.status === 'ready' ? profile.data : null;
  const vdot = formatVdotValue(data?.vdot);
  const rows = mapPaceTableForDisplay(data);
  return (
    <CardShell
      labelId="athlete-vdot"
      title={vdot ? `VDOT paces · ${vdot}${data?.vdot?.isProvisional ? ' (estimate)' : ''}` : 'VDOT paces'}
    >
      {data ? (
        rows.length === 0 ? (
          <p className="g-small g-muted m-0">No VDOT yet. Add a recent race or a base pace to the athlete profile.</p>
        ) : (
          <ul className="g-small m-0 flex list-none flex-col gap-2 p-0">
            {rows.map((row) => (
              <li key={row.code} className="flex min-w-0 items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`g-dot ${row.zoneColorClass ?? ''}`} aria-hidden="true" />
                  <span className="truncate">{row.name}</span>
                </span>
                <span className="g-num shrink-0">{row.pace}</span>
              </li>
            ))}
          </ul>
        )
      ) : (
        <LoadableNote state={profile} unavailable="VDOT paces are not available yet." />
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
    <CardShell labelId="athlete-week-target" title="Week target" className="items-stretch">
      {data ? (
        target !== null ? (
          <div className="flex justify-center">
            <Ring
              value={distance ?? 0}
              max={target}
              size={132}
              strokeWidth={10}
              label={(distance ?? 0).toFixed(1)}
              sub={`of ${target.toFixed(0)} km`}
              ariaLabel={`${(distance ?? 0).toFixed(1)} of ${target.toFixed(0)} kilometres, ${Math.round(((distance ?? 0) / target) * 100)} percent`}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <span className="g-mid g-num">{(distance ?? 0).toFixed(1)}<span className="g-unit"> km</span></span>
            <span className="g-small g-muted">No weekly goal for this week.</span>
          </div>
        )
      ) : (
        <LoadableNote state={weekly} unavailable="Weekly totals are not available yet." />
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
    <CardShell labelId="athlete-week-plan" title="This week's plan">
      {data ? (
        <div className="flex min-w-0 flex-col gap-3">
          {scores.adherence || scores.execution ? (
            <div className="grid min-w-0 grid-cols-2 gap-3">
              {scores.adherence ? (
                <StatTile variant="none" label={<span title={ADHERENCE_HINT}>{ADHERENCE_LABEL}</span>} value={scores.adherence.value} tone={scores.adherence.tone} />
              ) : null}
              {scores.execution ? (
                <StatTile
                  variant="none"
                  label={<span title={EXECUTION_HINT}>{EXECUTION_LABEL}</span>}
                  value={scores.execution.value}
                  tone={scores.execution.tone}
                  sub={scored ? `across ${scored} ${scored === 1 ? 'run' : 'runs'}` : undefined}
                />
              ) : null}
            </div>
          ) : (
            <span className="g-small g-muted">Nothing due yet this week.</span>
          )}
          <ul className="g-small m-0 flex list-none flex-col gap-1 p-0">
            <li className="g-sub"><span className="g-num text-g-text">{data.plannedCount ?? 0}</span> planned</li>
            {data.partialCount ? <li className="text-partial"><span className="g-num">{data.partialCount}</span> partial</li> : null}
            {data.missedCount ? <li className="text-missed"><span className="g-num">{data.missedCount}</span> missed</li> : null}
            {data.upcomingCount ? <li className="g-sub"><span className="g-num">{data.upcomingCount}</span> still to come</li> : null}
            {data.unplannedRunCount ? <li className="g-sub"><span className="g-num">{data.unplannedRunCount}</span> extra {data.unplannedRunCount === 1 ? 'run' : 'runs'}</li> : null}
          </ul>
        </div>
      ) : (
        <LoadableNote state={weekly} unavailable="The weekly plan is not available yet." />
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
};

function formatPlanned(row: WeekWorkoutRow) {
  return row.plannedDistanceKm !== null ? `${row.plannedDistanceKm.toFixed(1)} km` : '—';
}

function formatActual(row: WeekWorkoutRow) {
  return row.actualDistanceKm !== null ? `${row.actualDistanceKm.toFixed(1)} km` : '—';
}

function StepsHit({ row }: { row: WeekWorkoutRow }) {
  if (row.stepsHit !== null && row.stepsTotal !== null && row.stepsTotal > 0) {
    return (
      <ProgressBar
        value={row.stepsHit}
        max={row.stepsTotal}
        tone={row.status === 'partial' ? 'partial' : 'actual'}
        valueLabel={`${row.stepsHit}/${row.stepsTotal}`}
        ariaLabel={`${row.stepsHit} of ${row.stepsTotal} steps hit`}
      />
    );
  }
  if (row.compliancePercent !== null) return <span className="g-num">{row.compliancePercent}%</span>;
  return <span className="g-muted">—</span>;
}

export function WeekWorkoutsCard({ weekly, todayIso, navigator, onOpen, onChanged }: WeekWorkoutsCardProps) {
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
      setActionError(toApiError(error).message || 'Could not link the run.');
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
      setActionError(toApiError(error).message || 'Could not unlink the run.');
    } finally {
      setBusy(false);
    }
  };

  const rowActions = (row: WeekWorkoutRow) => (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      <button type="button" className="g-btn g-btn-sm" onClick={() => onOpen(row)} aria-label={`Open ${row.name}`}>
        {row.activityId ? 'Details' : 'Open'}
      </button>
      {row.activityId ? (
        <button type="button" className="g-icon-btn" onClick={() => setUnlinkTarget(row)} aria-label={`Unlink run from ${row.name}`} title="Unlink run">
          <Unlink className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : canLinkRun(row, todayIso) ? (
        <button type="button" className="g-icon-btn" onClick={() => setLinkTarget(row)} aria-label={`Link a run to ${row.name}`} title="Link a run">
          <Link2 className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );

  return (
    <GlassCard as="section" aria-labelledby="athlete-week-workouts" className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <h2 className="g-label m-0" id="athlete-week-workouts">Workouts · planned vs actual</h2>
        {navigator}
      </div>

      {!data ? (
        <LoadableNote state={weekly} unavailable="The weekly planned-vs-actual view is not available yet. The full workout list below still works." />
      ) : rows.length === 0 ? (
        <p className="g-small g-muted m-0 py-2">No planned workouts this week.</p>
      ) : (
        <>
          <div className="g-table-scroll hidden lg:block">
            <table className="g-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Workout</th>
                  <th scope="col">Planned</th>
                  <th scope="col">Actual</th>
                  <th scope="col" className="w-[18%]">Steps hit</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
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
                  <span className="g-sub">Plan {formatPlanned(row)}</span>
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
          <span className="g-small g-muted">Extra runs:</span>
          {extraRuns.map((run) => (
            <ToneBadge key={run.activityId} tone="neutral">
              {formatShortDay(run.localDate ?? '')}{typeof run.distanceKm === 'number' ? ` · ${run.distanceKm.toFixed(1)} km` : ''}
            </ToneBadge>
          ))}
        </div>
      ) : null}

      <Dialog open={Boolean(linkTarget)} onOpenChange={(open) => (!open && !busy ? setLinkTarget(null) : undefined)}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Link a run</DialogTitle>
            <DialogDescription>
              {linkTarget ? `Choose the run that counts for "${linkTarget.name}" (${formatShortDay(linkTarget.date)}). A manual link is kept even if the activity syncs again.` : ''}
            </DialogDescription>
          </DialogHeader>
          {extraRuns.length === 0 ? (
            <p className="g-small g-muted m-0">No unlinked runs this week. Runs appear here after they sync from Garmin.</p>
          ) : (
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="sr-only">Unlinked runs this week</legend>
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
                    <span className="truncate text-sm">{run.name?.trim() || 'Run'}</span>
                    <span className="g-small g-muted">
                      {formatShortDay(run.localDate ?? '')}
                      {typeof run.distanceKm === 'number' ? ` · ${run.distanceKm.toFixed(1)} km` : ''}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {actionError ? <p className="g-small text-missed m-0" role="alert">{actionError}</p> : null}
          <DialogFooter>
            <button type="button" className="g-btn" onClick={() => setLinkTarget(null)} disabled={busy}>Cancel</button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void confirmLink()} disabled={busy || !selectedRunId}>
              {busy ? 'Linking...' : 'Link run'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(unlinkTarget)} onOpenChange={(open) => (!open && !busy ? setUnlinkTarget(null) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Unlink this run?</DialogTitle>
            <DialogDescription>
              {unlinkTarget ? `"${unlinkTarget.name}" goes back to planned or missed, and this run will not be matched to it automatically again.` : ''}
            </DialogDescription>
          </DialogHeader>
          {actionError ? <p className="g-small text-missed m-0" role="alert">{actionError}</p> : null}
          <DialogFooter>
            <button type="button" className="g-btn" onClick={() => setUnlinkTarget(null)} disabled={busy}>Cancel</button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void confirmUnlink()} disabled={busy}>
              {busy ? 'Unlinking...' : 'Unlink run'}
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
};

export function HrZonesCard({ athleteId, profile, onProfileChange }: HrZonesCardProps) {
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
      setSaveError(toApiError(error).message || 'Could not save the zones.');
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
      setSaveError(toApiError(error).message || 'Could not reset the zones.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <CardShell
      labelId="athlete-hr-zones"
      title="Heart-rate zones"
      action={data ? (
        <button type="button" className="g-btn g-btn-sm" onClick={openEditor}>Edit zones</button>
      ) : null}
    >
      {data ? (
        zones.length === 0 ? (
          <p className="g-small g-muted m-0">No zones yet. Add max HR, resting HR or LTHR to the athlete profile, or set zones manually.</p>
        ) : (
          <>
            <p className="g-small g-sub m-0">{describeCoachZoneMethod(data.zones?.method)}</p>
            <ul className="g-small m-0 flex list-none flex-col gap-2 p-0">
              {zones.map((zone) => (
                <li key={zone.zone} className="flex min-w-0 items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={`g-dot ${zone.colorClass}`} aria-hidden="true" />
                    <span className="truncate">Z{zone.zone} {zone.name}</span>
                  </span>
                  <span className="g-num shrink-0">{zone.range}</span>
                </li>
              ))}
            </ul>
          </>
        )
      ) : (
        <LoadableNote state={profile} unavailable="Heart-rate zones are not available yet." />
      )}

      <Dialog open={editorOpen} onOpenChange={(open) => (!open && !saving ? setEditorOpen(false) : undefined)}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit heart-rate zones</DialogTitle>
            <DialogDescription>
              Five zones in whole bpm ({ZONE_BPM_RANGE.min}–{ZONE_BPM_RANGE.max}). Each zone starts 1 bpm above the previous one; changing a bound moves its neighbour.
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
                      <label htmlFor={lowId}>Low (bpm)</label>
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
                      <label htmlFor={highId}>High (bpm)</label>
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
              <button type="button" className="g-btn sm:me-auto" onClick={() => void reset()} disabled={saving}>Reset to calculated</button>
            ) : null}
            <button type="button" className="g-btn" onClick={() => setEditorOpen(false)} disabled={saving}>Cancel</button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={saving}>
              {saving ? 'Saving...' : 'Save zones'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CardShell>
  );
}

// ---------------------------------------------------------------------------------------------
// Training load (weekly TRIMP)

export function TrainingLoadCard({ load }: { load: Loadable<TrainingLoadResponseDto> }) {
  const data = load.status === 'ready' ? load.data : null;
  const bars = useMemo(() => buildTrainingLoadBars(data?.weeks), [data]);
  const withoutHr = bars.reduce((sum, bar) => sum + bar.activitiesWithoutHr, 0);
  const description = bars.map((bar) => `Week of ${bar.label}: ${Math.round(bar.trimp)}${bar.isCurrentWeek ? ' (so far)' : ''}`).join(', ');

  return (
    <CardShell labelId="athlete-training-load" title="Training load · TRIMP">
      {!data ? (
        <LoadableNote state={load} unavailable="Training load is not available yet." />
      ) : data.garminConnected === false ? (
        <p className="g-small g-muted m-0">No Garmin connection, so there is no training load to show.</p>
      ) : data.hrInputsAvailable === false ? (
        <p className="g-small g-muted m-0">Add resting HR and max HR to the athlete profile to see training load.</p>
      ) : !hasAnyTrainingLoad(bars) ? (
        <p className="g-small g-muted m-0">No scored runs in these weeks yet.</p>
      ) : (
        <>
          <div className="flex h-28 min-w-0 items-end gap-1.5" role="img" aria-label={`Weekly training load: ${description}`}>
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
            <span>This week (so far)</span>
          </div>
          {withoutHr > 0 ? (
            <p className="g-small g-muted m-0">{withoutHr} {withoutHr === 1 ? 'run has' : 'runs have'} no heart-rate data and {withoutHr === 1 ? 'is' : 'are'} not counted.</p>
          ) : null}
        </>
      )}
    </CardShell>
  );
}
