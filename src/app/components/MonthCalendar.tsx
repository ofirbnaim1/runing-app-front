import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { dirFor, getLang, t } from '../i18n/i18n.ts';
import {
  formatLongDate,
  formatMonthTitle,
  monthWeeks,
  parseDayKey,
  shiftMonth,
  shortMonthNames,
  todayKey,
  weekdayNames,
} from '../utils/monthCalendar.ts';
import { ChoiceChips } from './glass/GroupedList';

interface MonthCalendarProps {
  value: string;
  onChange: (date: string) => void;
  /** Earliest / latest selectable day ("YYYY-MM-DD"). */
  min?: string;
  max?: string;
  'data-testid'?: string;
}

const YEARS_PER_PAGE = 12;

/** The app's inline date picker: a Sunday-first month grid; the month title opens month and year chips. */
export function MonthCalendar({ value, onChange, min, max, 'data-testid': testId }: MonthCalendarProps) {
  const today = todayKey();
  const start = parseDayKey(value) ?? parseDayKey(today)!;
  const [view, setView] = useState({ year: start.year, monthIndex: start.monthIndex });
  const [picking, setPicking] = useState(false);
  const [yearPageStart, setYearPageStart] = useState(start.year - (YEARS_PER_PAGE - 4));
  const rtl = dirFor(getLang()) === 'rtl';
  const PrevIcon = rtl ? ChevronRight : ChevronLeft;
  const NextIcon = rtl ? ChevronLeft : ChevronRight;

  const outOfRange = (day: string) => Boolean((min && day < min) || (max && day > max));
  const step = (delta: number) => setView((current) => shiftMonth(current.year, current.monthIndex, delta));
  const years = Array.from({ length: YEARS_PER_PAGE }, (_, index) => yearPageStart + index);

  return (
    <div className="g-cal" data-testid={testId}>
      <div className="g-cal-head">
        <button
          type="button"
          className="g-cal-title"
          aria-expanded={picking}
          onClick={() => {
            setYearPageStart(view.year - (YEARS_PER_PAGE - 4));
            setPicking((open) => !open);
          }}
        >
          {formatMonthTitle(view.year, view.monthIndex)}
          <ChevronDown aria-hidden="true" className="g-cal-title-chev" />
        </button>
        <span className="g-cal-nav">
          <button
            type="button"
            className="g-cal-step"
            aria-label={picking ? t('Earlier years') : t('Previous month')}
            onClick={() => (picking ? setYearPageStart((year) => year - YEARS_PER_PAGE) : step(-1))}
          >
            <PrevIcon aria-hidden="true" className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="g-cal-step"
            aria-label={picking ? t('Later years') : t('Next month')}
            onClick={() => (picking ? setYearPageStart((year) => year + YEARS_PER_PAGE) : step(1))}
          >
            <NextIcon aria-hidden="true" className="h-4 w-4" />
          </button>
        </span>
      </div>

      {picking ? (
        <div className="g-cal-pick">
          <ChoiceChips
            ariaLabel={t('Year')}
            value={String(view.year)}
            onChange={(year) => setView((current) => ({ ...current, year: Number(year) }))}
            options={years.map((year) => ({ value: String(year), label: String(year) }))}
            className="g-cal-chips"
          />
          <ChoiceChips
            ariaLabel={t('Month')}
            value={String(view.monthIndex)}
            onChange={(monthIndex) => {
              setView((current) => ({ ...current, monthIndex: Number(monthIndex) }));
              setPicking(false);
            }}
            options={shortMonthNames().map((label, index) => ({ value: String(index), label }))}
            className="g-cal-chips"
          />
        </div>
      ) : (
        <div className="g-cal-grid" role="grid" aria-label={formatMonthTitle(view.year, view.monthIndex)}>
          <div className="g-cal-week" role="row">
            {weekdayNames().map((name) => (
              <span key={name} className="g-cal-dow" role="columnheader">{name}</span>
            ))}
          </div>
          {monthWeeks(view.year, view.monthIndex).map((week, index) => (
            <div key={index} className="g-cal-week" role="row">
              {week.map((day, cell) => (day ? (
                <button
                  key={day}
                  type="button"
                  role="gridcell"
                  className="g-cal-day g-num"
                  data-today={day === today ? 'true' : undefined}
                  aria-selected={day === value}
                  aria-label={formatLongDate(day)}
                  disabled={outOfRange(day)}
                  onClick={() => onChange(day)}
                >
                  {Number(day.slice(8))}
                </button>
              ) : <span key={`blank-${cell}`} className="g-cal-blank" role="gridcell" />))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
