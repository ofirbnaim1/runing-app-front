import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Flag } from 'lucide-react';
import {
  approveSeasonPlan,
  deleteSeasonPlan,
  previewSeasonPlan,
  saveSeasonPlan,
  updateAthleteWeeklyRunningTarget,
} from '../../../api/coach';
import type {
  SaveSeasonPlanRequest,
  SeasonBlock,
  SeasonPhase,
  SeasonPlan,
  SeasonPlanContextResponse,
  SeasonPlanWarning,
  SeasonWeek,
} from '../../../api/planning-contracts';
import { t, tn } from '../../../i18n/i18n.ts';
import { formatMonthDay } from '../../../utils/coachGlass';
import {
  applyWeekEdit,
  kmText,
  LONG_RUN_KINDS,
  longRunLabel,
  parseKm,
  peakToSave,
  phaseLabel,
  SESSION_KINDS,
  sessionLabel,
  shiftWeek,
  toSaveRequest,
  warningText,
  weekDates,
  weekSessions,
} from '../../../utils/seasonPlan.ts';
import { BottomSheet, ChoiceChips, GroupedInputRow, GroupedRow, GroupedSection, KeyValueRow, SheetFooterStatus } from '../../glass';
import { useIsDesktopDialog } from '../../ui/bottom-sheet';
import { cn } from '../../ui/utils';
import { SeasonArc } from './SeasonArc';
import { SeasonWeekEditor } from './SeasonWeekEditor';

export type SeasonStep = 0 | 1 | 2;

export type SeasonPlanSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  athleteId: string;
  context: SeasonPlanContextResponse;
  /** 0 to build, 2 to open the weeks of a saved season. */
  startStep: SeasonStep;
  /** The saved plan changed; null = deleted. */
  onSaved: (plan: SeasonPlan | null, approvedNow: boolean) => void;
  /** The chooser's "Other": races are added on the athlete's profile. */
  onAddRace: () => void;
};

const STEP_LABELS = [() => t('Structure'), () => t('Quality by block'), () => t('Review')];
const PREVIEW_DELAY_MS = 300;
const OTHER_RACE = 'other';

function Stepper({ step }: { step: SeasonStep }) {
  return (
    <ol className="m-0 flex list-none items-center gap-2 p-0" aria-label={t('Steps')}>
      {STEP_LABELS.map((label, index) => (
        <li key={index} className="flex min-w-0 flex-1 flex-col gap-1.5" aria-current={index === step ? 'step' : undefined}>
          <span className={cn('h-1 rounded-full', index <= step ? 'bg-[var(--g-accent-strong)]' : 'bg-white/10')} />
          <span className={cn('t-caption', index === step ? 'font-semibold text-g-text' : 'text-g-muted')}>
            {index + 1}. {label()}
          </span>
        </li>
      ))}
    </ol>
  );
}

function weekTags(week: SeasonWeek): string[] {
  return [
    ...week.races.map((race) => race.name),
    week.deload ? t('Lighter') : '',
    week.postRace ? t('After race') : '',
  ].filter(Boolean);
}

/** A km value, or the honest empty state: a number only exists once a formula or the coach set it. */
function Km({ value }: { value: number | null | undefined }) {
  return value == null
    ? <span className="g-muted">—</span>
    : <bdi dir="ltr" className="g-num">{value}</bdi>;
}

function WeekListRow({ plan, week, onOpen }: { plan: SeasonPlan; week: SeasonWeek; onOpen: () => void }) {
  const sessions = weekSessions(plan, week);
  const tags = weekTags(week);
  return (
    <button type="button" className="g-season-week" data-phase={week.phase} onClick={onOpen} data-testid={`season-week-${week.number}`}>
      <span className="flex min-w-0 items-baseline justify-between gap-3">
        <span className="g-body font-semibold">{t('Week {number}', { number: week.number })}</span>
        <span className="g-small g-muted">{weekDates(week.weekStart)}</span>
      </span>
      <span className="g-small flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span>{t('Km')}: <Km value={week.plannedKm} /></span>
        <span>{t('Long')}: <Km value={week.longKm} /></span>
      </span>
      <span className="g-small g-muted min-w-0 break-words">
        {[sessions.key, sessions.second, sessions.longRun].filter(Boolean).join(' · ') || t('Not chosen')}
      </span>
      {tags.length ? <span className="g-small min-w-0 break-words text-g-text">{tags.join(' · ')}</span> : null}
    </button>
  );
}

function WeeksTable({ plan, onOpen }: { plan: SeasonPlan; onOpen: (week: SeasonWeek) => void }) {
  return (
    <div className="g-table-scroll">
      <table className="g-table g-roster-table g-season-table">
        <thead>
          <tr>
            <th>{t('Week')}</th>
            <th>{t('Dates')}</th>
            <th>{t('Block')}</th>
            <th>{t('Km')}</th>
            <th>{t('Long')}</th>
            <th>{t('Key session')}</th>
            <th>{t('Second')}</th>
            <th>{t('Long run type')}</th>
          </tr>
        </thead>
        <tbody>
          {plan.weeks.map((week) => {
            const sessions = weekSessions(plan, week);
            const tags = weekTags(week);
            return (
              <tr key={week.weekStart} data-phase={week.phase} tabIndex={0} onClick={() => onOpen(week)} onKeyDown={(event) => { if (event.key === 'Enter') onOpen(week); }}>
                <td><bdi dir="ltr" className="g-num">{week.number}</bdi></td>
                <td className="whitespace-nowrap">{weekDates(week.weekStart)}</td>
                <td>
                  {phaseLabel(week.phase)}
                  {tags.length ? <div className="g-small g-muted">{tags.join(' · ')}</div> : null}
                </td>
                <td><Km value={week.plannedKm} /></td>
                <td><Km value={week.longKm} /></td>
                <td>{sessions.key || '—'}</td>
                <td>{sessions.second || '—'}</td>
                <td>{sessions.longRun || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function BlockRows({
  block,
  openRow,
  onToggle,
  onChange,
}: {
  block: SeasonBlock;
  openRow: string;
  onToggle: (row: string) => void;
  onChange: (block: SeasonBlock) => void;
}) {
  const sessionOptions: { value: string; label: string }[] = SESSION_KINDS.map((value) => ({ value, label: sessionLabel(value) }));
  const longOptions: { value: string; label: string }[] = LONG_RUN_KINDS.map((value) => ({ value, label: longRunLabel(value) }));
  const row = (name: string) => `${block.phase}-${name}`;
  const otherField = (value: string | null | undefined, label: string, set: (text: string) => void) => (
    <input className="g-glist-input g-season-other" aria-label={label} placeholder={t('Your words')} maxLength={80} value={value ?? ''} onChange={(event) => set(event.target.value)} />
  );
  return (
    <GroupedSection title={tn(block.weeks, '{phase} · 1 week', '{phase} · {count} weeks', { phase: phaseLabel(block.phase) })} data-testid={`season-block-${block.phase}`}>
      <GroupedRow
        label={t('Key session')}
        value={sessionLabel(block.keySession, block.keySessionOther)}
        placeholder={t('Not chosen')}
        open={openRow === row('key')}
        onToggle={() => onToggle(row('key'))}
      >
        <ChoiceChips ariaLabel={t('Key session')} options={sessionOptions} value={block.keySession} onChange={(keySession) => onChange({ ...block, keySession })} />
        {block.keySession === 'other' ? otherField(block.keySessionOther, t('Key session'), (keySessionOther) => onChange({ ...block, keySessionOther })) : null}
      </GroupedRow>
      <GroupedRow
        label={t('Second session')}
        value={sessionLabel(block.secondSession, block.secondSessionOther)}
        placeholder={t('Not chosen')}
        open={openRow === row('second')}
        onToggle={() => onToggle(row('second'))}
      >
        <ChoiceChips ariaLabel={t('Second session')} options={sessionOptions} value={block.secondSession} onChange={(secondSession) => onChange({ ...block, secondSession })} />
        {block.secondSession === 'other' ? otherField(block.secondSessionOther, t('Second session'), (secondSessionOther) => onChange({ ...block, secondSessionOther })) : null}
      </GroupedRow>
      <GroupedRow
        label={t('Long run')}
        value={longRunLabel(block.longRun, block.longRunOther)}
        placeholder={t('Not chosen')}
        open={openRow === row('long')}
        onToggle={() => onToggle(row('long'))}
      >
        <ChoiceChips ariaLabel={t('Long run')} options={longOptions} value={block.longRun} onChange={(longRun) => onChange({ ...block, longRun })} />
        {block.longRun === 'other' ? otherField(block.longRunOther, t('Long run'), (longRunOther) => onChange({ ...block, longRunOther })) : null}
      </GroupedRow>
    </GroupedSection>
  );
}

/**
 * The coach builds and edits one athlete's season: structure, quality per block, then the weeks. Moving to the
 * weeks saves a draft, so nothing typed is lost; a change to a week saves at once. Coach-only.
 */
export function SeasonPlanSheet({ open, onOpenChange, athleteId, context, startStep, onSaved, onAddRace }: SeasonPlanSheetProps) {
  const initial = context.plan ?? context.draft;
  const isDesktop = useIsDesktopDialog();
  const [step, setStep] = useState<SeasonStep>(startStep);
  const [fromReview, setFromReview] = useState(startStep === 2);
  const [plan, setPlan] = useState<SeasonPlan | null>(initial ?? null);
  const [form, setForm] = useState<SaveSeasonPlanRequest | null>(initial ? toSaveRequest(initial) : null);
  const [warnings, setWarnings] = useState<SeasonPlanWarning[]>(context.warnings);
  const [editing, setEditing] = useState<SeasonWeek | null>(null);
  const [openRow, setOpenRow] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saved, setSaved] = useState(Boolean(context.plan));
  const [peakKm, setPeakKm] = useState(kmText(initial?.peakWeeklyKm));
  const [peakLong, setPeakLong] = useState(kmText(initial?.peakLongKm));
  const previewRun = useRef(0);

  // A preview answers for the form as it was: only the newest one may land.
  useEffect(() => {
    if (!form || step === 2) return undefined;
    const run = ++previewRun.current;
    const timer = window.setTimeout(() => {
      previewSeasonPlan(athleteId, form)
        .then((result) => {
          if (run !== previewRun.current) return;
          setPlan(result.plan);
          setWarnings(result.warnings);
          setError('');
        })
        .catch(() => {
          if (run === previewRun.current) setError(t('These blocks do not fit the weeks until the race.'));
        });
    }, PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [athleteId, form, step]);

  const races = context.races;
  const prepRaces = useMemo(
    () => races.filter((race) => form && race.goalId !== form.raceGoalId && plan && race.date < plan.raceDate),
    [races, form, plan],
  );

  if (!form || !plan) return null;

  const update = (patch: Partial<SaveSeasonPlanRequest>) => setForm((current) => (current ? { ...current, ...patch } : current));
  // The peak has no copy on the plan: this row reads and writes the athlete's weekly target itself.
  const savePeak = async () => {
    const shown = plan.peakWeeklyKm;
    const km = peakToSave(peakKm, shown);
    if (km == null) {
      setPeakKm(kmText(shown));
      return;
    }
    try {
      await updateAthleteWeeklyRunningTarget(athleteId, km, undefined, true);
      setPlan((current) => (current ? { ...current, peakWeeklyKm: km } : current));
      setError('');
    } catch {
      setPeakKm(kmText(shown));
      setError(t('Could not update the weekly target.'));
    }
  };
  const toggleRow = (row: string) => setOpenRow((current) => (current === row ? '' : row));
  const blockByPhase = (phase: SeasonPhase) => form.blocks.find((block) => block.phase === phase);
  const setBlock = (next: SeasonBlock) => update({ blocks: form.blocks.map((block) => (block.phase === next.phase ? next : block)) });
  const setBlockWeeks = (phase: SeasonPhase, value: string) => {
    const weeks = Number(value);
    const block = blockByPhase(phase);
    if (block && Number.isInteger(weeks) && weeks >= 0) setBlock({ ...block, weeks });
  };

  const persist = async (request: SaveSeasonPlanRequest) => {
    setSaving(true);
    setError('');
    try {
      const result = await saveSeasonPlan(athleteId, request);
      setPlan(result.plan);
      setWarnings(result.warnings);
      setForm(toSaveRequest(result.plan));
      setSaved(true);
      onSaved(result.plan, false);
      return true;
    } catch {
      setError(t('Could not save the season. Try again.'));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const goToReview = async () => {
    if (await persist(form)) setStep(2);
  };

  const saveWeek = async () => {
    if (!editing) return;
    if (await persist({ ...form, weeks: applyWeekEdit(form.weeks, editing) })) setEditing(null);
  };

  const approve = async () => {
    setSaving(true);
    setError('');
    try {
      const result = await approveSeasonPlan(athleteId);
      onSaved(result.plan, true);
      onOpenChange(false);
    } catch {
      setError(t('Could not save the season. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setSaving(true);
    setError('');
    try {
      await deleteSeasonPlan(athleteId);
      onSaved(null, false);
      onOpenChange(false);
    } catch {
      setError(t('Could not save the season. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const raceOptions = [
    ...races.map((race) => ({ value: race.goalId, label: race.name })),
    { value: OTHER_RACE, label: t('Other') },
  ];
  const targetName = races.find((race) => race.goalId === form.raceGoalId)?.name ?? plan.raceName;
  const approved = plan.status === 'approved';
  const warningCount = warnings.length;

  let footer: ReactNode;
  if (editing) {
    footer = (
      <>
        <button type="button" className="g-btn" onClick={() => setEditing(null)} disabled={saving}>{t('Back')}</button>
        <button type="button" className="g-btn g-btn-accent" onClick={() => void saveWeek()} disabled={saving} data-testid="season-week-save">
          {saving ? t('Saving…') : t('Save week')}
        </button>
      </>
    );
  } else if (step === 0) {
    footer = (
      <>
        <button type="button" className="g-btn" onClick={() => (fromReview ? void goToReview() : onOpenChange(false))} disabled={saving || (fromReview && Boolean(error))}>{fromReview ? t('Back') : t('Cancel')}</button>
        <button type="button" className="g-btn g-btn-accent" onClick={() => setStep(1)} disabled={Boolean(error)} data-testid="season-next">{t('Next')}</button>
      </>
    );
  } else if (step === 1) {
    footer = (
      <>
        <button type="button" className="g-btn" onClick={() => setStep(0)} disabled={saving}>{t('Back')}</button>
        <button type="button" className="g-btn g-btn-accent" onClick={() => void goToReview()} disabled={saving || Boolean(error)} data-testid="season-next">
          {saving ? t('Saving…') : t('Next')}
        </button>
      </>
    );
  } else {
    footer = (
      <>
        {warningCount ? (
          <span className="basis-full md:basis-auto md:me-auto">
            <SheetFooterStatus tone="warn">{tn(warningCount, 'One warning, not blocking', '{count} warnings, not blocking')}</SheetFooterStatus>
          </span>
        ) : null}
        <button type="button" className="g-btn" onClick={() => { setFromReview(true); setStep(0); }} disabled={saving} data-testid="season-edit">{t('Edit season')}</button>
        {approved ? (
          <button type="button" className="g-btn g-btn-accent" onClick={() => onOpenChange(false)}>{t('Finish')}</button>
        ) : (
          <button type="button" className="g-btn g-btn-accent" onClick={() => void approve()} disabled={saving} data-testid="season-approve">
            {saving ? t('Saving…') : t('Approve the season')}
          </button>
        )}
      </>
    );
  }

  const title = editing ? t('Week {number}', { number: editing.number }) : t('Season plan');
  const description = editing ? weekDates(editing.weekStart) : targetName;

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => { if (!saving) onOpenChange(next); }}
      title={title}
      description={description}
      size="xl"
      className="max-w-5xl"
      footer={footer}
      data-testid="season-plan-sheet"
    >
      {editing ? (
        <SeasonWeekEditor plan={plan} week={editing} onChange={setEditing} />
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          <Stepper step={step} />

          {step === 0 ? (
            <div className="g-season-split">
              <div className="flex min-w-0 flex-col gap-4">
                <GroupedSection title={t('Season race')} note={t("Races are added on the athlete's profile.")}>
                  <GroupedRow label={t('Target race')} value={targetName} open={openRow === 'race'} onToggle={() => toggleRow('race')}>
                    <ChoiceChips
                      ariaLabel={t('Target race')}
                      options={raceOptions}
                      value={form.raceGoalId}
                      onChange={(raceGoalId) => {
                        if (raceGoalId === OTHER_RACE) onAddRace();
                        else update({ raceGoalId });
                      }}
                    />
                  </GroupedRow>
                  <div className="g-glist-item">
                    <div className="g-glist-row">
                      <span className="g-glist-label">{t('Opening week')}</span>
                      <span className="g-glist-value inline-flex items-center gap-2">
                        <button type="button" className="g-icon-btn" aria-label={t('Earlier week')} onClick={() => update({ startWeek: shiftWeek(form.startWeek, -1) })}>
                          <ChevronRight aria-hidden="true" className="h-4 w-4" />
                        </button>
                        <span className="g-num whitespace-nowrap">{formatMonthDay(form.startWeek)}</span>
                        <button type="button" className="g-icon-btn" aria-label={t('Later week')} onClick={() => update({ startWeek: shiftWeek(form.startWeek, 1) })}>
                          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </span>
                    </div>
                  </div>
                  <div className="g-glist-item">
                    <div className="g-glist-row">
                      <span className="g-glist-label">{t('Prep races')}</span>
                      <span className="g-glist-value">
                        {prepRaces.length ? prepRaces.map((race) => race.name).join(' · ') : <span className="g-glist-empty">{t('None')}</span>}
                      </span>
                    </div>
                  </div>
                </GroupedSection>

                <GroupedSection title={t('Starting point · from the runs')}>
                  <div className="flex min-w-0 flex-col gap-2 p-3">
                    <KeyValueRow label={t('Weekly volume')} value={context.startingPoint.weeklyKm != null ? <bdi dir="ltr">{context.startingPoint.weeklyKm}</bdi> : '—'} hint={context.startingPoint.weeklyKm != null ? t('km') : undefined} />
                    <KeyValueRow label={t('Longest run')} value={context.startingPoint.longestKm != null ? <bdi dir="ltr">{context.startingPoint.longestKm}</bdi> : '—'} hint={context.startingPoint.longestKm != null ? t('km') : undefined} />
                    <KeyValueRow label="VDOT" value={context.startingPoint.vdot != null ? <bdi dir="ltr">{context.startingPoint.vdot}</bdi> : '—'} />
                  </div>
                </GroupedSection>
              </div>

              <div className="flex min-w-0 flex-col gap-4">
                <SeasonArc plan={plan} />
                <GroupedSection title={t('The structure')} note={t('0 means no lighter weeks. Peak values can stay empty until the formulas fill them.')}>
                  <div className="g-glist-item">
                    <div className="g-glist-row">
                      <span className="g-glist-label">{t('Build weeks')}</span>
                      <span className="g-glist-value g-num"><bdi dir="ltr">{plan.blocks.find((block) => block.phase === 'build')?.weeks ?? 0}</bdi></span>
                    </div>
                  </div>
                  <GroupedInputRow label={t('Specific weeks')} inputMode="numeric" value={String(blockByPhase('specific')?.weeks ?? 0)} onChange={(value) => setBlockWeeks('specific', value)} data-testid="season-specific-weeks" />
                  <GroupedInputRow label={t('Taper weeks')} inputMode="numeric" value={String(blockByPhase('taper')?.weeks ?? 0)} onChange={(value) => setBlockWeeks('taper', value)} />
                  <GroupedInputRow label={t('Lighter week every')} inputMode="numeric" unit={t('weeks')} value={String(form.deloadEvery)} onChange={(value) => { const every = Number(value); if (Number.isInteger(every) && every >= 0 && every <= 8) update({ deloadEvery: every }); }} />
                  <GroupedInputRow label={t('Peak weekly volume')} note={t('This is the weekly target. A change here updates it everywhere.')} inputMode="decimal" unit={t('km')} value={peakKm} onChange={setPeakKm} onBlur={() => void savePeak()} />
                  <GroupedInputRow label={t('Peak long run')} inputMode="decimal" unit={t('km')} value={peakLong} onChange={(value) => { setPeakLong(value); update({ peakLongKm: parseKm(value) }); }} />
                </GroupedSection>
              </div>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="flex min-w-0 flex-col gap-3">
              <div className="g-season-blocks">
                {plan.blocks.filter((block) => block.weeks > 0).map((shown) => {
                  const block = blockByPhase(shown.phase) ?? shown;
                  return <BlockRows key={block.phase} block={{ ...block, weeks: shown.weeks }} openRow={openRow} onToggle={toggleRow} onChange={setBlock} />;
                })}
              </div>
              <p className="g-small g-muted m-0">{t('In a race week the race takes the place of the key session.')}</p>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="flex min-w-0 flex-col gap-3">
              <SeasonArc plan={plan} />
              {warnings.length ? (
                <ul className="g-season-warnings" data-testid="season-warnings">
                  {warnings.map((warning, index) => <li key={index}>{warningText(warning)}</li>)}
                </ul>
              ) : null}
              {isDesktop ? (
                <WeeksTable plan={plan} onOpen={setEditing} />
              ) : (
                <div className="flex min-w-0 flex-col gap-2">
                  {plan.weeks.map((week) => <WeekListRow key={week.weekStart} plan={plan} week={week} onOpen={() => setEditing(week)} />)}
                </div>
              )}
              <p className="g-small g-muted m-0 inline-flex items-center gap-1.5">
                <Flag aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                {plan.raceName} · {formatMonthDay(plan.raceDate)}
              </p>
              <p className="g-small g-muted m-0">{t('Nothing here reaches the athlete.')}</p>
              {saved ? (
                confirmDelete ? (
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="g-small">{t('Is it right to delete this season?')}</span>
                    <button type="button" className="g-btn" onClick={() => setConfirmDelete(false)} disabled={saving}>{t('Cancel')}</button>
                    <button type="button" className="g-btn" onClick={() => void remove()} disabled={saving} data-testid="season-delete-confirm">{t('Delete')}</button>
                  </div>
                ) : (
                  <button type="button" className="g-btn self-start" onClick={() => setConfirmDelete(true)} data-testid="season-delete">{t('Delete season')}</button>
                )
              ) : null}
            </div>
          ) : null}

          {error ? <p className="g-small m-0 text-missed" role="alert">{error}</p> : null}
        </div>
      )}
      {editing && error ? <p className="g-small mt-3 text-missed" role="alert">{error}</p> : null}
    </BottomSheet>
  );
}
