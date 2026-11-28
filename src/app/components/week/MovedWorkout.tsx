import { t } from '../../i18n/i18n.ts';
import type { WeekEntry } from '../../utils/athleteWeek';
import { formatShortDay } from '../../utils/coachGlass';
import { breakAtJoints, FitOneLine } from '../brand/FitOneLine';
import { getEntryTitle } from '../training-calendar/TrainingCalendarCell';

/** A done workout shown on the day it was run: a muted line with the day it was planned for ("תוכנן ל־ש׳ 28"). */
export function PlannedForLine({ entry, className }: { entry: Pick<WeekEntry, 'plannedDayKey'>; className?: string }) {
  if (!entry.plannedDayKey) return null;
  return (
    <span className={`g-small g-muted ${className ?? ''}`} data-testid="week-entry-planned-for">
      {t('Planned for {date}', { date: formatShortDay(entry.plannedDayKey) })}
    </span>
  );
}

/** The faint dashed trace a done workout leaves on its planned day: its name and "הוזז ל־ו׳ 27"; it opens the workout like the card. */
export function MovedTrace({ entry, onOpen }: { entry: WeekEntry; onOpen: (entry: WeekEntry) => void }) {
  const title = getEntryTitle(entry);
  return (
    <button
      type="button"
      className="g-small g-muted flex w-full min-w-0 items-center gap-2 rounded-g-md border border-dashed border-[var(--g-hair-strong,var(--g-hair))] bg-transparent px-3 py-1.5 text-start"
      onClick={() => onOpen(entry)}
      aria-label={`${title}, ${t('Moved to {date}', { date: formatShortDay(entry.dayKey) })}`}
      data-testid="week-entry-moved"
    >
      <FitOneLine minPx={11} dir="auto" className="flex-1">{breakAtJoints(title)}</FitOneLine>
      <span className="shrink-0 whitespace-nowrap">{t('Moved to {date}', { date: formatShortDay(entry.dayKey) })}</span>
    </button>
  );
}
