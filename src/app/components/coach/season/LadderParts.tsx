import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { SaveSeasonPlanRequest, SeasonBlock, SeasonGoalKind, SeasonPlan, SeasonStartModifier, SeasonWeek, SeasonWeekProgress } from '../../../api/planning-contracts';
import { SEASON_GOAL_KINDS } from '../../../api/planning-contracts';
import { t, tn } from '../../../i18n/i18n.ts';
import { formatMonthDay } from '../../../utils/coachGlass';
import {
  goalKindLabel,
  ladderStepText,
  ladderWeekText,
  minutesText,
  phaseLabel,
  SESSION_COUNTS,
  shiftWeek,
  START_LEVELS,
  START_MODIFIERS,
  startLevelLabel,
  startModifierLabel,
  weekDates,
  weekTags,
} from '../../../utils/seasonPlan.ts';
import { ChoiceChips, GroupedInputRow, GroupedRow, GroupedSection, MultiChoiceChips } from '../../glass';

// The pieces of the season sheet for a goal with no race: the walk-run ladder, planned in minutes.

type Update = (patch: Partial<SaveSeasonPlanRequest>) => void;

function Minutes({ value }: { value: number | null | undefined }) {
  return value == null ? <span className="g-muted">—</span> : <bdi dir="ltr" className="g-num">{minutesText(value)}</bdi>;
}

function ReadRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="g-glist-item">
      <div className="g-glist-row">
        <span className="g-glist-label">{label}</span>
        <span className="g-glist-value">{value}</span>
      </div>
    </div>
  );
}

/** "The goal" and its approximate date, under the target race row. */
export function LadderGoalRows({ form, update, openRow, onToggle }: { form: SaveSeasonPlanRequest; update: Update; openRow: string; onToggle: (row: string) => void }) {
  const options = SEASON_GOAL_KINDS.map((value) => ({ value, label: goalKindLabel(value) }));
  const target = form.targetDate ?? form.startWeek;
  return (
    <>
      <GroupedRow
        label={t('The goal')}
        value={goalKindLabel(form.goalKind, form.goalOther)}
        open={openRow === 'goal'}
        onToggle={() => onToggle('goal')}
        data-testid="season-goal-kind"
      >
        <ChoiceChips<SeasonGoalKind>
          ariaLabel={t('The goal')}
          options={options}
          value={form.goalKind ?? ''}
          onChange={(goalKind) => update({ goalKind, blocks: [] })}
        />
        {form.goalKind === 'other' ? (
          <input
            className="g-glist-input g-season-other"
            aria-label={t('The goal')}
            placeholder={t('Your words')}
            maxLength={80}
            value={form.goalOther ?? ''}
            onChange={(event) => update({ goalOther: event.target.value })}
          />
        ) : null}
      </GroupedRow>
      <div className="g-glist-item">
        <div className="g-glist-row">
          <span className="g-glist-label">{t('Target date (approximate)')}</span>
          <span className="g-glist-value inline-flex items-center gap-2">
            <button type="button" className="g-icon-btn" aria-label={t('Earlier week')} onClick={() => update({ targetDate: shiftWeek(target, -1) })}>
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
            <span className="g-num whitespace-nowrap" data-testid="season-target-date">{formatMonthDay(target)}</span>
            <button type="button" className="g-icon-btn" aria-label={t('Later week')} onClick={() => update({ targetDate: shiftWeek(target, 1) })}>
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            </button>
          </span>
        </div>
      </div>
    </>
  );
}

/** The opening level the coach picks by a sentence, and the two things that move it. No runs to read yet. */
export function LadderStartSection({ form, update, openRow, onToggle }: { form: SaveSeasonPlanRequest; update: Update; openRow: string; onToggle: (row: string) => void }) {
  const levels = START_LEVELS.map((level) => ({
    value: String(level),
    label: t('Level {number}', { number: level }),
    hint: startLevelLabel(level),
  }));
  const modifiers = START_MODIFIERS.map((value) => ({ value, label: startModifierLabel(value) }));
  const chosen = form.startModifiers ?? [];
  const toggle = (modifier: SeasonStartModifier) => update({
    startModifiers: chosen.includes(modifier) ? chosen.filter((item) => item !== modifier) : [...chosen, modifier],
  });
  return (
    <GroupedSection
      title={t('Starting point · no runs yet')}
      note={t('Not sure? 5 times one minute running and two minutes walking. Effort up to 4 of 10: level 2. 5 to 6: level 1. 7 and up, or pain: level 0.')}
      data-testid="season-start-level"
    >
      <GroupedRow
        label={t('Opening level')}
        value={form.startLevel != null ? t('Level {number}', { number: form.startLevel }) : null}
        placeholder={t('Not chosen')}
        open={openRow === 'level'}
        onToggle={() => onToggle('level')}
      >
        <ChoiceChips
          ariaLabel={t('Opening level')}
          variant="cards"
          options={levels}
          value={form.startLevel != null ? String(form.startLevel) : ''}
          onChange={(value) => update({ startLevel: Number(value) })}
        />
        <MultiChoiceChips<SeasonStartModifier> ariaLabel={t('Opening level')} options={modifiers} value={chosen} onToggle={toggle} />
      </GroupedRow>
    </GroupedSection>
  );
}

/** The ladder's structure: its length follows the level, consolidation is typed for 10 km only. */
export function LadderStructure({ plan, form, update }: { plan: SeasonPlan; form: SaveSeasonPlanRequest; update: Update }) {
  const weeksOf = (phase: string) => plan.blocks.find((block) => block.phase === phase)?.weeks ?? 0;
  const tenK = form.goalKind === 'continuous_10k';
  const ladder = plan.weeks.filter((week) => week.phase === 'ladder');
  const lastLadder = ladder[ladder.length - 1];
  const longestRun = Math.max(0, ...plan.weeks.map((week) => week.continuousMinutes ?? 0));
  const setConsolidation = (value: string) => {
    const weeks = Number(value);
    if (!Number.isInteger(weeks) || weeks < 0) return;
    const blocks = form.blocks.length ? form.blocks : plan.blocks;
    update({ blocks: blocks.map((block) => (block.phase === 'consolidation' ? { ...block, weeks } : block)) });
  };
  return (
    <GroupedSection title={t('The structure')}>
      <ReadRow label={t('Ladder weeks')} value={<bdi dir="ltr" className="g-num">{weeksOf('ladder')}</bdi>} />
      {tenK ? (
        <GroupedInputRow label={t('Consolidation weeks')} inputMode="numeric" value={String(weeksOf('consolidation'))} onChange={setConsolidation} data-testid="season-consolidation-weeks" />
      ) : (
        <ReadRow label={t('Consolidation weeks')} value={<bdi dir="ltr" className="g-num">{weeksOf('consolidation')}</bdi>} />
      )}
      {tenK ? (
        <GroupedInputRow
          label={t('Lighter week every')}
          inputMode="numeric"
          unit={t('weeks')}
          value={String(form.deloadEvery)}
          onChange={(value) => { const every = Number(value); if (Number.isInteger(every) && every >= 0 && every <= 8) update({ deloadEvery: every }); }}
        />
      ) : null}
      <ReadRow label={t('Weekly time at the end of the ladder')} value={<Minutes value={lastLadder?.weekMinutes} />} />
      <ReadRow label={t('Longest non-stop run')} value={longestRun > 0 ? <Minutes value={longestRun} /> : <span className="g-muted">—</span>} />
    </GroupedSection>
  );
}

/** A block of the ladder plan: how many sessions a week. The ladder has no key session. */
export function LadderBlockRows({ block, openRow, onToggle, onChange }: { block: SeasonBlock; openRow: string; onToggle: (row: string) => void; onChange: (block: SeasonBlock) => void }) {
  const row = `${block.phase}-sessions`;
  const options = SESSION_COUNTS.map((count) => ({
    value: String(count),
    label: count === 4 ? t('4 (only after 3 clean weeks)') : String(count),
  }));
  return (
    <GroupedSection title={tn(block.weeks, '{phase} · 1 week', '{phase} · {count} weeks', { phase: phaseLabel(block.phase) })} data-testid={`season-block-${block.phase}`}>
      <GroupedRow label={t('Sessions a week')} value={<bdi dir="ltr">{block.sessions ?? 3}</bdi>} open={openRow === row} onToggle={() => onToggle(row)}>
        <ChoiceChips ariaLabel={t('Sessions a week')} options={options} value={String(block.sessions ?? 3)} onChange={(value) => onChange({ ...block, sessions: Number(value) })} />
      </GroupedRow>
      <ReadRow label={t('Long session')} value={(block.sessions ?? 3) > 2 ? t('Yes, +25% time') : t('None with two sessions')} />
      {block.phase === 'ladder' ? <ReadRow label={t('Key session')} value={t('None in the ladder')} /> : null}
    </GroupedSection>
  );
}

function ladderTags(week: SeasonWeek, done: SeasonWeekProgress | undefined): string[] {
  return done?.abovePlan ? [...weekTags(week), t('Above plan')] : weekTags(week);
}

function shownLadderProgress(done: SeasonWeekProgress | undefined): boolean {
  return Boolean(done && (done.finished || (done.doneMinutes ?? 0) > 0 || (done.sessionsDone ?? 0) > 0));
}

/** The weeks of a ladder plan on a phone. */
export function LadderWeekListRow({ week, done, onOpen }: { week: SeasonWeek; done?: SeasonWeekProgress; onOpen: () => void }) {
  const tags = ladderTags(week, done);
  const shown = shownLadderProgress(done);
  return (
    <button type="button" className="g-season-week" data-phase={week.phase} onClick={onOpen} data-testid={`season-week-${week.number}`}>
      <span className="flex min-w-0 items-baseline justify-between gap-3">
        <span className="g-body font-semibold">{t('Week {number}', { number: week.number })}</span>
        <span className="g-small g-muted">{weekDates(week.weekStart)}</span>
      </span>
      <span className="g-small flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span>{t('Minutes')}: <Minutes value={week.weekMinutes} /></span>
        <span>{t('Non-stop')}: <Minutes value={week.continuousMinutes} /></span>
        {week.ladderStep != null ? <span>{t('Ladder step')}: <bdi dir="ltr" className="g-num">{week.ladderStep}</bdi></span> : null}
        <span>{t('Sessions')}: <bdi dir="ltr" className="g-num">{week.sessions ?? '—'}</bdi></span>
        {shown ? (
          <>
            <span>{t('Done')}: <Minutes value={done!.doneMinutes} /></span>
            {done!.status ? <span className="g-season-dot self-center" data-status={done!.status} /> : null}
          </>
        ) : null}
      </span>
      <span className="g-small g-muted min-w-0 break-words">{ladderWeekText(week) || t('Not chosen')}</span>
      {tags.length ? <span className="g-small min-w-0 break-words text-g-text">{tags.join(' · ')}</span> : null}
    </button>
  );
}

/** The weeks of a ladder plan on a computer. */
export function LadderWeeksTable({ plan, progress, onOpen }: { plan: SeasonPlan; progress: Map<string, SeasonWeekProgress>; onOpen: (week: SeasonWeek) => void }) {
  const hasProgress = plan.weeks.some((week) => shownLadderProgress(progress.get(week.weekStart)));
  return (
    <div className="g-table-scroll">
      <table className="g-table g-roster-table g-season-table">
        <thead>
          <tr>
            <th>{t('Week')}</th>
            <th>{t('Dates')}</th>
            <th>{t('Block')}</th>
            <th>{t('Minutes')}</th>
            <th>{t('Non-stop')}</th>
            <th>{t('Ladder step')}</th>
            <th>{t('Sessions')}</th>
            {hasProgress ? (
              <>
                <th>{t('Done')}</th>
                <th>{t('Sessions done')}</th>
              </>
            ) : null}
            <th>{t('The week')}</th>
          </tr>
        </thead>
        <tbody>
          {plan.weeks.map((week) => {
            const done = progress.get(week.weekStart);
            const shown = shownLadderProgress(done) ? done : undefined;
            const tags = ladderTags(week, done);
            return (
              <tr key={week.weekStart} data-phase={week.phase} tabIndex={0} onClick={() => onOpen(week)} onKeyDown={(event) => { if (event.key === 'Enter') onOpen(week); }}>
                <td><bdi dir="ltr" className="g-num">{week.number}</bdi></td>
                <td className="whitespace-nowrap">{weekDates(week.weekStart)}</td>
                <td>
                  {phaseLabel(week.phase)}
                  {tags.length ? <div className="g-small g-muted">{tags.join(' · ')}</div> : null}
                </td>
                <td><Minutes value={week.weekMinutes} /></td>
                <td><Minutes value={week.continuousMinutes} /></td>
                <td>{week.ladderStep != null ? <bdi dir="ltr" className="g-num">{week.ladderStep}</bdi> : <span className="g-muted">—</span>}</td>
                <td><bdi dir="ltr" className="g-num">{week.sessions ?? '—'}</bdi></td>
                {hasProgress ? (
                  <>
                    <td className="whitespace-nowrap">
                      {shown?.status ? <span className="g-season-dot me-1.5" data-status={shown.status} /> : null}
                      <Minutes value={shown?.doneMinutes} />
                    </td>
                    <td>{shown ? t('{done} of {total}', { done: shown.sessionsDone ?? 0, total: shown.sessionsPlanned ?? week.sessions ?? 0 }) : <span className="g-muted">—</span>}</td>
                  </>
                ) : null}
                <td>{week.ladderStep != null ? ladderStepText(week.ladderStep) : ladderWeekText(week) || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
