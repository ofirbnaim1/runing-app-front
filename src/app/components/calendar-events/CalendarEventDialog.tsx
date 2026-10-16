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
import { SegmentedControl } from '../glass';
import { PlanningNotice } from '../planning/WorkoutStructureBar';
import { scheduleAthleteName } from '../planning/schedule-dialog-state';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { createAsyncActionGate } from '../../utils/asyncActionGate';
import {
  RACE_PRIORITIES,
  buildEventInput,
  createEventForm,
  eventToForm,
  validateEventForm,
  type EventForm,
} from './calendar-events';

// Add / edit sheet for a race, note or unavailable span. The coach can aim an event at one athlete, a
// group or the whole club; an athlete always adds to their own calendar (a race is a suggestion until
// the coach confirms it). Deleting asks inside the sheet, no browser confirm.

const DISTANCE_PRESETS = ['5', '10', '21.1', '42.2'];

export type CalendarEventDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'coach' | 'athlete';
  /** The event being edited; null adds a new one. */
  event: CalendarEvent | null;
  /** Day chosen when adding. */
  initialDate: string;
  /** Coach: pre-selected athlete (the athlete's own page or a board cell). */
  initialAthleteId?: string;
  athletes?: ReadonlyArray<Athlete>;
  groups?: ReadonlyArray<AthleteGroup>;
  onSaved: (event: CalendarEvent, previous: CalendarEvent | null) => void;
  onDeleted: (eventId: string) => void;
};

const TYPE_LABELS: Record<CalendarEventType, () => string> = {
  race: () => t('Race'),
  unavailable: () => t('Unavailable'),
  note: () => t('Note'),
};

export function CalendarEventDialog({
  open,
  onOpenChange,
  mode,
  event,
  initialDate,
  initialAthleteId,
  athletes = [],
  groups = [],
  onSaved,
  onDeleted,
}: CalendarEventDialogProps) {
  const isCoach = mode === 'coach';
  const [form, setForm] = useState<EventForm>(() => createEventForm(initialDate));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const gateRef = useRef(createAsyncActionGate());

  useEffect(() => {
    if (!open) return;
    setForm(event
      ? eventToForm(event)
      : createEventForm(initialDate, initialAthleteId ? { audience: 'athlete', athleteId: initialAthleteId } : {}));
    setError('');
    setSaving(false);
    setConfirmDelete(false);
    // Every opening starts from the given event or day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, event?.eventId, initialDate, initialAthleteId]);

  const sortedAthletes = useMemo(
    () => [...athletes].filter((athlete) => athlete.status !== 'archived').sort((a, b) => scheduleAthleteName(a).localeCompare(scheduleAthleteName(b))),
    [athletes],
  );
  const sortedGroups = useMemo(() => [...groups].filter((group) => group.status !== 'archived').sort((a, b) => a.name.localeCompare(b.name)), [groups]);
  const typeOptions = (['race', 'unavailable', 'note'] as const).map((value) => ({ value, label: TYPE_LABELS[value]() }));
  const editing = Boolean(event);
  const suggested = isCoach && event?.status === 'suggested';

  const save = (status?: 'confirmed') => gateRef.current.run(async () => {
    const problem = validateEventForm(form, isCoach);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setSaving(true);
      setError('');
      const input = buildEventInput(form, isCoach, status);
      let saved: CalendarEvent;
      if (isCoach) {
        const { clubId } = getPlanningSession();
        saved = event
          ? await updateCoachCalendarEvent(clubId, event.eventId, input)
          : await createCoachCalendarEvent(clubId, input);
      } else {
        saved = event ? await updateAthleteCalendarEvent(event.eventId, input) : await createAthleteCalendarEvent(input);
      }
      onSaved(saved, event);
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

  const patch = (next: Partial<EventForm>) => setForm((current) => ({ ...current, ...next }));
  const isRace = form.type === 'race';
  const title = editing ? t('Edit event') : t('Add to calendar');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto border-g-hair text-g-text sm:max-w-md" data-testid="calendar-event-dialog">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="text-g-muted">
            {isCoach
              ? t('A race, a note or days an athlete is away. It shows on the calendars.')
              : t('Your coach sees it on your calendar. A race you add waits for your coach to confirm it.')}
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 flex-col gap-4">
          <SegmentedControl
            ariaLabel={t('Type')}
            value={form.type}
            onChange={(type) => patch({ type })}
            options={typeOptions}
            className="g-seg-touch self-start"
          />

          <label className="g-field">
            <span className="g-field-label">{form.type === 'unavailable' ? t('Reason (optional)') : t('Name')}</span>
            <input
              className="g-input h-11 text-base md:text-[13.5px]"
              value={form.title}
              maxLength={80}
              onChange={(e) => patch({ title: e.target.value })}
              placeholder={form.type === 'race' ? t('For example: Tel Aviv Half Marathon') : form.type === 'unavailable' ? t('For example: Trip abroad') : t('For example: Sore calf')}
            />
          </label>

          <div className={`grid min-w-0 gap-3 ${isRace ? '' : 'sm:grid-cols-2'}`}>
            <DateInputField label={isRace ? 'Race day' : 'First day'} value={form.date} onChange={(date) => patch({ date, endDate: form.endDate && form.endDate < date ? '' : form.endDate })} clearable={false} />
            {!isRace ? (
              <DateInputField label="Last day (optional)" value={form.endDate} onChange={(endDate) => patch({ endDate })} />
            ) : null}
          </div>

          {isRace ? (
            <>
              <div className="flex min-w-0 flex-col gap-2">
                <span className="g-field-label">{t('Priority')}</span>
                <SegmentedControl
                  ariaLabel={t('Priority')}
                  value={form.racePriority}
                  onChange={(racePriority: RacePriority) => patch({ racePriority })}
                  options={RACE_PRIORITIES.map((value) => ({ value, label: value }))}
                  className="g-seg-touch self-start"
                />
                <p className="g-small g-muted m-0">{t('A is the main race of the season, B an important one, C a training race.')}</p>
              </div>
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <label className="g-field">
                  <span className="g-field-label">{t('Distance (km)')}</span>
                  <input
                    className="g-input h-11 text-base md:text-[13.5px]"
                    inputMode="decimal"
                    value={form.distanceKm}
                    list="calendar-event-distances"
                    onChange={(e) => patch({ distanceKm: e.target.value.replace(',', '.') })}
                    placeholder="21.1"
                  />
                  <datalist id="calendar-event-distances">
                    {DISTANCE_PRESETS.map((value) => <option key={value} value={value} />)}
                  </datalist>
                </label>
                <label className="g-field">
                  <span className="g-field-label">{t('Goal time (optional)')}</span>
                  <input
                    className="g-input h-11 text-base md:text-[13.5px]"
                    inputMode="numeric"
                    value={form.goalTime}
                    onChange={(e) => patch({ goalTime: e.target.value })}
                    placeholder="1:45:00"
                    dir="ltr"
                  />
                </label>
              </div>
            </>
          ) : null}

          <label className="g-field">
            <span className="g-field-label">{t('Notes (optional)')}</span>
            <textarea className="g-input min-h-20 text-base md:text-[13.5px]" rows={3} maxLength={500} value={form.notes} onChange={(e) => patch({ notes: e.target.value })} />
          </label>

          {isCoach ? (
            <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
              <legend className="g-field-label mb-2">{t('Who is it for')}</legend>
              {([
                { value: '', label: t('Whole club') },
                { value: 'athlete', label: t('One athlete') },
                { value: 'group', label: t('A group') },
              ] as const).map((option) => (
                <label
                  key={option.value || 'club'}
                  className={`flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-g-md border px-3.5 py-2 ${form.audience === option.value ? 'border-g-accent/50 bg-actual/10' : 'border-g-hair bg-white/[0.03] hover:bg-white/5'}`}
                >
                  <input
                    type="radio"
                    name="calendar-event-audience"
                    checked={form.audience === option.value}
                    onChange={() => patch({ audience: option.value })}
                    className="h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
                  />
                  <span className="min-w-0 flex-1 text-sm text-g-text">{option.label}</span>
                </label>
              ))}
              {form.audience === 'athlete' ? (
                <select aria-label={t('Athlete')} className="g-input mt-1 h-11 text-base md:text-[13.5px]" value={form.athleteId} onChange={(e) => patch({ athleteId: e.target.value })}>
                  <option value="">{t('Choose an athlete')}</option>
                  {sortedAthletes.map((athlete) => <option key={athlete.athleteId} value={athlete.athleteId}>{scheduleAthleteName(athlete)}</option>)}
                </select>
              ) : null}
              {form.audience === 'group' ? (
                <select aria-label={t('Group')} className="g-input mt-1 h-11 text-base md:text-[13.5px]" value={form.groupId} onChange={(e) => patch({ groupId: e.target.value })}>
                  <option value="">{t('Choose a group')}</option>
                  {sortedGroups.map((group) => <option key={group.groupId} value={group.groupId}>{group.name}</option>)}
                </select>
              ) : null}
            </fieldset>
          ) : null}

          {suggested ? (
            <PlanningNotice tone="info">{t('The athlete suggested this race. Confirm it to keep it on their calendar.')}</PlanningNotice>
          ) : null}
          {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}
        </div>

        {confirmDelete ? (
          <div className="flex min-w-0 flex-col gap-2 rounded-g-md border border-missed/40 bg-missed/10 p-3" role="group" aria-label={t('Confirm delete')}>
            <p className="m-0 text-sm text-g-text">{t('Delete this event? This cannot be undone.')}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="g-btn" onClick={() => setConfirmDelete(false)} disabled={saving}>{t('Keep it')}</button>
              <button type="button" className="g-btn g-btn-accent" onClick={() => void remove()} disabled={saving}>
                <Trash2 aria-hidden="true" />
                {saving ? t('Deleting...') : t('Delete')}
              </button>
            </div>
          </div>
        ) : (
          <DialogFooter className="gap-2">
            {editing ? (
              <button type="button" className="g-btn me-auto" onClick={() => setConfirmDelete(true)} disabled={saving}>
                <Trash2 aria-hidden="true" />
                {t('Delete')}
              </button>
            ) : null}
            <button type="button" className="g-btn" onClick={() => onOpenChange(false)} disabled={saving}>{t('Cancel')}</button>
            {suggested ? (
              <button type="button" className="g-btn g-btn-accent" onClick={() => void save('confirmed')} disabled={saving}>
                {saving ? t('Saving...') : t('Confirm race')}
              </button>
            ) : (
              <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={saving}>
                {saving ? t('Saving...') : t('Save')}
              </button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
