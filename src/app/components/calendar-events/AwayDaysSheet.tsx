import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { getLocale, t, tn } from '../../i18n/i18n.ts';
import { toApiError } from '../../api/client';
import { createAthleteCalendarEvent, deleteAthleteCalendarEvent, updateAthleteCalendarEvent } from '../../api/range-events';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { DateInputField } from '../DateRangeFields';
import { BottomSheet, ChoiceChips, GroupedInputRow, GroupedRow, GroupedSection } from '../glass';
import { PlanningNotice } from '../planning/WorkoutStructureBar';
import { createAsyncActionGate } from '../../utils/asyncActionGate';
import {
  AWAY_END_PRESETS,
  AWAY_REASONS,
  MAX_EVENT_SPAN_DAYS,
  MAX_TITLE_LENGTH,
  awayDayCount,
  awayEndDate,
  awayEndPreset,
  daysBetween,
  daysInSpan,
  type AwayEnd,
} from './calendar-events';

// The athlete's "I won't be available" sheet on the Workouts screen: first day, last day (quick chips or a
// date) and an optional reason, saved as an unavailable calendar event. It applies at once (no coach approval)
// and planned workouts in the span stay; the coach decides what to do with them.

const OTHER = 'other';

const END_LABELS: Record<AwayEnd, () => string> = {
  day: () => t('One day'),
  weekend: () => t('Until the end of the week'),
  week: () => t('A week'),
  other: () => t('Another date…'),
};

export type AwayDaysSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The unavailable event being edited; null adds a new one. */
  event: CalendarEvent | null;
  /** First day when adding: the selected day on the calendar. */
  initialDate: string;
  /** Days with a planned workout that is not done yet, for the warning. */
  plannedDays: readonly string[];
  onSaved: (event: CalendarEvent) => void;
  onDeleted: (eventId: string) => void;
};

function parseKey(dayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** "רביעי, 22.10" */
function formatAwayDay(dayKey: string): string {
  const date = parseKey(dayKey);
  const weekday = new Intl.DateTimeFormat(getLocale(), { weekday: 'long' }).format(date);
  return `${weekday}, ${date.getDate()}.${date.getMonth() + 1}`;
}

/** "ד׳ 22.10" */
function formatShortDay(dayKey: string): string {
  const date = parseKey(dayKey);
  const weekday = new Intl.DateTimeFormat(getLocale(), { weekday: 'narrow' }).format(date);
  return `${weekday} ${date.getDate()}.${date.getMonth() + 1}`;
}

const reasonLabels = () => AWAY_REASONS.map((reason) => t(reason));

export function AwayDaysSheet({ open, onOpenChange, event, initialDate, plannedDays, onSaved, onDeleted }: AwayDaysSheetProps) {
  const [date, setDate] = useState(initialDate);
  const [endDate, setEndDate] = useState(initialDate);
  const [endChoice, setEndChoice] = useState<AwayEnd>('day');
  const [reason, setReason] = useState('');
  const [otherReason, setOtherReason] = useState(false);
  const [openRow, setOpenRow] = useState<'date' | 'endDate' | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const gateRef = useRef(createAsyncActionGate());

  useEffect(() => {
    if (!open) return;
    const start = event?.date ?? initialDate;
    const end = event?.endDate && event.endDate > start ? event.endDate : start;
    const title = (event?.title ?? '').trim();
    setDate(start);
    setEndDate(end);
    setEndChoice(awayEndPreset(start, end));
    setReason(title);
    setOtherReason(Boolean(title) && !reasonLabels().includes(title));
    setOpenRow(null);
    setError('');
    setSaving(false);
    setConfirmDelete(false);
    // Every opening starts from the given event or day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, event?.eventId, initialDate]);

  const dayCount = awayDayCount(date, endDate);
  const planned = daysInSpan(plannedDays, date, endDate);
  const editing = Boolean(event);
  const savedReason = (event?.title ?? '').trim();
  const reasonChoice = otherReason ? OTHER : reasonLabels().includes(reason) ? reason : '';

  const changeStart = (next: string) => {
    setDate(next);
    // A quick choice follows the new first day; a picked date stays unless it is now before it.
    if (endChoice !== 'other') setEndDate(awayEndDate(next, endChoice));
    else if (endDate < next) { setEndDate(next); setEndChoice('day'); }
  };

  const chooseEnd = (choice: AwayEnd) => {
    setEndChoice(choice);
    if (choice !== 'other') setEndDate(awayEndDate(date, choice));
  };

  const save = () => gateRef.current.run(async () => {
    if (!date) return setError(t('Pick a date.'));
    if (endDate < date) return setError(t('The last day cannot be before the first day.'));
    if (daysBetween(date, endDate) > MAX_EVENT_SPAN_DAYS) return setError(t('A span can cover at most {count} days.', { count: MAX_EVENT_SPAN_DAYS }));
    try {
      setSaving(true);
      setError('');
      const input = { type: 'unavailable' as const, title: reason.trim(), date, endDate: endDate > date ? endDate : null, notes: event?.notes ?? '' };
      const saved = event ? await updateAthleteCalendarEvent(event.eventId, input) : await createAthleteCalendarEvent(input);
      onSaved(saved);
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
      await deleteAthleteCalendarEvent(event.eventId);
      onDeleted(event.eventId);
      onOpenChange(false);
    } catch (err) {
      setError(toApiError(err).message);
      setConfirmDelete(false);
    } finally {
      setSaving(false);
    }
  });

  const footer = confirmDelete ? (
    <div className="flex w-full min-w-0 flex-col gap-2 rounded-g-md border border-missed/40 bg-missed/10 p-3" role="group" aria-label={t('Confirm delete')}>
      <p className="m-0 text-sm text-g-text">{t('Delete these days? Your coach will see you as available again.')}</p>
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
      {editing ? (
        <button type="button" className="g-btn me-auto" onClick={() => setConfirmDelete(true)} disabled={saving} data-testid="away-delete">
          <Trash2 aria-hidden="true" />
          {t('Delete')}
        </button>
      ) : null}
      <button type="button" className="g-btn" onClick={() => onOpenChange(false)} disabled={saving}>{t('Cancel')}</button>
      <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={saving} data-testid="away-save">
        {saving ? t('Saving...') : `${t('Save')} · ${tn(dayCount, 'One day', '{count} days')}`}
      </button>
    </>
  );

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? [t('Unavailable'), savedReason].filter(Boolean).join(' · ') : t("I won't be available")}
      description={t('Your coach will see these days on their calendar')}
      footer={footer}
      size="md"
      data-testid="away-days-sheet"
    >
      <div className="g-glist-stack">
        <GroupedSection>
          <GroupedRow label={t('Date from')} value={formatAwayDay(date)} open={openRow === 'date'} onToggle={() => setOpenRow((row) => (row === 'date' ? null : 'date'))}>
            <DateInputField bare label="First day" value={date} onChange={(next) => { changeStart(next); setOpenRow(null); }} clearable={false} />
          </GroupedRow>
          <GroupedRow
            label={t('Date to')}
            value={formatAwayDay(endDate)}
            open={openRow === 'endDate'}
            onToggle={() => setOpenRow((row) => (row === 'endDate' ? null : 'endDate'))}
            data-testid="away-end"
          >
            <ChoiceChips
              ariaLabel={t('Date to')}
              value={endChoice}
              onChange={chooseEnd}
              options={[...AWAY_END_PRESETS, OTHER as AwayEnd].map((value) => ({ value, label: END_LABELS[value]() }))}
            />
            {endChoice === 'other' ? (
              <DateInputField bare label="Last day" min={date} value={endDate} onChange={(next) => setEndDate(next < date ? date : next)} clearable={false} />
            ) : null}
          </GroupedRow>
        </GroupedSection>

        <GroupedSection title={t('Reason (optional)')}>
          <div className="g-glist-panel pt-3.5" data-testid="away-reason">
            <ChoiceChips
              ariaLabel={t('Reason (optional)')}
              value={reasonChoice}
              onChange={(choice: string) => {
                if (choice === OTHER) {
                  setOtherReason(true);
                  if (reasonLabels().includes(reason)) setReason('');
                  return;
                }
                setOtherReason(false);
                setReason(choice === reason ? '' : choice);
              }}
              options={[...reasonLabels().map((label) => ({ value: label, label })), { value: OTHER, label: t('Other…') }]}
            />
          </div>
          {otherReason ? (
            <GroupedInputRow
              label={t('Reason')}
              value={reason}
              maxLength={MAX_TITLE_LENGTH}
              onChange={setReason}
              placeholder={t('For example: Trip abroad')}
              className="g-glist-input-wide"
              data-testid="away-reason-other"
            />
          ) : null}
        </GroupedSection>

        {planned.length > 0 ? (
          <PlanningNotice tone="info">
            {tn(
              planned.length,
              'There is a planned workout on {days}. It stays on the calendar and your coach decides what to do with it.',
              'There are planned workouts on {days}. They stay on the calendar and your coach decides what to do with them.',
              { days: planned.map(formatShortDay).join(', ') },
            )}
          </PlanningNotice>
        ) : null}
        {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}
      </div>
    </BottomSheet>
  );
}
