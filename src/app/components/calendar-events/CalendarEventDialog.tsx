import { AppSelect } from '../glass';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { toApiError } from '../../api/client';
import {
  createAthleteCalendarEvent,
  createCoachCalendarEvent,
  deleteAthleteCalendarEvent,
  deleteCoachCalendarEvent,
  updateAthleteCalendarEvent,
  updateCoachCalendarEvent,
} from '../../api/range-events';
import type { CalendarEvent, CalendarEventType, RacePriority } from '../../api/range-events-contracts';
import type { Athlete, AthleteGroup } from '../../api/planning-contracts';
import { getPlanningSession } from '../../planning-session';
import { DateInputField } from '../DateRangeFields';
import { DurationField } from '../DurationField';
import { BottomSheet, ChoiceChips, GroupedInputRow, GroupedRow, GroupedSection, SegmentedControl, SheetFooterStatus } from '../glass';
import { PlanningNotice } from '../planning/WorkoutStructureBar';
import { scheduleAthleteName } from '../planning/athlete-name';
import { createAsyncActionGate } from '../../utils/asyncActionGate';
import { toLocalIsoDay } from '../../utils/coachGlass';
import { goalDateHint, goalPaceHint } from '../../utils/editSheets.ts';
import { formatLongDate } from '../../utils/monthCalendar.ts';
import {
  RACE_PRIORITIES,
  buildEventInput,
  createEventForm,
  eventToForm,
  missingEventFields,
  raceGoalTimeRequired,
  sameRaceAs,
  shortRaceDate,
  validateEventForm,
  type EventForm,
} from './calendar-events';

// Add / edit sheet for a race, note or unavailable span, in the grouped-list language. The coach can aim an
// event at one athlete, a group or the whole club; an athlete always adds to their own calendar (a race is a
// suggestion until the coach confirms it). Deleting asks inside the sheet, no browser confirm.

const DISTANCE_PRESETS = ['5', '10', '21.1', '42.2'] as const;
const OTHER_DISTANCE = 'other';

export type CalendarEventDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'coach' | 'athlete';
  /** goal: the athlete's add / edit goal sheet, always a race. */
  variant?: 'event' | 'goal';
  /** The event being edited; null adds a new one. */
  event: CalendarEvent | null;
  /** Day chosen when adding. */
  initialDate: string;
  /** Coach: pre-selected athlete (the athlete's own page or a board cell). */
  initialAthleteId?: string;
  /** Coach adding a race from a forecast: distance and goal time to start from. */
  initialRace?: { distanceKm: number; goalTime: string };
  /** The priority a new race starts from; B without it. The season card adds the season's race: A. */
  initialPriority?: RacePriority;
  athletes?: ReadonlyArray<Athlete>;
  groups?: ReadonlyArray<AthleteGroup>;
  /** The calendar's events: a new race under the name and distance of a coming one asks to update that one. */
  existingEvents?: ReadonlyArray<CalendarEvent>;
  onSaved: (event: CalendarEvent, previous: CalendarEvent | null) => void;
  onDeleted: (eventId: string) => void;
};

const TYPE_LABELS: Record<CalendarEventType, () => string> = {
  race: () => t('Race'),
  unavailable: () => t('Unavailable'),
  note: () => t('Note'),
};

const PRIORITY_HINTS: Record<RacePriority, () => string> = {
  A: () => t('Race of the season'),
  B: () => t('Important race'),
  C: () => t('Training race'),
};

type RowKey = 'date' | 'endDate' | 'distance' | 'goalTime' | 'climb' | 'priority' | 'notes';

const isPreset = (value: string) => (DISTANCE_PRESETS as readonly string[]).includes(value.trim());

export function CalendarEventDialog({
  open,
  onOpenChange,
  mode,
  variant = 'event',
  event,
  initialDate,
  initialAthleteId,
  initialRace,
  initialPriority,
  athletes = [],
  groups = [],
  existingEvents = [],
  onSaved,
  onDeleted,
}: CalendarEventDialogProps) {
  const isCoach = mode === 'coach';
  const goalVariant = variant === 'goal';
  const goalSheet = goalVariant && !event;
  const [form, setForm] = useState<EventForm>(() => createEventForm(initialDate));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // The coming race the new one repeats: the footer asks whether to update it instead of adding a second.
  const [duplicate, setDuplicate] = useState<CalendarEvent | null>(null);
  const [openRow, setOpenRow] = useState<RowKey | null>(null);
  const [otherDistance, setOtherDistance] = useState(false);
  const gateRef = useRef(createAsyncActionGate());

  useEffect(() => {
    if (!open) return;
    const next = event
      ? eventToForm(event)
      : createEventForm(initialDate, {
          ...(initialAthleteId ? { audience: 'athlete' as const, athleteId: initialAthleteId } : {}),
          ...(initialRace ? { distanceKm: String(initialRace.distanceKm), goalTime: initialRace.goalTime } : {}),
          ...(initialPriority ? { racePriority: initialPriority } : {}),
        });
    setForm(next);
    setError('');
    setSaving(false);
    setConfirmDelete(false);
    setDuplicate(null);
    // No day yet (a new goal): its calendar opens first, the day is the first thing chosen.
    setOpenRow(next.date ? null : 'date');
    setOtherDistance(Boolean(next.distanceKm.trim()) && !isPreset(next.distanceKm));
    // Every opening starts from the given event or day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, event?.eventId, initialDate, initialAthleteId, initialRace?.distanceKm, initialRace?.goalTime, initialPriority]);

  const sortedAthletes = useMemo(
    () => [...athletes].filter((athlete) => athlete.status !== 'archived').sort((a, b) => scheduleAthleteName(a).localeCompare(scheduleAthleteName(b))),
    [athletes],
  );
  const sortedGroups = useMemo(() => [...groups].filter((group) => group.status !== 'archived').sort((a, b) => a.name.localeCompare(b.name)), [groups]);
  const typeOptions = (['race', 'unavailable', 'note'] as const).map((value) => ({ value, label: TYPE_LABELS[value]() }));
  const editing = Boolean(event);
  const suggested = isCoach && event?.status === 'suggested';

  /**
   * Saves the form. `target` is the race written over: the edited one, or the coming race a new one repeats
   * once the coach chose to update it. `asNew` skips the repeat question (the coach chose a second race).
   */
  const save = (status?: 'confirmed', options: { target?: CalendarEvent | null; asNew?: boolean } = {}) => gateRef.current.run(async () => {
    const problem = validateEventForm(form, isCoach);
    if (problem) {
      setError(problem);
      return;
    }
    const target = options.target !== undefined ? options.target : event;
    if (!target && !options.asNew) {
      const repeat = sameRaceAs(form, existingEvents, isCoach, toLocalIsoDay());
      if (repeat) {
        setDuplicate(repeat);
        return;
      }
    }
    try {
      setSaving(true);
      setError('');
      const input = buildEventInput(form, isCoach, status);
      let saved: CalendarEvent;
      if (isCoach) {
        const { clubId } = getPlanningSession();
        saved = target
          ? await updateCoachCalendarEvent(clubId, target.eventId, input)
          : await createCoachCalendarEvent(clubId, input);
      } else {
        saved = target ? await updateAthleteCalendarEvent(target.eventId, input) : await createAthleteCalendarEvent(input);
      }
      setDuplicate(null);
      onSaved(saved, target);
      onOpenChange(false);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  });

  const remove = () => gateRef.current.run(async () => {
    if (!event) return;
    try {
      setSaving(true);
      setError('');
      if (isCoach) await deleteCoachCalendarEvent(getPlanningSession().clubId, event.eventId);
      else await deleteAthleteCalendarEvent(event.eventId);
      onDeleted(event.eventId);
      onOpenChange(false);
    } catch (err) {
      setError(toApiError(err).message);
      setConfirmDelete(false);
    } finally {
      setSaving(false);
    }
  });

  const patch = (next: Partial<EventForm>) => {
    setForm((current) => ({ ...current, ...next }));
    setError('');
    setDuplicate(null);
  };
  const toggle = (row: RowKey) => setOpenRow((current) => (current === row ? null : row));
  const isRace = form.type === 'race';
  const title = suggested ? t('Race to approve') : editing ? (goalVariant ? t('Edit goal') : t('Edit event')) : goalSheet ? t('Add goal') : t('Add to calendar');
  const description = goalSheet
    ? t('A new race waits for your coach to confirm it.')
    : goalVariant && !isCoach
      ? t('A change waits for your coach to confirm it.')
    : isCoach
      ? t('A race, a note or days an athlete is away. It shows on the calendars.')
      : t('Your coach sees it on your calendar. A race you add waits for your coach to confirm it.');
  const today = toLocalIsoDay();
  const distanceChoice = otherDistance ? OTHER_DISTANCE : isPreset(form.distanceKm) ? form.distanceKm.trim() : '';
  const missing = missingEventFields(form, isCoach);
  const goalTimeRequired = raceGoalTimeRequired(form, isCoach);

  const footer = duplicate ? (
    <div className="flex w-full min-w-0 flex-col gap-2 rounded-g-md border border-g-hair bg-white/[0.04] p-3" role="group" aria-label={t('A goal with this name already exists')} data-testid="calendar-event-duplicate">
      <p className="m-0 min-w-0 break-words text-sm text-g-text">
        {t('{name} is already a goal for {date}. Update it?', { name: duplicate.title.trim(), date: shortRaceDate(duplicate.date) })}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="g-btn" onClick={() => void save(undefined, { asNew: true })} disabled={saving} data-testid="calendar-event-save-new">{t('Save as another goal')}</button>
        <button type="button" className="g-btn g-btn-accent" onClick={() => void save(undefined, { target: duplicate })} disabled={saving} data-testid="calendar-event-update-existing">
          {saving ? t('Saving...') : t('Update the goal')}
        </button>
      </div>
    </div>
  ) : confirmDelete ? (
    <div className="flex w-full min-w-0 flex-col gap-2 rounded-g-md border border-missed/40 bg-missed/10 p-3" role="group" aria-label={t('Confirm delete')}>
      <p className="m-0 text-sm text-g-text">{goalVariant ? t('Delete this goal? This cannot be undone.') : t('Delete this event? This cannot be undone.')}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="g-btn" onClick={() => setConfirmDelete(false)} disabled={saving}>{t('Keep it')}</button>
        <button type="button" className="g-btn g-btn-accent" onClick={() => void remove()} disabled={saving}>
          <Trash2 aria-hidden="true" />
          {saving ? t('Deleting...') : t('Delete')}
        </button>
      </div>
    </div>
  ) : (
    <>
      {/* A failed save says why right by the button: the sheet body may be scrolled away from its end. */}
      {error ? (
        <SheetFooterStatus tone="warn">{error}</SheetFooterStatus>
      ) : editing ? (
        <button type="button" className="g-btn me-auto" onClick={() => setConfirmDelete(true)} disabled={saving}>
          <Trash2 aria-hidden="true" />
          {t('Delete')}
        </button>
      ) : missing.length ? (
        <SheetFooterStatus tone="warn">{t('Missing: {field}', { field: missing.join(', ') })}</SheetFooterStatus>
      ) : null}
      <button type="button" className="g-btn" onClick={() => onOpenChange(false)} disabled={saving}>{suggested ? t('Not now') : t('Cancel')}</button>
      {suggested ? (
        <button type="button" className="g-btn g-btn-accent" onClick={() => void save('confirmed')} disabled={saving}>
          {saving ? t('Saving...') : t('Confirm race')}
        </button>
      ) : (
        <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={saving}>
          {saving ? t('Saving...') : t('Save')}
        </button>
      )}
    </>
  );

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={title} description={description} footer={footer} size="md" data-testid="calendar-event-dialog">
      <div className="g-glist-stack">
        {suggested ? (
          <PlanningNotice tone="info">{t('The athlete suggested this race. Confirm it to keep it on their calendar.')}</PlanningNotice>
        ) : null}
        {goalVariant ? null : (
          <SegmentedControl
            ariaLabel={t('Type')}
            value={form.type}
            onChange={(type) => { patch({ type }); setOpenRow(null); }}
            options={typeOptions}
            className="g-seg-touch g-seg-fill"
          />
        )}

        <GroupedSection>
          <GroupedInputRow
            label={form.type === 'unavailable' ? t('Reason (optional)') : t('Name')}
            value={form.title}
            maxLength={80}
            onChange={(title) => patch({ title })}
            placeholder={form.type === 'race' ? t('For example: Tel Aviv Half Marathon') : form.type === 'unavailable' ? t('For example: Trip abroad') : t('For example: Sore calf')}
            className="g-glist-input-wide"
            data-testid="calendar-event-name"
          />
          <GroupedRow
            label={isRace ? t('Race day') : t('First day')}
            value={form.date ? formatLongDate(form.date) : ''}
            placeholder={t('Required')}
            note={isRace && form.date ? goalDateHint(form.date, today) || undefined : undefined}
            data-testid="calendar-event-date"
            open={openRow === 'date'}
            onToggle={() => toggle('date')}
          >
            <DateInputField bare label={isRace ? 'Race day' : 'First day'} value={form.date} onChange={(date) => patch({ date, endDate: form.endDate && form.endDate < date ? '' : form.endDate })} clearable={false} />
          </GroupedRow>
          {!isRace ? (
            <GroupedRow
              label={t('Last day')}
              value={form.endDate ? formatLongDate(form.endDate) : ''}
              placeholder={t('Optional')}
              open={openRow === 'endDate'}
              onToggle={() => toggle('endDate')}
            >
              <DateInputField bare label="Last day (optional)" value={form.endDate} min={form.date} onChange={(endDate) => patch({ endDate })} />
              {form.endDate ? (
                <button type="button" className="g-link g-small self-start" onClick={() => patch({ endDate: '' })}>{t('Clear')}</button>
              ) : null}
            </GroupedRow>
          ) : null}
        </GroupedSection>

        {isRace ? (
          <GroupedSection title={t('The race')}>
            <GroupedRow
              label={t('Distance (km)')}
              value={form.distanceKm.trim()}
              placeholder={t('Required')}
              open={openRow === 'distance'}
              onToggle={() => toggle('distance')}
              data-testid="calendar-event-distance"
            >
              <ChoiceChips
                ariaLabel={t('Distance (km)')}
                value={distanceChoice}
                onChange={(choice) => {
                  if (choice === OTHER_DISTANCE) {
                    setOtherDistance(true);
                    if (isPreset(form.distanceKm)) patch({ distanceKm: '' });
                    return;
                  }
                  setOtherDistance(false);
                  patch({ distanceKm: choice });
                  // No auto-fold: a row closes only when the person taps its header or opens another row,
                  // so nothing jumps under the finger right after a pick (the next row used to land there).
                }}
                options={[...DISTANCE_PRESETS.map((value) => ({ value, label: value })), { value: OTHER_DISTANCE, label: t('Other') }]}
              />
              {otherDistance ? (
                <label className="flex min-w-0 flex-col gap-1.5">
                  <span className="g-label">{t('Distance (km)')}</span>
                  <input
                    className="g-glist-input g-glist-input-wide"
                    inputMode="decimal"
                    dir="ltr"
                    value={form.distanceKm}
                    onChange={(e) => patch({ distanceKm: e.target.value.replace(',', '.') })}
                    placeholder="15"
                  />
                </label>
              ) : null}
            </GroupedRow>
            <GroupedRow
              label={t('Goal time')}
              value={form.goalTime.trim() ? <bdi dir="ltr">{form.goalTime.trim()}</bdi> : ''}
              placeholder={goalTimeRequired ? t('Required') : t('Optional')}
              // Open, the field carries the pace itself (keypad line or under the field): in the header it squeezed
              // the label and broke the time in two on a computer.
              hint={openRow === 'goalTime' ? undefined : goalPaceHint(form.distanceKm, form.goalTime, form.title)}
              open={openRow === 'goalTime'}
              onToggle={() => toggle('goalTime')}
            >
              <DurationField
                label={goalTimeRequired ? t('Goal time') : t('Goal time (optional)')}
                value={form.goalTime}
                onChange={(goalTime) => patch({ goalTime })}
                note={goalPaceHint(form.distanceKm, form.goalTime, form.title)}
              />
            </GroupedRow>
            <GroupedRow
              label={t('Course climb')}
              value={form.courseAscentM.trim() ? <bdi dir="ltr">{t('{meters} m', { meters: form.courseAscentM.trim() })}</bdi> : ''}
              placeholder={t('Optional')}
              open={openRow === 'climb'}
              onToggle={() => toggle('climb')}
              data-testid="calendar-event-climb"
            >
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="g-label">{t('Total climb of the course (m)')}</span>
                <input
                  className="g-glist-input g-glist-input-wide"
                  inputMode="numeric"
                  dir="ltr"
                  value={form.courseAscentM}
                  onChange={(e) => patch({ courseAscentM: e.target.value.replace(/[^0-9]/g, '').slice(0, 5) })}
                  placeholder="180"
                  data-testid="calendar-event-climb-input"
                />
              </label>
              <span className="g-small g-muted">{t('The time forecast is slowed by the climb. Leave empty for a flat course.')}</span>
            </GroupedRow>
            <GroupedRow
              label={t('Priority')}
              value={`${form.racePriority} · ${PRIORITY_HINTS[form.racePriority]()}`}
              open={openRow === 'priority'}
              onToggle={() => toggle('priority')}
              data-testid="calendar-event-priority"
            >
              <ChoiceChips
                ariaLabel={t('Priority')}
                variant="cards"
                value={form.racePriority}
                onChange={(racePriority: RacePriority) => patch({ racePriority })}
                options={RACE_PRIORITIES.map((value) => ({ value, label: value, hint: PRIORITY_HINTS[value]() }))}
              />
            </GroupedRow>
          </GroupedSection>
        ) : null}

        <GroupedSection>
          <GroupedRow
            label={t('Notes')}
            value={form.notes.trim() ? <span className="line-clamp-1 max-w-[12rem] text-start font-normal">{form.notes.trim()}</span> : ''}
            placeholder={t('Optional')}
            open={openRow === 'notes'}
            onToggle={() => toggle('notes')}
          >
            <textarea aria-label={t('Notes (optional)')} className="g-glist-textarea" rows={3} maxLength={500} value={form.notes} onChange={(e) => patch({ notes: e.target.value })} />
          </GroupedRow>
        </GroupedSection>

        {isCoach ? (
          <GroupedSection title={t('Who is it for')}>
            <div className="g-glist-panel pt-3.5">
              <ChoiceChips
                ariaLabel={t('Who is it for')}
                variant="cards"
                value={form.audience}
                onChange={(audience) => patch({ audience })}
                options={[
                  { value: '' as EventForm['audience'], label: t('Whole club') },
                  { value: 'athlete' as EventForm['audience'], label: t('One athlete') },
                  { value: 'group' as EventForm['audience'], label: t('A group') },
                ]}
              />
              {form.audience === 'athlete' ? (
                <AppSelect aria-label={t('Athlete')} value={form.athleteId} onChange={(next) => patch({ athleteId: next })}>
                  <option value="">{t('Choose an athlete')}</option>
                  {sortedAthletes.map((athlete) => <option key={athlete.athleteId} value={athlete.athleteId}>{scheduleAthleteName(athlete)}</option>)}
                </AppSelect>
              ) : null}
              {form.audience === 'group' ? (
                <AppSelect aria-label={t('Group')} value={form.groupId} onChange={(next) => patch({ groupId: next })}>
                  <option value="">{t('Choose a group')}</option>
                  {sortedGroups.map((group) => <option key={group.groupId} value={group.groupId}>{group.name}</option>)}
                </AppSelect>
              ) : null}
            </div>
          </GroupedSection>
        ) : null}

      </div>
    </BottomSheet>
  );
}
