import { useMemo, useState } from 'react';
import { CalendarPlus, ChevronDown, Copy, MoreHorizontal, MoveRight, Plus, Sparkles, Star, Trash2 } from 'lucide-react';
import type {
  TrainingPlanItem,
  WorkoutTemplate,
  WorkoutTemplateFolder,
} from '../../api/planning-contracts';
import { t, tn } from '../../i18n/i18n.ts';
import { GlassCard } from '../glass';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { WorkoutCodeChip } from './WorkoutCodeChip';
import { PlanningNotice } from './WorkoutStructureBar';
import { PlanWorkoutPicker } from './PlanWorkoutPicker';
import { describeBoardDay } from './assignment-board';
import {
  PLAN_DAYS,
  PLAN_LEVELS,
  PLAN_MAX_WEEKS,
  PLAN_PHASES,
  addPlanItem,
  applySuggestedPhases,
  copyPlanItem,
  copyPlanWeek,
  formatPlanHours,
  formatPlanKm,
  itemsOnDay,
  levelLabel,
  movePlanItem,
  phaseLabel,
  planTotals,
  removePlanItem,
  resolvePlanItem,
  setPlanWeeks,
  setWeekDetail,
  updatePlanItem,
  weekDetail,
  weekTotals,
  type PlanDraft,
} from './training-plan-state';

// The plan builder: weeks × 7 days. Desktop shows every week as a row of seven day cells; a phone shows
// one week at a time as an accordion with the days stacked. Moving or copying a session is two taps
// (choose the session's action, then "Place here" on the target day), so it works without dragging.

const INPUT_CLASS = 'g-input h-11 text-base md:text-[13.5px]';

/** "Sun" / "א׳" for a 0-6 day index. */
export function planDayLabel(dayOfWeek: number): string {
  // 2026-10-18 is a Sunday.
  return describeBoardDay(`2026-10-${String(18 + dayOfWeek).padStart(2, '0')}`)?.weekday ?? '';
}

type PickerTarget = { week: number; dayOfWeek: number };
type MovingState = { itemId: string; mode: 'move' | 'copy' };

export type TrainingPlanBuilderProps = {
  draft: PlanDraft;
  onChange: (next: PlanDraft) => void;
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  saving: boolean;
  error: string;
  dirty: boolean;
  onSave: () => void;
  onBack: () => void;
  /** Opens the apply sheet; only offered for a saved plan without unsaved edits. */
  onApply: () => void;
};

export function TrainingPlanBuilder({
  draft,
  onChange,
  templates,
  folders,
  saving,
  error,
  dirty,
  onSave,
  onBack,
  onApply,
}: TrainingPlanBuilderProps) {
  const templatesById = useMemo(() => new Map(templates.map((template) => [template.templateId, template])), [templates]);
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const [moving, setMoving] = useState<MovingState | null>(null);
  const [openWeeks, setOpenWeeks] = useState<ReadonlySet<number>>(() => new Set([1]));
  const [editItemId, setEditItemId] = useState<string | null>(null);
  const [copyWeekFrom, setCopyWeekFrom] = useState<number | null>(null);
  const [copyWeekTo, setCopyWeekTo] = useState(2);
  const totals = useMemo(() => planTotals(draft, templatesById), [draft, templatesById]);
  const editItem = draft.items.find((item) => item.itemId === editItemId) ?? null;
  const movingItem = moving ? draft.items.find((item) => item.itemId === moving.itemId) ?? null : null;
  const weeks = Array.from({ length: draft.weeks }, (_, index) => index + 1);

  const toggleWeek = (week: number) => {
    setOpenWeeks((current) => {
      const next = new Set(current);
      if (next.has(week)) next.delete(week);
      else next.add(week);
      return next;
    });
  };

  const placeHere = (week: number, dayOfWeek: number) => {
    if (!moving) return;
    onChange(moving.mode === 'move'
      ? movePlanItem(draft, moving.itemId, week, dayOfWeek)
      : copyPlanItem(draft, moving.itemId, week, dayOfWeek));
    setMoving(null);
  };

  const pickWorkout = (template: WorkoutTemplate) => {
    if (!picker) return;
    onChange(addPlanItem(draft, picker.week, picker.dayOfWeek, { kind: 'template', templateId: template.templateId }));
    setPicker(null);
  };

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="training-plan-builder">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <button type="button" className="g-btn" onClick={onBack}>{t('Back to plans')}</button>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {draft.planId ? (
            <button
              type="button"
              className="g-btn"
              onClick={onApply}
              disabled={dirty || draft.items.length === 0}
              title={dirty ? t('Save your changes first.') : undefined}
            >
              <CalendarPlus aria-hidden="true" />
              {t('Apply to athletes')}
            </button>
          ) : null}
          <button type="button" className="g-btn g-btn-accent" onClick={onSave} disabled={saving} data-testid="plan-save">
            {saving ? t('Saving...') : draft.planId ? t('Save plan') : t('Create plan')}
          </button>
        </div>
      </div>

      {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}
      {moving && movingItem ? (
        <div
          className="flex min-w-0 items-center justify-between gap-3 rounded-g-md border border-g-accent/40 bg-actual/10 px-4 py-2.5"
          role="status"
          data-testid="plan-moving-banner"
        >
          <span className="min-w-0 break-words text-sm text-g-text">
            {moving.mode === 'move'
              ? t('Choose a day to move “{name}” to.', { name: resolvePlanItem(movingItem, templatesById).name })
              : t('Choose a day to copy “{name}” to.', { name: resolvePlanItem(movingItem, templatesById).name })}
          </span>
          <button type="button" className="g-btn shrink-0" onClick={() => setMoving(null)}>{t('Cancel')}</button>
        </div>
      ) : null}

      <GlassCard variant="glass" padding="md" className="flex min-w-0 flex-col gap-4">
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="g-field sm:col-span-2">
            <span className="g-field-label">{t('Plan name')}</span>
            <input
              value={draft.name}
              onChange={(event) => onChange({ ...draft, name: event.target.value })}
              maxLength={120}
              className={INPUT_CLASS}
              placeholder={t('e.g. 10K · 8 weeks · intermediate')}
              data-testid="plan-name"
            />
          </label>
          <label className="g-field">
            <span className="g-field-label">{t('Goal')}</span>
            <input
              value={draft.goal}
              onChange={(event) => onChange({ ...draft, goal: event.target.value })}
              maxLength={60}
              className={INPUT_CLASS}
              placeholder={t('10K, half marathon…')}
            />
          </label>
          <label className="g-field">
            <span className="g-field-label">{t('Race distance (km)')}</span>
            <input
              value={draft.raceDistanceKm}
              onChange={(event) => onChange({ ...draft, raceDistanceKm: event.target.value })}
              inputMode="decimal"
              className={INPUT_CLASS}
              dir="ltr"
            />
          </label>
          <label className="g-field">
            <span className="g-field-label">{t('Level')}</span>
            <select
              value={draft.level}
              onChange={(event) => onChange({ ...draft, level: event.target.value as PlanDraft['level'] })}
              className={INPUT_CLASS}
            >
              <option value="">{levelLabel('')}</option>
              {PLAN_LEVELS.map((level) => <option key={level} value={level}>{levelLabel(level)}</option>)}
            </select>
          </label>
          <label className="g-field">
            <span className="g-field-label">{t('Weeks')}</span>
            <input
              type="number"
              min={1}
              max={PLAN_MAX_WEEKS}
              value={draft.weeks}
              onChange={(event) => onChange(setPlanWeeks(draft, Number(event.target.value)))}
              className={INPUT_CLASS}
              dir="ltr"
              data-testid="plan-weeks"
            />
          </label>
          <label className="g-field sm:col-span-2">
            <span className="g-field-label">{t('Description')}</span>
            <input
              value={draft.description}
              onChange={(event) => onChange({ ...draft, description: event.target.value })}
              maxLength={1000}
              className={INPUT_CLASS}
              placeholder={t('What this plan is for')}
            />
          </label>
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-g-hair pt-3">
          <div className="flex min-w-0 flex-wrap gap-x-5 gap-y-1 text-sm text-g-text-2" data-testid="plan-totals">
            <span className="g-num"><bdi>{tn(totals.sessions, '{count} session', '{count} sessions')}</bdi></span>
            <span className="g-num"><bdi>{formatPlanKm(totals)}</bdi> <span className="g-unit">{t('km')}</span></span>
            <span className="g-num"><bdi>{formatPlanHours(totals)}</bdi> <span className="g-unit">{t('h')}</span></span>
            {totals.keySessions > 0 ? <span className="g-num"><bdi>{tn(totals.keySessions, '{count} key session', '{count} key sessions')}</bdi></span> : null}
          </div>
          <button type="button" className="g-btn" onClick={() => onChange(applySuggestedPhases(draft))}>
            <Sparkles aria-hidden="true" />
            {t('Suggest phases')}
          </button>
        </div>
        {totals.missing > 0 ? (
          <PlanningNotice tone="error">
            {tn(totals.missing, '{count} session uses a workout that is no longer in the Library. Replace or remove it before applying.', '{count} sessions use workouts that are no longer in the Library. Replace or remove them before applying.')}
          </PlanningNotice>
        ) : null}
      </GlassCard>

      <ol className="m-0 flex min-w-0 list-none flex-col gap-3 p-0" aria-label={t('Weeks')}>
        {weeks.map((week) => {
          const detail = weekDetail(draft, week);
          const week$ = weekTotals(draft, week, templatesById);
          const open = openWeeks.has(week);
          return (
            <li key={week} className="g-card g-glass flex min-w-0 flex-col gap-3 p-3.5 lg:p-4" data-testid={`plan-week-${week}`}>
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-start lg:pointer-events-none lg:flex-none"
                  aria-expanded={open}
                  aria-controls={`plan-week-body-${week}`}
                  onClick={() => toggleWeek(week)}
                >
                  <ChevronDown className={`h-4 w-4 shrink-0 transition-transform lg:hidden ${open ? '' : '-rotate-90 rtl:rotate-90'}`} aria-hidden="true" />
                  <span className="g-h3 m-0 whitespace-nowrap">{t('Week {number}', { number: week })}</span>
                  <span className="g-small g-muted g-num min-w-0 truncate">
                    <bdi>{tn(week$.sessions, '{count} session', '{count} sessions')}</bdi>
                    {week$.meters > 0 ? <> · <bdi>{formatPlanKm(week$)} {t('km')}</bdi></> : null}
                    {week$.seconds > 0 ? <> · <bdi>{formatPlanHours(week$)}</bdi></> : null}
                  </span>
                </button>
                <select
                  aria-label={t('Phase of week {number}', { number: week })}
                  value={detail.phase}
                  onChange={(event) => onChange(setWeekDetail(draft, week, { phase: event.target.value as typeof detail.phase }))}
                  className="g-input h-11 w-auto min-w-0 max-w-[10rem] text-base md:text-[13.5px]"
                >
                  <option value="">{phaseLabel('')}</option>
                  {PLAN_PHASES.map((phase) => <option key={phase} value={phase}>{phaseLabel(phase)}</option>)}
                </select>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" className="g-icon-btn shrink-0" aria-label={t('Actions for week {number}', { number: week })}>
                      <MoreHorizontal aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="z-[60] w-52">
                    <DropdownMenuItem
                      disabled={draft.weeks < 2 || week$.sessions === 0}
                      onSelect={() => {
                        setCopyWeekFrom(week);
                        setCopyWeekTo(week === draft.weeks ? 1 : week + 1);
                      }}
                    >
                      {t('Copy this week to…')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={week$.sessions === 0}
                      onSelect={() => onChange({ ...draft, items: draft.items.filter((item) => item.week !== week) })}
                      variant="destructive"
                    >
                      {t('Clear this week')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              <div id={`plan-week-body-${week}`} className={`${open ? 'flex' : 'hidden'} min-w-0 flex-col gap-3 lg:flex`}>
                <input
                  value={detail.notes}
                  onChange={(event) => onChange(setWeekDetail(draft, week, { notes: event.target.value }))}
                  maxLength={500}
                  aria-label={t('Notes for week {number}', { number: week })}
                  placeholder={t('Week note (optional)')}
                  className="g-input h-10 text-base md:text-[13px]"
                />
                <div className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-7">
                  {PLAN_DAYS.map((dayOfWeek) => {
                    const items = itemsOnDay(draft, week, dayOfWeek);
                    const target = moving !== null;
                    return (
                      <div
                        key={dayOfWeek}
                        className={`g-tile flex min-w-0 flex-col gap-1.5 p-2.5 ${target ? 'ring-1 ring-g-accent/40' : ''}`}
                        data-testid={`plan-cell-${week}-${dayOfWeek}`}
                      >
                        <div className="flex min-w-0 items-center justify-between gap-2">
                          <span className="g-label">{planDayLabel(dayOfWeek)}</span>
                          {target ? (
                            <button type="button" className="g-btn g-btn-sm g-btn-accent" onClick={() => placeHere(week, dayOfWeek)}>
                              {t('Place here')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="g-icon-btn h-11 w-11 shrink-0 lg:h-8 lg:w-8"
                              aria-label={t('Add a workout on {day}, week {number}', { day: planDayLabel(dayOfWeek), number: week })}
                              onClick={() => setPicker({ week, dayOfWeek })}
                            >
                              <Plus aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        {items.length === 0 ? (
                          <span className="g-small g-muted lg:hidden">{t('Rest')}</span>
                        ) : (
                          items.map((item) => (
                            <PlanItemChip
                              key={item.itemId}
                              item={item}
                              templatesById={templatesById}
                              isMoving={moving?.itemId === item.itemId}
                              onEdit={() => setEditItemId(item.itemId)}
                              onMove={() => setMoving({ itemId: item.itemId, mode: 'move' })}
                              onCopy={() => setMoving({ itemId: item.itemId, mode: 'copy' })}
                              onRemove={() => onChange(removePlanItem(draft, item.itemId))}
                            />
                          ))
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <PlanWorkoutPicker
        open={picker !== null}
        onOpenChange={(open) => (!open ? setPicker(null) : null)}
        templates={templates}
        folders={folders}
        destination={picker ? t('Week {number} · {day}', { number: picker.week, day: planDayLabel(picker.dayOfWeek) }) : ''}
        onPick={pickWorkout}
      />

      <Dialog open={editItem !== null} onOpenChange={(open) => (!open ? setEditItemId(null) : null)}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Session details')}</DialogTitle>
            <DialogDescription className="text-g-muted break-words">
              {editItem ? resolvePlanItem(editItem, templatesById).name : ''}
            </DialogDescription>
          </DialogHeader>
          {editItem ? (
            <div className="flex min-w-0 flex-col gap-3">
              <label className="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={editItem.isKeySession}
                  onChange={(event) => onChange(updatePlanItem(draft, editItem.itemId, { isKeySession: event.target.checked }))}
                  className="h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
                />
                <span className="text-sm text-g-text">{t('Key session')}</span>
              </label>
              <label className="g-field">
                <span className="g-field-label">{t('Note for the athlete')}</span>
                <textarea
                  value={editItem.notes}
                  onChange={(event) => onChange(updatePlanItem(draft, editItem.itemId, { notes: event.target.value }))}
                  maxLength={1000}
                  rows={4}
                  className="g-input min-h-24 text-base md:text-[13.5px]"
                />
              </label>
            </div>
          ) : null}
          <DialogFooter>
            <button type="button" className="g-btn g-btn-accent" onClick={() => setEditItemId(null)}>{t('Done')}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={copyWeekFrom !== null} onOpenChange={(open) => (!open ? setCopyWeekFrom(null) : null)}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Copy week {number}', { number: copyWeekFrom ?? 0 })}</DialogTitle>
            <DialogDescription className="text-g-muted">
              {t('Replaces the sessions of the week you choose.')}
            </DialogDescription>
          </DialogHeader>
          <label className="g-field">
            <span className="g-field-label">{t('Copy to week')}</span>
            <select value={copyWeekTo} onChange={(event) => setCopyWeekTo(Number(event.target.value))} className={INPUT_CLASS}>
              {weeks.filter((week) => week !== copyWeekFrom).map((week) => (
                <option key={week} value={week}>{t('Week {number}', { number: week })}</option>
              ))}
            </select>
          </label>
          <DialogFooter className="gap-2">
            <button type="button" className="g-btn" onClick={() => setCopyWeekFrom(null)}>{t('Cancel')}</button>
            <button
              type="button"
              className="g-btn g-btn-accent"
              onClick={() => {
                if (copyWeekFrom !== null) onChange(copyPlanWeek(draft, copyWeekFrom, copyWeekTo));
                setCopyWeekFrom(null);
              }}
            >
              {t('Copy week')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type PlanItemChipProps = {
  item: TrainingPlanItem;
  templatesById: ReadonlyMap<string, WorkoutTemplate>;
  isMoving: boolean;
  onEdit: () => void;
  onMove: () => void;
  onCopy: () => void;
  onRemove: () => void;
};

function PlanItemChip({ item, templatesById, isMoving, onEdit, onMove, onCopy, onRemove }: PlanItemChipProps) {
  const resolved = resolvePlanItem(item, templatesById);
  return (
    <div
      className={`flex min-w-0 items-start gap-1 rounded-g-sm border px-2 py-1.5 ${
        resolved.missing ? 'border-missed/45 bg-missed/10' : 'border-g-hair bg-white/[0.04]'
      } ${isMoving ? 'opacity-60' : ''}`}
      data-testid="plan-item"
    >
      <button type="button" className="flex min-h-9 min-w-0 flex-1 flex-col items-start gap-0.5 text-start" onClick={onEdit}>
        <span className="flex min-w-0 max-w-full items-center gap-1">
          {item.isKeySession ? <Star className="h-3.5 w-3.5 shrink-0 text-partial" aria-label={t('Key session')} /> : null}
          <span className="min-w-0 break-words text-[13px] font-medium leading-tight text-g-text">{resolved.name}</span>
        </span>
        <WorkoutCodeChip code={resolved.code} />
        {item.notes ? <span className="g-small g-muted line-clamp-2 break-words">{item.notes}</span> : null}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="g-icon-btn h-9 w-9 shrink-0" aria-label={t('Actions for {name}', { name: resolved.name })}>
            <MoreHorizontal aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="z-[60] w-44">
          <DropdownMenuItem onSelect={onEdit}>{t('Note and key session')}</DropdownMenuItem>
          <DropdownMenuItem onSelect={onMove}><MoveRight aria-hidden="true" />{t('Move to…')}</DropdownMenuItem>
          <DropdownMenuItem onSelect={onCopy}><Copy aria-hidden="true" />{t('Copy to…')}</DropdownMenuItem>
          <DropdownMenuItem onSelect={onRemove} variant="destructive"><Trash2 aria-hidden="true" />{t('Remove')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
