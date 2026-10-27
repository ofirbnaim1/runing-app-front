import { useRef, useState, type TouchEvent } from 'react';
import { ChevronDown, ChevronLeft } from 'lucide-react';
import { getLocale, t } from '../../i18n/i18n.ts';
import { BottomSheet, SegmentedControl } from '../glass';
import { dayKeyToDate } from './calendar-url-state';
import { startOfWeek, toDayKey } from './calendar-utils';
import { formatWeekLabel, landingDay, weeksOfMonth } from './period-picker';

type GridMode = 'week' | 'month';

const VIEW_OPTIONS: ReadonlyArray<{ value: GridMode; label: string }> = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
];

/**
 * A sideways swipe as a step in time: -1 = previous period, 1 = next. Time runs right to left in
 * Hebrew, so pulling the content to the right brings the next period in from the left.
 */
export function useSwipeStep(onSwipe?: (step: -1 | 1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (event: TouchEvent) => { start.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; },
    onTouchEnd: (event: TouchEvent) => {
      const from = start.current;
      start.current = null;
      if (!from || !onSwipe) return;
      const dx = event.changedTouches[0].clientX - from.x;
      const dy = event.changedTouches[0].clientY - from.y;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const rtl = document.documentElement.dir === 'rtl';
      onSwipe((dx > 0) === rtl ? 1 : -1);
    },
  };
}

type PeriodBarProps = {
  mode: GridMode;
  /** "אוקטובר 2026" or the week, "25–31 באוק׳". */
  label: string;
  selectedDate: string;
  todayKey: string;
  onPick: (dateKey: string) => void;
  /** The week | month switch; left out, the row is the period name alone. */
  onModeChange?: (mode: GridMode) => void;
};

/**
 * The period row (M2): no arrows. The period name is a button that opens a month picker (and, for the
 * week, that month's weeks); a mini week | month switch sits opposite. A sideways swipe steps too.
 */
export function PeriodBar({ mode, label, selectedDate, todayKey, onPick, onModeChange }: PeriodBarProps) {
  const [open, setOpen] = useState(false);
  // A fresh picker on every open, starting at the selected day's year (and month, for a week).
  const [opened, setOpened] = useState(0);
  return (
    <div className="g-period" data-testid="period-bar">
      <button
        type="button"
        className="g-period-btn"
        onClick={() => { setOpened((count) => count + 1); setOpen(true); }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label} · ${t(mode === 'week' ? 'Choose a week' : 'Choose a month')}`}
        data-testid="period-picker-button"
      >
        <b aria-live="polite">{label}</b>
        <ChevronDown aria-hidden="true" />
      </button>
      {onModeChange ? (
        <SegmentedControl
          ariaLabel={t('Calendar view')}
          options={VIEW_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))}
          value={mode}
          onChange={onModeChange}
        />
      ) : null}
      <PeriodPickerSheet
        key={opened}
        open={open}
        onOpenChange={setOpen}
        mode={mode}
        selectedDate={selectedDate}
        todayKey={todayKey}
        onPick={(dateKey) => { setOpen(false); onPick(dateKey); }}
      />
    </div>
  );
}

type PeriodPickerSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: GridMode;
  selectedDate: string;
  todayKey: string;
  onPick: (dateKey: string) => void;
};

function PeriodPickerSheet({ open, onOpenChange, mode, selectedDate, todayKey, onPick }: PeriodPickerSheetProps) {
  const selected = dayKeyToDate(selectedDate);
  const [year, setYear] = useState(selected.getFullYear());
  // The week mode opens on the selected day's month, showing its weeks.
  const [weekMonth, setWeekMonth] = useState<number | null>(mode === 'week' ? selected.getMonth() : null);
  const today = dayKeyToDate(todayKey);
  const monthName = new Intl.DateTimeFormat(getLocale(), { month: 'long' });
  const selectedWeekStart = toDayKey(startOfWeek(selected));

  const pickMonth = (month: number) => {
    if (mode === 'week') {
      setWeekMonth(month);
      return;
    }
    const start = toDayKey(new Date(year, month, 1));
    const end = toDayKey(new Date(year, month + 1, 0));
    onPick(landingDay(start, end, todayKey));
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t(mode === 'week' ? 'Choose a week' : 'Choose a month')}
      size="sm"
      data-testid="period-picker"
    >
      <div className="g-pick">
        <div className="g-pick-year">
          <button type="button" className="g-ghost-btn" onClick={() => { setYear(year - 1); setWeekMonth(null); }} aria-label={t('Previous year')}>
            <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
          </button>
          <b className="g-num" aria-live="polite">{year}</b>
          <button type="button" className="g-ghost-btn" onClick={() => { setYear(year + 1); setWeekMonth(null); }} aria-label={t('Next year')}>
            <ChevronLeft aria-hidden="true" className="ltr:rotate-180" />
          </button>
        </div>
        <div className="g-pick-months" role="group" aria-label={String(year)}>
          {Array.from({ length: 12 }, (_, month) => {
            const isSelected = mode === 'week'
              ? weekMonth === month
              : year === selected.getFullYear() && month === selected.getMonth();
            const isNow = year === today.getFullYear() && month === today.getMonth();
            return (
              <button
                key={month}
                type="button"
                className="g-pick-chip"
                aria-pressed={isSelected}
                aria-current={isNow ? 'date' : undefined}
                onClick={() => pickMonth(month)}
              >
                {monthName.format(new Date(year, month, 1))}
              </button>
            );
          })}
        </div>
        {mode === 'week' && weekMonth !== null ? (
          <div className="g-pick-weeks" role="group" aria-label={monthName.format(new Date(year, weekMonth, 1))}>
            {weeksOfMonth(year, weekMonth).map((week) => (
              <button
                key={week.start}
                type="button"
                className="g-pick-week"
                aria-pressed={week.start === selectedWeekStart}
                aria-current={todayKey >= week.start && todayKey <= week.end ? 'date' : undefined}
                onClick={() => onPick(landingDay(week.start, week.end, todayKey))}
              >
                {formatWeekLabel(week.start, week.end, todayKey)}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </BottomSheet>
  );
}
