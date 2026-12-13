import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { CalendarOff, Search } from 'lucide-react';
import { toApiError } from '../api/client';
import type { CalendarEvent } from '../api/range-events-contracts';
import { fetchAthleteWorkouts, fetchWorkouts } from '../api/runcompare';
import { GlassEmptyState, GlassErrorState, PageHeader } from '../components/glass';
import { addDays, endOfMonth, getMonthLabel, toDayKey } from '../components/training-calendar/calendar-utils';
import { DeskViewChips, WorkoutsDesk, type DeskView } from '../components/training-calendar/WorkoutsDesk';
import { useIsDesktopShell } from '../components/shell/ShellSlots';
import {
  dayKeyToDate,
  getCalendarFetchWindow,
  readCalendarUrlState,
  writeCalendarUrlState,
  type CalendarUrlState,
} from '../components/training-calendar/calendar-url-state';
import { buildRangeWeeks } from '../components/training-calendar/calendar-week-model';
import { MonthCalendar } from '../components/training-calendar/WorkoutsMonth';
import { WorkoutsAgenda, agendaRowId } from '../components/training-calendar/WorkoutsAgenda';
import {
  addMonths,
  buildAgendaRows,
  ensureAgendaRange,
  listMonths,
  mergeLoadedMonths,
  monthOf,
  type AgendaRange,
  type LoadedMonth,
  type MonthKey,
} from '../components/training-calendar/agenda-model';
import { PeriodBar } from '../components/training-calendar/PeriodBar';
import { Workouts } from './Workouts';
import { useSession } from '../session-provider';
import { withBackNavigation } from '../navigation/backNavigation';
import { t } from '../i18n/i18n.ts';
import { withCurrentSearch } from '../utils/urlState';
import { useCalendarEvents } from '../components/calendar-events/useCalendarEvents';
import { awayEventsOn, groupEventsByDay } from '../components/calendar-events/calendar-events';
import { AwayDaysSheet } from '../components/calendar-events/AwayDaysSheet';
import type { WeekEntry } from '../utils/athleteWeek';
import { onPageScroll, pageScrollTop, scrollPageBy, scrollPageTo } from '../navigation/pageScroll.ts';

function getLocalTodayKey() {
  return toDayKey(new Date());
}

/** A month's own days (plus the spare day each side the fetch window adds). */
function monthFetchWindow(month: MonthKey) {
  const first = dayKeyToDate(`${month}-01`);
  return getCalendarFetchWindow(first, endOfMonth(first));
}

/** Where the days start under the pinned month: below the pin on a phone, near the top on a computer. */
function agendaLine(pin: HTMLElement | null) {
  if (window.matchMedia('(min-width: 1024px)').matches) return 24;
  return pin ? pin.getBoundingClientRect().height : 0;
}

/**
 * A bottom sheet on an iPhone holds the page still: the days neither follow nor take over the selection then,
 * or each month added on top would select the one before it. In Safari vaul pins the body (position fixed); in
 * the installed app (standalone) it does not, while the held window still lands at the top, so the open sheet
 * itself is the sign (the calendar ran back month after month to 2019 there, 2026-11-13).
 */
function pageScrollLocked() {
  return document.body.style.position === 'fixed'
    || document.querySelector('[data-vaul-drawer][data-state="open"]') !== null;
}

/**
 * "אימונים" (/workouts): the month stays pinned and whole (beside the days on a computer) while the days
 * scroll under it, month after month, like a training diary. The day at the top of the list lights up in
 * the calendar; tapping a calendar day scrolls to it. Weekly and monthly totals live on Progress.
 * The search icon swaps the days for the history of completed runs.
 */
export function TrainingCalendar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { athleteEmail, authContext } = useSession();
  const clubId = authContext?.club?.clubId?.trim() || '';
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const todayKey = getLocalTodayKey();
  // The day in the URL (/workouts?date=2026-10-20) is where the diary opens, so Back lands on the same day.
  const urlState = readCalendarUrlState(searchParams, todayKey);
  const isList = urlState.view === 'list';
  // Computer (2026-11-23 redesign): the month is the page and a day is picked, not scrolled to.
  const isDesktop = useIsDesktopShell();
  const [deskView, setDeskView] = useState<DeskView>('month');
  const [selected, setSelected] = useState(urlState.date);
  const selectedMonth = monthOf(selected);
  const [range, setRange] = useState<AgendaRange>(() => ensureAgendaRange(null, selectedMonth));
  // The range grows as the days reach its first or last month, and starts over around a far jump; set while
  // rendering so the pinned month never shows a half-loaded grid for a frame.
  const nextRange = ensureAgendaRange(range, selectedMonth);
  if (nextRange !== range) setRange(nextRange);

  // Loaded months; a month is fetched once.
  const cacheRef = useRef(new Map<MonthKey, LoadedMonth>());
  const inflightRef = useRef(new Set<MonthKey>());
  const [cacheVersion, setCacheVersion] = useState(0);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  // The "I won't be available" sheet: null closed, 'new' adds, an event edits it.
  const [awaySheet, setAwaySheet] = useState<CalendarEvent | 'new' | null>(null);

  const pinRef = useRef<HTMLDivElement>(null);
  // A day to scroll to once its row is on the page; the first one is the day the screen opens on.
  const pendingJumpRef = useRef<{ key: string; smooth: boolean } | null>({ key: urlState.date, smooth: false });
  // Bumped by every jump, so the scroll runs even when no row changed (a day in the loaded months).
  const [jumpTick, setJumpTick] = useState(0);
  // While a jump scrolls, the passing days do not take over the selection.
  const lockUntilRef = useRef(0);
  // The day at the top of the list and where it was, kept still when rows above it change.
  const anchorRef = useRef<{ key: string; top: number } | null>(null);
  // The day a jump landed on, held at the top while its months still load (2026-12-12, an athlete's video:
  // the screen opened on today and, as the months arrived, ran six weeks ahead by itself on the iPhone app).
  // Until every loading line is filled each change puts that day back at the top and the passing days do
  // not take over; a touch, a wheel or a key lets go at once, so the athlete is never pulled back.
  const settleRef = useRef<string | null>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const updateUrl = useCallback((patch: Partial<CalendarUrlState>) => {
    setSearchParams(
      (current) => writeCalendarUrlState(current, { ...readCalendarUrlState(current, todayKey), ...patch }, todayKey),
      { replace: true },
    );
  }, [setSearchParams, todayKey]);


  // The scrolled-to day is not written to the URL: coming back to the calendar (from a workout, the list,
  // the "I won't be available" sheet) always opens on today. A `?date=` link still opens on that day once:
  // the date then leaves the URL, so the way back does not land on it again.
  const openedOnDate = urlState.date !== todayKey;
  useEffect(() => {
    if (openedOnDate) updateUrl({ date: todayKey });
  }, [openedOnDate, todayKey, updateUrl]);

  useEffect(() => {
    cacheRef.current.clear();
    inflightRef.current.clear();
    setCacheVersion((value) => value + 1);
  }, [athleteEmail]);

  useEffect(() => {
    if (!athleteEmail || !isAthlete || isList) return;
    const email = athleteEmail;
    listMonths(range)
      .filter((month) => !cacheRef.current.has(month) && !inflightRef.current.has(month))
      .forEach((month) => {
        inflightRef.current.add(month);
        const fetchWindow = monthFetchWindow(month);
        Promise.all([fetchAthleteWorkouts(fetchWindow), fetchWorkouts({ athleteEmail: email, ...fetchWindow })])
          .then(([planned, runs]) => {
            if (!inflightRef.current.delete(month)) return; // the athlete changed meanwhile
            cacheRef.current.set(month, { planned: planned.items, runs: runs.items });
            setCacheVersion((value) => value + 1);
          })
          .catch((err) => {
            if (!inflightRef.current.delete(month)) return;
            setError(toApiError(err).message);
          });
      });
  }, [athleteEmail, isAthlete, isList, range, reloadToken]);

  const rangeStart = `${range.from}-01`;
  const rangeEnd = toDayKey(endOfMonth(dayKeyToDate(`${range.to}-01`)));
  const loadedMonths = useMemo(
    () => new Set(listMonths(range).filter((month) => cacheRef.current.has(month))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [range, cacheVersion],
  );
  const weeks = useMemo(() => {
    const data = mergeLoadedMonths([...loadedMonths].map((month) => cacheRef.current.get(month) as LoadedMonth));
    return buildRangeWeeks({ rangeStart, rangeEnd, todayKey, planned: data.planned, runs: data.runs });
  }, [loadedMonths, rangeStart, rangeEnd, todayKey]);

  // Race days get a flag on their calendar day; unavailable days get stripes and a row in the day's card.
  const eventSource = athleteEmail && isAthlete ? { role: 'athlete' as const } : null;
  const rangeEvents = useCalendarEvents(eventSource, rangeStart, rangeEnd);
  const eventsByDay = useMemo(
    () => groupEventsByDay(rangeEvents.events, rangeStart, rangeEnd),
    [rangeStart, rangeEnd, rangeEvents.events],
  );
  const busyDays = useMemo(
    () => new Set(Object.keys(eventsByDay).filter((dayKey) => awayEventsOn(eventsByDay[dayKey]).length > 0)),
    [eventsByDay],
  );
  const rows = useMemo(
    () => buildAgendaRows({ weeks, range, loadedMonths, busyDays }),
    [weeks, range, loadedMonths, busyDays],
  );
  // The pinned month: always six weeks from the week of its 1st, so the days under it never jump.
  const monthWeeks = useMemo(() => {
    const firstIndex = weeks.findIndex((week) => week.days.some((day) => day.dayKey === `${selectedMonth}-01`));
    return firstIndex < 0 ? [] : weeks.slice(firstIndex, firstIndex + 6);
  }, [weeks, selectedMonth]);
  // Days with a workout still to run, for the warning in the away sheet.
  const plannedDays = useMemo(
    () => weeks.flatMap((week) => week.days)
      .filter((day) => day.entries.some((entry) => entry.state === 'upcoming' || entry.state === 'today'))
      .map((day) => day.dayKey),
    [weeks],
  );

  const jumpTo = (dayKey: string) => {
    if (isDesktop) { setSelected(dayKey); return; }
    const month = monthOf(dayKey);
    // Within the loaded months the list glides there; further away it starts over at that day.
    pendingJumpRef.current = { key: dayKey, smooth: month >= range.from && month <= range.to };
    setSelected(dayKey);
    setJumpTick((value) => value + 1);
  };

  // Scroll to a pending day once its row exists; otherwise keep the top day still while rows above it change
  // (a month added on top, a month's workouts arriving).
  useLayoutEffect(() => {
    if (isList || isDesktop) return;
    const pending = pendingJumpRef.current;
    if (pending) {
      const row = document.getElementById(agendaRowId(pending.key));
      if (!row) return;
      // A day picked in the month sheet: the sheet lets go of the page and puts its old scroll back first.
      if (pageScrollLocked()) {
        const wait = () => {
          if (pageScrollLocked()) window.requestAnimationFrame(wait);
          else window.requestAnimationFrame(() => setJumpTick((value) => value + 1));
        };
        window.requestAnimationFrame(wait);
        return;
      }
      pendingJumpRef.current = null;
      const line = agendaLine(pinRef.current) + 8;
      const scroll = () => {
        lockUntilRef.current = Date.now() + (pending.smooth ? 900 : 150);
        scrollPageTo(Math.max(0, row.getBoundingClientRect().top + pageScrollTop() - line), pending.smooth ? 'smooth' : 'auto');
      };
      scroll();
      anchorRef.current = { key: pending.key, top: line };
      settleRef.current = pending.smooth ? null : pending.key;
      // On opening the screen the router's scroll reset runs after this effect and takes the page back to the
      // top, so the days would open weeks early; the jump runs again before the frame is painted.
      if (!pending.smooth) {
        window.requestAnimationFrame(() => {
          if (row.isConnected && Math.abs(row.getBoundingClientRect().top - line) > 1) scroll();
        });
      }
      return;
    }
    const settle = settleRef.current;
    const settleRow = settle ? document.getElementById(agendaRowId(settle)) : null;
    if (settle && settleRow && !pageScrollLocked()) {
      const line = agendaLine(pinRef.current) + 8;
      const hold = () => {
        if (!settleRow.isConnected || Math.abs(settleRow.getBoundingClientRect().top - line) <= 1) return;
        lockUntilRef.current = Date.now() + 150;
        scrollPageTo(Math.max(0, settleRow.getBoundingClientRect().top + pageScrollTop() - line), 'auto');
      };
      hold();
      // A shift the engine applies after this effect is put back before the next frame is painted.
      window.requestAnimationFrame(hold);
      anchorRef.current = { key: settle, top: line };
      if (!rows.some((row) => row.kind === 'loading')) settleRef.current = null;
      return;
    }
    const anchor = anchorRef.current;
    const row = anchor ? document.getElementById(agendaRowId(anchor.key)) : null;
    if (!anchor || !row || pageScrollLocked()) return;
    const delta = row.getBoundingClientRect().top - anchor.top;
    if (Math.abs(delta) <= 1) return;
    // Mid-glide a nudge would stop the glide short; aim it at the day again instead.
    if (Date.now() < lockUntilRef.current) scrollPageTo(pageScrollTop() + delta, 'smooth');
    else scrollPageBy(delta);
  }, [rows, isList, isDesktop, jumpTick]);

  // The screen scrolls to its own day; a reload must not restore an old scroll on top of it.
  useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = previous; };
  }, []);

  // The day at the top of the list is the selected day.
  useEffect(() => {
    if (isList || isDesktop) return undefined;
    let frame = 0;
    const sync = () => {
      frame = 0;
      if (pendingJumpRef.current || settleRef.current || Date.now() < lockUntilRef.current || pageScrollLocked()) return;
      const line = agendaLine(pinRef.current) + 10;
      const days = document.querySelectorAll<HTMLElement>('[data-agenda-day]');
      const hit = Array.from(days).find((row) => row.getBoundingClientRect().bottom > line);
      const key = hit?.dataset.agendaDay;
      if (!hit || !key) return;
      anchorRef.current = { key, top: hit.getBoundingClientRect().top };
      if (key !== selectedRef.current) setSelected(key);
    };
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(sync); };
    const stopScroll = onPageScroll(onScroll);
    // The athlete's own scroll lets go of the held day.
    const letGo = () => { settleRef.current = null; };
    const inputs = ['touchstart', 'wheel', 'keydown'] as const;
    inputs.forEach((name) => window.addEventListener(name, letGo, { passive: true, capture: true }));
    return () => {
      inputs.forEach((name) => window.removeEventListener(name, letGo, { capture: true }));
      stopScroll();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [isList, isDesktop]);

  const handleSwipe = (step: -1 | 1) => {
    const month = addMonths(selectedMonth, step);
    jumpTo(month === monthOf(todayKey) ? todayKey : `${month}-01`);
  };
  const handleDeskStep = (step: -1 | 1) => {
    if (deskView === 'week') setSelected(toDayKey(addDays(dayKeyToDate(selected), 7 * step)));
    else handleSwipe(step);
  };
  const handleDeskView = (view: DeskView | 'list') => {
    if (view === 'list') { if (!isList) updateUrl({ view: 'list', date: todayKey }); return; }
    setDeskView(view);
    if (isList) updateUrl({ view: 'week', date: todayKey });
  };
  const handleRetry = () => {
    setError('');
    setReloadToken((value) => value + 1);
  };
  const toggleList = () => {
    if (isList) pendingJumpRef.current = { key: todayKey, smooth: false };
    updateUrl({ view: isList ? 'week' : 'list', date: todayKey });
  };
  const backToCalendar = () => {
    pendingJumpRef.current = { key: todayKey, smooth: false };
    updateUrl({ view: 'week', date: todayKey });
  };

  const backTarget = withCurrentSearch({ to: '/workouts', label: t('Workouts') }, location.search);

  const openPlan = (entry: WeekEntry) => {
    if (!entry.assignedWorkoutId) return;
    navigate(`/workouts/scheduled/${entry.assignedWorkoutId}`, {
      state: withBackNavigation({
        preview: {
          id: entry.id,
          title: entry.title,
          date: entry.dayKey,
          status: entry.actual ? 'completed' : 'scheduled',
          type: entry.actual ? 'activity' : 'planned',
          distanceMeters: entry.plannedKm ? entry.plannedKm * 1000 : null,
          durationSeconds: entry.plannedSeconds,
          avgPace: entry.actual?.pace || '',
          avgHr: null,
          targetSummary: entry.targetSummary,
          activityId: entry.actual?.activityId ?? null,
          assignedWorkoutId: entry.assignedWorkoutId,
          plannedWorkoutKey: null,
          comparisonAvailable: false,
          source: 'calendar',
        },
        clubId,
        athleteEmail,
        source: 'calendar',
      }, backTarget),
    });
  };

  const openRun = (entry: WeekEntry, activityId?: string) => {
    const targetId = activityId || entry.actual?.activityId;
    if (!targetId) return;
    navigate(`/workout/${targetId}`, {
      state: withBackNavigation({
        workoutTitle: entry.title,
        comparisonAvailable: false,
        plannedWorkoutKey: null,
        athleteEmail,
        clubId,
        source: 'calendar',
      }, backTarget),
    });
  };

  if (!athleteEmail || !isAthlete) {
    return (
      <div className="flex min-w-0 flex-col px-4 pt-safe pb-8 lg:p-0">
        <GlassEmptyState
          title={t('Calendar is available for athlete accounts')}
          description={t('Open this tab from an athlete session to view the training calendar.')}
        />
      </div>
    );
  }

  // One row: the title, then quiet icons (far left in Hebrew): today's date, history search, "I won't be available".
  const header = (
    <PageHeader
      title={t('Workouts')}
      actions={isDesktop ? (
        <div className="flex min-w-0 items-center gap-2.5" data-testid="calendar-controls">
          {isList ? null : (
            <button type="button" className="g-wd-search" onClick={toggleList} data-testid="history-search-button">
              <Search aria-hidden="true" />
              <span>{t('Search history')}</span>
            </button>
          )}
          <button
            type="button"
            className="g-btn"
            onClick={isList ? backToCalendar : () => jumpTo(todayKey)}
            data-testid="today-button"
          >
            {isList ? t('Back to the calendar') : t('Back to today')}
          </button>
          <button
            type="button"
            className="g-ghost-btn"
            onClick={() => setAwaySheet('new')}
            aria-label={t("I won't be available")}
            title={t("I won't be available")}
            data-testid="away-days-button"
          >
            <CalendarOff aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="flex min-w-0 items-center" data-testid="calendar-controls">
          {/* The date icon stays in the history list too: there it is the way back to the calendar, on today. */}
          <button
            type="button"
            className="g-ghost-btn"
            onClick={isList ? backToCalendar : () => jumpTo(todayKey)}
            aria-label={isList ? t('Back to the calendar') : t('Back to today')}
            title={isList ? t('Back to the calendar') : t('Back to today')}
            data-testid="today-button"
          >
            <span className="g-today-ico g-num" aria-hidden="true">{Number(todayKey.slice(8, 10))}</span>
          </button>
          <button
            type="button"
            className="g-ghost-btn"
            onClick={toggleList}
            aria-label={t('Search history')}
            aria-pressed={isList}
            title={t('Search history')}
            data-testid="history-search-button"
          >
            <Search aria-hidden="true" />
          </button>
          <button
            type="button"
            className="g-ghost-btn"
            onClick={() => setAwaySheet('new')}
            aria-label={t("I won't be available")}
            title={t("I won't be available")}
            data-testid="away-days-button"
          >
            <CalendarOff aria-hidden="true" />
          </button>
        </div>
      )}
    />
  );

  return (
    <div
      className={`g-page-stack flex min-w-0 flex-col px-4 pb-8 lg:p-0${isList ? ' pt-safe' : ''}`}
      data-screen="training-calendar"
    >
      <AwayDaysSheet
        open={awaySheet !== null}
        onOpenChange={(next) => { if (!next) { setAwaySheet(null); jumpTo(todayKey); } }}
        event={awaySheet && awaySheet !== 'new' ? awaySheet : null}
        initialDate={selected < todayKey ? todayKey : selected}
        plannedDays={plannedDays}
        onSaved={rangeEvents.applySaved}
        onDeleted={rangeEvents.applyDeleted}
      />

      {isList ? (
        <>
          {header}
          {isDesktop ? <div className="flex justify-end"><DeskViewChips view="list" onView={handleDeskView} /></div> : null}
          <Workouts embedded />
        </>
      ) : isDesktop ? (
        <div className="g-page-stack flex min-w-0 flex-col" data-testid="calendar-desk-view">
          {header}
          {error ? <GlassErrorState variant="inline" description={error} onRetry={handleRetry} /> : null}
          <WorkoutsDesk
            weeks={weeks}
            monthWeeks={monthWeeks}
            month={selectedMonth}
            selected={selected}
            todayKey={todayKey}
            view={deskView}
            eventsByDay={eventsByDay}
            onView={handleDeskView}
            onSelectDay={jumpTo}
            onStep={handleDeskStep}
            onOpenPlan={openPlan}
            onOpenRun={openRun}
            onOpenAway={setAwaySheet}
          />
        </div>
      ) : (
        <div className="g-ag-layout" data-testid="calendar-agenda-view">
          {/* Phone: the title and the whole month stay pinned on top. Computer: the month is pinned beside the days. */}
          <div className="g-ag-pin" ref={pinRef}>
            <div className="g-ag-title">{header}</div>
            <aside className="g-ag-side">
              <MonthCalendar
                weeks={monthWeeks}
                monthKey={`${selectedMonth}-01`}
                selectedDate={selected}
                eventsByDay={eventsByDay}
                onSelectDay={jumpTo}
                onSwipe={handleSwipe}
                head={(
                  <div className="g-mhead">
                    <PeriodBar
                      mode="month"
                      label={getMonthLabel(dayKeyToDate(`${selectedMonth}-01`))}
                      selectedDate={selected}
                      todayKey={todayKey}
                      onPick={jumpTo}
                    />
                  </div>
                )}
              />
            </aside>
          </div>
          <div className="g-ag-main">
            {error ? <GlassErrorState variant="inline" description={error} onRetry={handleRetry} /> : null}
            <WorkoutsAgenda
              rows={rows}
              selectedDate={selected}
              eventsByDay={eventsByDay}
              onOpenPlan={openPlan}
              onOpenRun={openRun}
              onOpenAway={setAwaySheet}
            />
          </div>
        </div>
      )}
    </div>
  );
}
