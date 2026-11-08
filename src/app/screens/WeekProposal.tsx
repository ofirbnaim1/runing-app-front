import { Fragment, useEffect, useMemo, useState, type ReactNode, type SyntheticEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Check, Eye, Info, Lock, Minus, Plus, Undo2, X } from 'lucide-react';
import { t } from '../i18n/i18n.ts';
import { BottomSheet, CardChevron, GlassCard, GlassEmptyState, GlassErrorState, GlassLoadingState, PageHeader, ToneBadge } from '../components/glass';
import { useIsDesktopDialog } from '../components/ui/bottom-sheet';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { BoardToast } from '../components/coach-board/BoardToast';
import { AssignPartsTable } from '../components/coach-board/AssignFlowReview';
import { WorkoutTypeTag } from '../components/coach-board/LibraryRecipeCard';
import { typeColor } from '../components/coach-board/mobile-board.ts';
import { PaceChain, RaceDayEditor } from '../components/coach-board/RaceDayParts';
import { formatDuration, formatKm, planTotals, raceCode, raceDayKm, raceName, warmupCode, warmupKm, type RaceDayPlan } from '../components/coach-board/race-plan.ts';
import { RaceForecastDetailSheet } from '../components/coach/race-forecast/RaceForecastDetailSheet';
import { useWeekProposals, type ProposalRow, type WeekProposalsApi } from '../components/coach-board/useWeekProposals';
import { isAutofillOrigin, isLiveAssignment, weekDates, type AutofillSuggestion } from '../components/coach-board/week-autofill.ts';
import { warningText } from '../components/coach-board/week-autofill-view.ts';
import { PROPOSAL_MODES, PROPOSAL_MODE_LABELS, ladderFor, levelLabel, templateLevel, withWeekRace } from '../components/coach-board/week-proposal.ts';
import { isCatalogPick } from '../components/coach-board/week-proposal-catalog.ts';
import { deltaText, proposalWeekStart, shortDate, statusLabel, statusTone, weekRangeText, type ProposalStatus, type StripCell } from '../components/coach-board/week-proposal-view.ts';
import { describeBoardDay, todayIsoDate } from '../components/planning/assignment-board';
import { shiftWeeks } from '../components/planning/schedule-weeks';
import { normalizeWorkoutType } from '../components/planning/workout-code.ts';
import { workoutTypeLabel } from '../utils/athleteWeek';
import type { AssignedWorkout } from '../api/planning-contracts';
import { getRaceForecastDetail, type RaceForecastItem } from '../api/race-forecasts';
import { getPlanningSession } from '../planning-session';
import { RACE_FORECASTS_PATH } from '../utils/raceForecast.ts';
import { FitOneLine } from '../components/brand/FitOneLine';

// "שבוע מוצע" (coach only, from the Home card, the athletes tab and the board): every athlete's proposed week
// next week, then one athlete's week in full with edits and a preview of what the athlete will get. On a phone
// the athlete's week is its own page (?athlete=); on desktop it opens in a side panel beside the list.

type Filter = 'all' | 'review' | 'ready' | 'approved';
type EditTarget = { athleteId: string; date: string; suggestionId: string };

const weekday = (date: string) => describeBoardDay(date)?.weekday ?? '';
const live = (status: ProposalStatus) => status === 'review' || status === 'ready';

function suggestionTitle(item: AutofillSuggestion): string {
  if (item.kind === 'easy') return workoutTypeLabel('easy');
  if (item.kind === 'long') return workoutTypeLabel('long');
  return workoutTypeLabel(item.workoutType) || item.name || t('Workout');
}

/** The (i) beside a proposed run's name: the reason it was picked opens under the row only when asked. It lives
 * inside the row's button, so it is a focusable span that keeps its tap from opening the edit sheet. */
function WhyInfo({ why }: { why: string }) {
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
function ProposalStrip({ weekStart, cells, faint }: { weekStart: string; cells: ReadonlyArray<StripCell | null>; faint?: boolean }) {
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

function StatusBadges({ api, row }: { api: WeekProposalsApi; row: ProposalRow }) {
  const info = api.autofill.results.get(row.athleteId)?.proposal;
  const phase = info?.phase;
  return (
    <span className="flex shrink-0 flex-wrap items-center gap-1.5">
      {info?.season ? <ToneBadge tone="neutral" className="g-proposal-season">{t('Season plan · week {n} of {total}', { n: info.season.weekNumber, total: info.season.totalWeeks })}</ToneBadge> : null}
      {phase ? <ToneBadge tone="neutral">{phase}</ToneBadge> : null}
      <ToneBadge tone={statusTone(row.status)}>{statusLabel(row.status)}</ToneBadge>
    </span>
  );
}

function reviewLines(api: WeekProposalsApi, athleteId: string): string[] {
  const result = api.autofill.results.get(athleteId);
  if (!result) return [];
  return [...(result.proposal?.review ?? []), ...result.warnings.map((item) => warningText(item.code))];
}

function ProposalCard({ api, row, selected, onOpen }: { api: WeekProposalsApi; row: ProposalRow; selected: boolean; onOpen: () => void }) {
  const mode = api.autofill.results.get(row.athleteId)?.proposal?.mode;
  const review = row.status === 'review' ? reviewLines(api, row.athleteId) : [];
  return (
    <GlassCard padding="md" className="g-wp-card min-w-0" data-selected={selected || undefined}>
      <button type="button" className="flex w-full min-w-0 flex-col gap-2 text-start" onClick={onOpen} aria-current={selected || undefined}>
        <span className="flex min-w-0 items-center gap-2">
          <FitOneLine className="g-body flex-1 font-semibold text-g-text">{row.name}</FitOneLine>
          <StatusBadges api={api} row={row} />
          <CardChevron />
        </span>
        <ProposalStrip weekStart={api.weekStart} cells={row.cells} />
        <span className="g-small flex min-w-0 flex-wrap justify-between gap-x-3 text-g-text-2">
          <span><b className="g-num text-g-text">{t('{km} km', { km: row.km })}</b> · {deltaText(row.km, row.averageKm)}</span>
          <span className="g-num">
            {t('{count} quality', { count: row.qualityCount })}
            {row.longKm ? ` · ${t('long {km}', { km: row.longKm })}` : ''}
          </span>
        </span>
        {review.map((line) => <span key={line} className="g-small g-wp-warn">⚠ {line}</span>)}
        {mode && mode !== 'normal' && live(row.status) ? <span className="g-small text-g-accent">◐ {t(PROPOSAL_MODE_LABELS[mode])}</span> : null}
      </button>
    </GlassCard>
  );
}

function ProposalList({ api, selectedId, onOpen }: { api: WeekProposalsApi; selectedId: string | null; onOpen: (athleteId: string) => void }) {
  const [filter, setFilter] = useState<Filter>('all');
  const { counts, proposals } = api;
  const list = proposals.filter((row) => filter === 'all' || row.status === filter);
  const filters: Array<[Filter, string]> = [
    ['all', t('All {count}', { count: proposals.length })],
    ['review', t('To review {count}', { count: counts.review })],
    ['ready', t('Ready {count}', { count: counts.ready })],
    ['approved', t('Approved {count}', { count: counts.approved })],
  ];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label={t('Filter')}>
        {filters.map(([value, label]) => (
          <button key={value} type="button" className="g-chip g-chip-sm" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>
        ))}
      </div>
      {list.length === 0 ? (
        <GlassEmptyState title={proposals.length === 0 ? t('No athletes yet') : t('No athletes here right now')} />
      ) : list.map((row) => (
        <ProposalCard key={row.athleteId} api={api} row={row} selected={row.athleteId === selectedId} onOpen={() => onOpen(row.athleteId)} />
      ))}
    </div>
  );
}

function goalLine(api: WeekProposalsApi, athleteId: string): string {
  const context = api.autofill.contextByAthlete.get(athleteId);
  const race = withWeekRace(context?.history, context?.blockedDates, api.weekStart, todayIsoDate())?.nextRace;
  if (!race) return t('No race ahead');
  const name = race.title || (race.distanceKm ? t('{km} km', { km: race.distanceKm }) : t('Race'));
  return race.weeksOut <= 0 ? t('{race} · this week', { race: name }) : t('{race} · in {weeks} weeks', { race: name, weeks: race.weeksOut });
}

type DayItem =
  | { kind: 'own'; assignment: AssignedWorkout }
  | { kind: 'suggestion'; suggestion: AutofillSuggestion };

function dayItems(api: WeekProposalsApi, athleteId: string, date: string): DayItem[] {
  const own = api.assignments
    .filter((item) => item.athleteId === athleteId && isLiveAssignment(item) && item.scheduledDate.slice(0, 10) === date)
    .map((assignment): DayItem => ({ kind: 'own', assignment }));
  const runs = (api.autofill.results.get(athleteId)?.suggestions ?? [])
    .filter((item) => item.date === date)
    .map((suggestion): DayItem => ({ kind: 'suggestion', suggestion }));
  return [...own, ...runs];
}

function DayName({ date }: { date: string }) {
  return <span className="g-wp-dn">{weekday(date)}<small className="g-num">{shortDate(date)}</small></span>;
}

function Km({ km, locked }: { km: number; locked?: boolean }) {
  return (
    <span className="g-num g-body whitespace-nowrap font-semibold">
      {locked ? <Lock className="me-1 inline h-3 w-3 text-g-muted" aria-label={t('Locked')} /> : null}
      {Math.round(km * 10) / 10}<small className="g-caption g-muted"> {t('km')}</small>
    </span>
  );
}

/** The race of the week: the plan from the approved goal beside the forecast; a goal still to approve opens the forecast. */
function RaceDayRow({ api, row, plan, name }: { api: WeekProposalsApi; row: ProposalRow; plan: RaceDayPlan; name: ReactNode }) {
  const { clubId } = getPlanningSession();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<RaceForecastItem | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let active = true;
    setDetail(null);
    // The forecast only adds a line: the row stands without it.
    getRaceForecastDetail(clubId, plan.eventId).then((result) => { if (active) setDetail(result.race); }).catch(() => undefined);
    return () => { active = false; };
  }, [clubId, plan.eventId]);

  const ready = plan.status === 'ok';
  const forecast = detail?.forecast?.forecastSeconds;
  const athleteGoal = detail?.athleteGoalSeconds;
  const state = ready && plan.goalSeconds ? t('Goal {time}', { time: formatDuration(plan.goalSeconds) })
    : plan.status === 'missing_distance' ? t('Missing race distance')
      : plan.status === 'pending_approval' ? t('Awaiting goal approval') : t('Missing goal time');
  const facts = [
    !ready && athleteGoal ? t("The athlete's goal {time}", { time: formatDuration(athleteGoal) }) : null,
    forecast ? t('Forecast {time}', { time: formatDuration(forecast) }) : null,
  ].filter(Boolean);
  const canOpen = live(row.status) && (ready || (plan.status !== 'missing_distance' && detail != null));
  const busy = api.autofill.busyIds.includes(row.athleteId);
  return (
    <>
      <button type="button" className="g-wp-dr" disabled={!canOpen} onClick={() => setOpen(true)} data-testid="proposal-race-row" data-race-date={plan.date}>
        {name}<span className="g-wp-bar" style={{ background: typeColor('race') }} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-start">
          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
            <WorkoutTypeTag workoutType="race" className="g-type-tag-sm" />
            {plan.title ? <span className="g-small min-w-0 font-semibold text-g-text">{plan.title}</span> : null}
          </span>
          <span className="g-small">
            <span className={ready ? 'font-semibold text-g-text' : 'font-semibold text-partial'}>{state}</span>
            {facts.length > 0 ? <span className="text-g-text-2"> · {facts.join(' · ')}</span> : null}
          </span>
          {ready ? <PaceChain segments={plan.segments} /> : null}
          {ready && plan.warmup.enabled ? (
            <span className="g-caption g-muted">
              {t('+ warm-up {km} km', { km: formatKm(plan.warmup.km) })}
              {plan.warmup.strides > 0 ? <> · <bdi dir="ltr">{plan.warmup.strides}×Strides</bdi></> : null}
            </span>
          ) : null}
          {!ready && canOpen ? <span className="g-caption g-muted">{plan.status === 'pending_approval' ? t('Approve the goal') : t('Add goal time')}</span> : null}
        </span>
        <Km km={raceDayKm(plan, true)} />
      </button>
      {ready ? (
        <BottomSheet open={open} onOpenChange={setOpen} size="md" title={plan.title || t('Race-day plan')}>
          <RaceDayEditor
            key={`${plan.date}|${plan.goalSeconds}|${plan.segments.map((item) => `${item.distanceKm}@${item.paceSeconds}`).join(',')}`}
            plan={plan}
            edit={api.autofill.raceEditOf(row.athleteId, plan.date)}
            athleteName={row.name}
            inSheet
            busy={busy}
            onChange={(edit) => { api.autofill.editRacePlan(row.athleteId, plan.date, edit); setOpen(false); }}
            onApprove={(next) => { setOpen(false); void api.autofill.approveRace(row.athleteId, next); }}
            onReject={() => { setOpen(false); void api.autofill.rejectDay(row.athleteId, plan.date); }}
          />
        </BottomSheet>
      ) : (
        <RaceForecastDetailSheet
          clubId={clubId}
          item={open ? detail : null}
          onOpenChange={setOpen}
          onApproved={() => { setOpen(false); void api.autofill.reloadContext(); }}
          onAll={() => navigate(RACE_FORECASTS_PATH)}
        />
      )}
    </>
  );
}

function DayRows({ api, row, onEdit }: { api: WeekProposalsApi; row: ProposalRow; onEdit: (target: EditTarget) => void }) {
  const editable = live(row.status);
  const blocked = api.autofill.contextByAthlete.get(row.athleteId)?.blockedDates ?? [];
  const racePlans = api.autofill.results.get(row.athleteId)?.racePlans ?? [];
  return (
    <GlassCard padding="sm" className="flex min-w-0 flex-col">
      {weekDates(api.weekStart).map((date) => {
        const items = dayItems(api, row.athleteId, date);
        const racePlan = racePlans.find((plan) => plan.date === date);
        if (items.length === 0 && !racePlan) {
          const block = blocked.find((item) => item.date === date);
          const text = block?.reason === 'race' ? `${t('Race')}${block.title ? ` · ${block.title}` : ''}` : block ? t('Not available') : t('Rest');
          return (
            <div key={date} className="g-wp-dr" data-static="">
              <DayName date={date} /><span className="g-wp-bar" data-rest="" /><span className="g-small g-muted">{text}</span>
            </div>
          );
        }
        const rows = items.map((item, index) => {
          const name = index === 0 && !racePlan ? <DayName date={date} /> : <span className="g-wp-dn" />;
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
          return (
            <button key={run.id} type="button" className="g-wp-dr" disabled={!editable}
              onClick={() => onEdit({ athleteId: row.athleteId, date, suggestionId: run.id })}>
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
            </button>
          );
        });
        return (
          <Fragment key={date}>
            {racePlan ? <RaceDayRow api={api} row={row} plan={racePlan} name={<DayName date={date} />} /> : null}
            {rows}
          </Fragment>
        );
      })}
    </GlassCard>
  );
}

function AthleteDetail({ api, row, onEdit, onPreview }: { api: WeekProposalsApi; row: ProposalRow; onEdit: (target: EditTarget) => void; onPreview: () => void }) {
  const result = api.autofill.results.get(row.athleteId);
  const info = result?.proposal;
  const mode = info?.mode ?? api.autofill.modes[row.athleteId] ?? 'normal';
  const review = row.status === 'review' ? reviewLines(api, row.athleteId) : [];
  const busy = api.autofill.busyIds.includes(row.athleteId);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <GlassCard padding="md" className="flex min-w-0 flex-col gap-3">
        <StatusBadges api={api} row={row} />
        <div className="g-wp-stats">
          <span><b className="g-num">{row.km}</b>{t('km')}</span>
          <span><b className="g-num">{row.qualityCount}</b>{t('Quality')}</span>
          <span><b className="g-num">{row.longKm ?? '—'}</b>{t('Long')}</span>
        </div>
        <span className="g-small text-g-text-2">{deltaText(row.km, row.averageKm)}</span>
        <div className="g-wp-cmp">
          <span className="g-caption g-muted">{t('Week before')}</span>
          <ProposalStrip weekStart={shiftWeeks(api.weekStart, -1)} cells={row.previousCells} faint />
          <span className="g-caption font-semibold text-g-text">{t('Proposed')}</span>
          <ProposalStrip weekStart={api.weekStart} cells={row.cells} />
        </div>
        {info ? (
          <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label={t('Week mode')}>
            {PROPOSAL_MODES.map((value) => (
              <button key={value} type="button" className="g-chip g-chip-sm" aria-pressed={mode === value}
                disabled={!live(row.status) || busy} onClick={() => api.autofill.setMode(row.athleteId, value)}>
                {t(PROPOSAL_MODE_LABELS[value])}
              </button>
            ))}
          </div>
        ) : null}
      </GlassCard>
      {review.length > 0 ? (
        <GlassCard padding="md" className="g-wp-flag flex min-w-0 flex-col gap-1">
          <b className="g-small g-wp-warn">⚠ {t('To review')}</b>
          {review.map((line) => <span key={line} className="g-small text-g-text-2">{line}</span>)}
        </GlassCard>
      ) : null}
      <DayRows api={api} row={row} onEdit={onEdit} />
      {info?.notes.length ? (
        <GlassCard padding="md" className="flex min-w-0 flex-col gap-1">
          <b className="g-small">{t('Notes')}</b>
          {info.notes.map((line) => <span key={line} className="g-small text-g-text-2">{line}</span>)}
        </GlassCard>
      ) : null}
      {info?.whyLines.length ? (
        <GlassCard padding="md" className="flex min-w-0 flex-col gap-1">
          <b className="g-small">{t('Why this week')}</b>
          {info.whyLines.map((line) => <span key={line} className="g-small text-g-text-2">• {line}</span>)}
        </GlassCard>
      ) : null}
      <button type="button" className="g-btn" onClick={onPreview}>
        <Eye aria-hidden="true" />{t('How {name} will see the week after approval', { name: row.name })}
      </button>
    </div>
  );
}

function Decision({ api, row }: { api: WeekProposalsApi; row: ProposalRow }) {
  const busy = api.autofill.busyIds.includes(row.athleteId);
  if (live(row.status)) {
    return (
      <>
        <button type="button" className="g-btn min-w-0 flex-1" disabled={busy} onClick={() => void api.autofill.rejectWeeks([row.athleteId])}>
          <X aria-hidden="true" />{t('Reject')}
        </button>
        <button type="button" className="g-btn g-btn-accent min-w-0 flex-1" disabled={busy} onClick={() => void api.autofill.approve([row.athleteId])}>
          <Check aria-hidden="true" />{t('Approve and send')}
        </button>
      </>
    );
  }
  if (row.status === 'rejected') {
    return (
      <button type="button" className="g-btn w-full" disabled={busy} onClick={() => void api.autofill.restoreRejections(row.athleteId)}>
        <Undo2 aria-hidden="true" />{t('Bring the proposal back')}
      </button>
    );
  }
  return null;
}

function EditSheet({ api, target, onTarget, onClose }: { api: WeekProposalsApi; target: EditTarget | null; onTarget: (target: EditTarget) => void; onClose: () => void }) {
  const row = target ? api.proposals.find((item) => item.athleteId === target.athleteId) : undefined;
  const result = target ? api.autofill.results.get(target.athleteId) : undefined;
  const dayRuns = target ? (result?.suggestions ?? []).filter((item) => item.date === target.date) : [];
  const run = dayRuns.find((item) => item.id === target?.suggestionId) ?? dayRuns[0];
  const templates = target ? api.proposalTemplates(target.athleteId) : [];
  const type = run?.kind === 'quality' ? normalizeWorkoutType(run.workoutType ?? '') : '';
  const ladder = useMemo(() => (type ? ladderFor(templates, type) : []), [templates, type]);
  const families = useMemo(() => {
    const types = [...new Set(templates.map((item) => normalizeWorkoutType(item.workoutType)))];
    return types.filter((value) => value && !['easy', 'long', 'recovery', 'race'].includes(value) && ladderFor(templates, value).length > 0);
  }, [templates]);
  const moveDates = target && run ? api.autofill.moveTargets(target.athleteId, target.date) : [];
  const open = Boolean(target && row && run);
  const desktop = useIsDesktopDialog();
  const steps = useMemo(() => (run?.kind === 'quality' || run?.kind === 'long' ? run.custom?.steps ?? api.workoutSteps(run.templateId) : []), [api.workoutSteps, run?.custom, run?.kind, run?.templateId]);
  // The sheet's title names the athlete, so the paces card is headed by the workout itself.
  const picked = ladder.find((item) => item.templateId === run?.templateId);
  const pickedName = picked ? `⁨${picked.code || picked.name}⁩` : run ? suggestionTitle(run) : '';

  const move = (date: string) => {
    if (!target || !run || date === target.date) return;
    if (api.autofill.moveSuggestion(target.athleteId, target.date, date)) onTarget({ ...target, date, suggestionId: run.id.replace(target.date, date) });
  };
  const setKm = (km: number) => {
    if (!target || !run) return;
    const other = dayRuns.find((item) => item !== run);
    const morning = run.slot === 'evening' && other ? other.km : km;
    const evening = run.slot === 'evening' ? km : other?.km ?? 0;
    api.autofill.editSuggestion(target.athleteId, {
      fromDate: target.date, toDate: target.date, kind: run.kind, split: other ? 'double' : 'single', km: morning, eveningKm: evening, target: run.target,
    });
  };
  const pickFamily = (value: string) => {
    if (!target || !run) return;
    const next = ladderFor(templates, value);
    const at = Math.max(0, ladder.findIndex((item) => item.templateId === run.templateId));
    const pick = next[Math.min(at, next.length - 1)];
    if (pick) api.autofill.editQuality(target.athleteId, target.date, { templateId: pick.templateId });
  };
  const remove = () => {
    if (!target || !run) return;
    if (run.kind === 'quality') api.autofill.editQuality(target.athleteId, target.date, null);
    else api.autofill.deleteSuggestionDay(target.athleteId, target.date);
    onClose();
  };

  return (
    <BottomSheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} size="md"
      title={row && target ? `${row.name} · ${weekday(target.date)} ${shortDate(target.date)}` : ''}
      footer={<button type="button" className="g-btn g-btn-accent w-full" onClick={onClose}>{t('Done')}</button>}>
      {open && run && target && row ? (
        <div className="flex min-w-0 flex-col gap-3">
          {run.kind === 'quality' ? (
            <>
              {/* The paces stay pinned while the ladder scrolls under them: a pick swaps the table in place. */}
              {steps.length > 0 ? (
                <div className="g-wp-pinned" data-testid="wp-pinned-paces">
                  <span className="g-small g-muted">{t('Planned paces')}</span>
                  <AssignPartsTable steps={steps} compact cards={!desktop}
                    sections={[{ key: 'athlete', name: '', members: [{ athleteId: row.athleteId, name: pickedName, steps, pace: api.paceOf(row.athleteId) }] }]} />
                </div>
              ) : null}
              <span className="g-small g-muted">{t('The {type} ladder: your Library and the catalog', { type: workoutTypeLabel(type) || type })}</span>
              <div className="g-wp-group">
                {ladder.map((step) => (
                  <button key={step.templateId} type="button" className="g-wp-gr" aria-pressed={step.templateId === run.templateId}
                    onClick={() => api.autofill.editQuality(target.athleteId, target.date, { templateId: step.templateId })}>
                    <bdi dir="ltr" className="g-num g-small">{step.code || step.name}</bdi>
                    <span className="g-num g-caption g-muted">
                      {levelLabel(templateLevel(step))} · {isCatalogPick(step.templateId) ? `${t('Catalog')} · ` : ''}{t('{km} km', { km: Math.round(step.km) })}
                    </span>
                  </button>
                ))}
              </div>
              {families.length > 1 ? (
                <>
                  <span className="g-small g-muted">{t('Another family')}</span>
                  {/* One row that scrolls sideways, so the families never push the sheet down. */}
                  <div className="g-wp-families" data-testid="wp-families">
                    {families.map((value) => (
                      <button key={value} type="button" className="g-chip g-chip-sm" aria-pressed={value === type} onClick={() => pickFamily(value)}>
                        {workoutTypeLabel(value) || value}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
            </>
          ) : (
            <div className="g-wp-group">
              {/* The long run is a Library workout: its planned paces, like a quality session's. */}
              {run.kind === 'long' && steps.length > 0 ? (
                <div className="g-wp-pinned" data-testid="wp-pinned-paces">
                  <span className="g-small g-muted">{t('Planned paces')}</span>
                  <AssignPartsTable steps={steps} compact cards={!desktop}
                    athleteId={row.athleteId} athleteName={row.name} title={pickedName} />
                </div>
              ) : null}
              <div className="g-wp-gr" data-static="">
                <span className="g-small">{t('{title} · distance', { title: suggestionTitle(run) })}</span>
                <span className="flex items-center gap-2">
                  <button type="button" className="g-icon-btn" aria-label={t('One km less')} disabled={run.km <= 3} onClick={() => setKm(Math.max(3, Math.round(run.km) - 1))}>
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <b className="g-num g-body">{Math.round(run.km)}</b>
                  <button type="button" className="g-icon-btn" aria-label={t('One km more')} onClick={() => setKm(Math.round(run.km) + 1)}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </span>
              </div>
              {run.kind === 'easy' ? (
                <div className="g-wp-gr" data-static="">
                  <span className="g-small">{t('Target')}</span><span className="g-small g-muted">{t('No pace target')}</span>
                </div>
              ) : null}
            </div>
          )}
          {moveDates.length > 1 ? (
            <>
              <span className="g-small g-muted">{t('Move to another day')}</span>
              <div className="flex min-w-0 flex-wrap gap-1.5">
                {weekDates(api.weekStart).map((date) => (
                  <button key={date} type="button" className="g-chip g-chip-sm" aria-pressed={date === target.date}
                    disabled={date !== target.date && !moveDates.includes(date)} onClick={() => move(date)}>
                    {weekday(date)}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          <button type="button" className="g-btn" onClick={remove}><X aria-hidden="true" />{t('Remove from the proposal')}</button>
          <span className="g-caption g-muted">{t('Every change locks the workout 🔒, and the easy runs rebalance around it to the proposed volume.')}</span>
        </div>
      ) : null}
    </BottomSheet>
  );
}

/** The race and its warm-up as the athlete gets them after approval. */
function raceLines(api: WeekProposalsApi, athleteId: string, date: string) {
  const plan = api.autofill.results.get(athleteId)?.racePlans.find((item) => item.date === date && item.status === 'ok');
  if (!plan) return [];
  const race = { id: `race:${date}`, date, type: 'race', title: raceName(plan), code: raceCode(plan), km: planTotals(plan.segments).km };
  return plan.warmup.enabled
    ? [{ id: `warmup:${date}`, date, type: 'easy', title: t('Race warm-up'), code: warmupCode(plan.warmup), km: warmupKm(plan.warmup) }, race]
    : [race];
}

/** What the athlete gets after approval: plain workouts, no "proposed", no reasons and no phase. */
function PreviewSheet({ api, row, onClose }: { api: WeekProposalsApi; row: ProposalRow | undefined; onClose: () => void }) {
  const lines = row
    ? weekDates(api.weekStart).flatMap((date) => [...raceLines(api, row.athleteId, date), ...dayItems(api, row.athleteId, date).map((item) => {
      if (item.kind === 'own') {
        const type = normalizeWorkoutType(item.assignment.workoutType ?? '') || 'easy';
        return { id: item.assignment.assignedWorkoutId, date, type, title: item.assignment.name || workoutTypeLabel(type), code: item.assignment.code ?? '', km: (item.assignment.estimatedDistanceMeters ?? 0) / 1000 };
      }
      const run = item.suggestion;
      const type = run.kind === 'quality' ? normalizeWorkoutType(run.workoutType ?? '') || 'other' : run.kind;
      return { id: run.id, date, type, title: run.kind === 'quality' ? run.name || suggestionTitle(run) : suggestionTitle(run), code: run.code ?? '', km: run.km };
    })])
    : [];
  return (
    <BottomSheet open={Boolean(row)} onOpenChange={(next) => { if (!next) onClose(); }} size="md"
      title={row ? t('How {name} will see the week', { name: row.name }) : ''}>
      {row ? (
        <div className="flex min-w-0 flex-col gap-2">
          <span className="g-small text-g-text-2">{t('Regular workouts, like any workout you schedule. No "proposed", no reasons and no phase.')}</span>
          <div className="g-wp-group">
            {lines.map((line) => (
              <div key={line.id} className="g-wp-gr" data-static="">
                <span className="g-wp-bar" style={{ background: typeColor(line.type) }} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <b className="g-small">{weekday(line.date)} {shortDate(line.date)} · {line.title}</b>
                  {line.code ? <bdi dir="ltr" className="g-num g-caption g-muted text-start">{line.code}</bdi> : null}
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

export function WeekProposal() {
  const [params, setParams] = useSearchParams();
  const desktop = useIsDesktopDialog();
  const today = todayIsoDate();
  const weekStart = params.get('week') || proposalWeekStart(today) || shiftWeeks(today, 1);
  const api = useWeekProposals(weekStart);
  const athleteId = params.get('athlete');
  const row = athleteId ? api.proposals.find((item) => item.athleteId === athleteId) : undefined;
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const openAthlete = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('athlete', id);
    else next.delete('athlete');
    // On a phone the athlete is its own page: back returns to the list.
    setParams(next, { replace: desktop || !id });
    if (!desktop) window.scrollTo(0, 0);
  };

  const readyIds = api.proposals.filter((item) => item.status === 'ready').map((item) => item.athleteId);
  const approveReady = (
    <button type="button" className="g-btn g-btn-accent w-full" disabled={readyIds.length === 0 || api.autofill.busyIds.length > 0}
      onClick={() => void api.autofill.approve(readyIds)}>
      <Check aria-hidden="true" />
      {readyIds.length > 0 ? t('Approve {count} ready', { count: readyIds.length }) : t('No ready weeks')}
    </button>
  );

  const phoneAthlete = !desktop && athleteId;
  const back = phoneAthlete
    ? <button type="button" className="g-btn g-btn-sm" onClick={() => openAthlete(null)}>{t('Week proposal')}</button>
    : <PageBackNavigation fallback={{ to: '/planning', label: t('Today') }} />;
  const title = phoneAthlete ? row?.name ?? t('Week proposal') : t('Week proposal');
  const subtitle = phoneAthlete
    ? goalLine(api, athleteId)
    : t('{range} · {count} athletes', { range: weekRangeText(weekStart), count: api.proposals.length });

  let body;
  if (api.load.status === 'loading') body = <GlassLoadingState label={t('Building the proposed weeks...')} />;
  else if (api.load.status === 'error') body = <GlassErrorState title={t('Could not load the proposed weeks.')} description={api.load.message} onRetry={api.reload} />;
  else if (api.contextError) body = <GlassErrorState title={t('Could not load the proposed weeks.')} description={api.contextError} onRetry={api.reload} />;
  else if (phoneAthlete) {
    body = row ? (
      <>
        <AthleteDetail api={api} row={row} onEdit={setEditing} onPreview={() => setPreview(row.athleteId)} />
        <div className="g-wp-cta"><Decision api={api} row={row} /></div>
      </>
    ) : <GlassEmptyState title={t('This athlete is not in the proposal')} />;
  } else if (desktop) {
    body = (
      <div className="g-wp-layout" data-aside={row ? '' : undefined}>
        <div className="flex min-w-0 flex-col gap-3">
          <ProposalList api={api} selectedId={athleteId} onOpen={openAthlete} />
          <div className="g-wp-cta">{approveReady}</div>
        </div>
        {row ? (
          <aside className="g-glass g-card g-wp-side flex min-w-0 flex-col gap-3" aria-label={row.name}>
            <div className="flex min-w-0 items-center gap-2">
              <div className="min-w-0 flex-1">
                <FitOneLine className="g-body font-bold">{row.name}</FitOneLine>
                <span className="g-caption g-muted">{goalLine(api, row.athleteId)}</span>
              </div>
              <button type="button" className="g-icon-btn" aria-label={t('Close')} onClick={() => openAthlete(null)}><X className="h-4 w-4" aria-hidden="true" /></button>
            </div>
            <AthleteDetail api={api} row={row} onEdit={setEditing} onPreview={() => setPreview(row.athleteId)} />
            <div className="flex min-w-0 gap-2"><Decision api={api} row={row} /></div>
          </aside>
        ) : null}
      </div>
    );
  } else {
    body = (
      <>
        <ProposalList api={api} selectedId={null} onOpen={openAthlete} />
        <div className="g-wp-cta">{approveReady}</div>
      </>
    );
  }

  return (
    <div className="g-page-stack flex w-full min-w-0 flex-col px-4 pb-10 pt-safe lg:px-0 lg:pb-0 lg:pt-0" data-testid="week-proposal">
      <PageHeader leading={back} title={title} subtitle={subtitle} />
      {body}
      <EditSheet api={api} target={editing} onTarget={setEditing} onClose={() => setEditing(null)} />
      <PreviewSheet api={api} row={preview ? api.proposals.find((item) => item.athleteId === preview) : undefined} onClose={() => setPreview(null)} />
      <BoardToast toast={api.toast} onDismiss={api.dismissToast} />
    </div>
  );
}
