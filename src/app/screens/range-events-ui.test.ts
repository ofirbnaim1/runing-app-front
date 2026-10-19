import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { createScheduleForm } from '../components/planning/schedule-dialog-state.ts';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('Scheduled workouts: select days, the range sheet and the event sheet are wired, with no browser confirm', () => {
  const page = read('src/app/screens/PlanningAssignments.tsx');
  assert.match(page, /<RangeOpsDialog/);
  assert.match(page, /<CalendarEventDialog/);
  assert.match(page, /toggleRangeDay\(current, date\)/);
  assert.match(page, /onToggleRangeDay=\{selectMode \?/);
  assert.match(page, /undoAssignmentRange\(undoBody\)/);
  assert.match(page, /data-testid="range-select-bar"/);
  for (const file of [
    'src/app/screens/PlanningAssignments.tsx',
    'src/app/components/planning/RangeOpsDialog.tsx',
    'src/app/components/calendar-events/CalendarEventDialog.tsx',
  ]) {
    assert.doesNotMatch(read(file), /\bconfirm\(|window\.confirm/, file);
  }
});

test('the range sheet previews with a dry run, deletes in two steps and never double-submits', () => {
  const sheet = read('src/app/components/planning/RangeOpsDialog.tsx');
  assert.match(sheet, /previewShiftAssignmentRange\(buildShiftRequest/);
  assert.match(sheet, /previewDeleteAssignmentRange\(buildDeleteRequest/);
  assert.match(sheet, /if \(operation === 'delete' && !confirming\)/);
  assert.match(sheet, /createAsyncActionGate\(\)/);
  assert.match(sheet, /data-testid="range-delete-confirm"/);
});

test('range and event API paths match the backend', () => {
  const api = read('src/app/api/range-events.ts');
  for (const path of [
    '/api/coach/assignments/shift',
    '/api/coach/assignments/delete-range',
    '/api/coach/assignments/shift/preview',
    '/api/coach/assignments/delete-range/preview',
    '/api/coach/assignments/range-undo',
    '/api/coach/calendar-events',
    '/api/athlete/calendar-events',
  ]) {
    assert.ok(api.includes(`'${path}'`) || api.includes(`\`${path}`), path);
  }
});

test('the coach board and the athlete calendar show events', () => {
  assert.match(read('src/app/components/coach-board/CoachBoard.tsx'), /<CalendarEventChip/);
  assert.match(read('src/app/screens/TrainingCalendar.tsx'), /eventsByDay=\{eventsByDay\}/);
  assert.match(read('src/app/components/training-calendar/TrainingCalendarCell.tsx'), /data-day-events/);
  assert.match(read('src/app/screens/PlanningAthleteView.tsx'), /<AthleteEventsCard/);
  assert.match(read('src/app/screens/PlanningAthleteView.tsx'), /describeNextRace\(upcomingRace\)/);
});

test('the schedule panel warns, without blocking, when an athlete is away that day', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { ScheduleWorkoutPanel } = await server.ssrLoadModule('/src/app/components/planning/ScheduleWorkoutDialog.tsx');
    const render = (unavailableWarning?: string) => renderToStaticMarkup(createElement(ScheduleWorkoutPanel, {
      form: createScheduleForm({ workoutId: 't1', scheduledDate: '2026-10-16', athleteId: 'a1' }),
      onFormChange: () => {},
      source: null,
      athletes: [{ athleteId: 'a1', displayName: 'Dana Levi', email: 'dana@example.com', base10kPaceSeconds: 300 }],
      groups: [],
      recipientSummary: 'Dana Levi',
      estimateRows: [],
      expandedAthleteIds: new Set(),
      onToggleEstimate: () => {},
      today: '2026-10-15',
      unavailableWarning,
    }));
    assert.doesNotMatch(render(), /schedule-unavailable-warning/);
    const warned = render('Dana is marked unavailable on this day. You can still schedule it.');
    assert.match(warned, /data-testid="schedule-unavailable-warning"/);
    assert.match(warned, /role="status"/);
    assert.match(warned, /You can still schedule it\./);
  } finally {
    await server.close();
  }
});

test('event chips carry an icon, the priority and a text label', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { CalendarEventChip } = await server.ssrLoadModule('/src/app/components/calendar-events/CalendarEventChip.tsx');
    const race = renderToStaticMarkup(createElement(CalendarEventChip, {
      event: { eventId: 'e1', clubId: 'c', type: 'race', title: 'Half', date: '2026-10-28', notes: '', racePriority: 'A', status: 'suggested', createdByRole: 'athlete', canEdit: true },
      today: '2026-10-16',
      onClick: () => {},
    }));
    assert.match(race, /data-event-chip="race"/);
    assert.match(race, />A<\/span>/);
    assert.match(race, /Half/);
    assert.match(race, /in 12 days/);
    assert.match(race, /Pending/);
    assert.match(race, /<button type="button"/);
    const away = renderToStaticMarkup(createElement(CalendarEventChip, {
      event: { eventId: 'e2', clubId: 'c', type: 'unavailable', title: '', date: '2026-10-20', endDate: '2026-10-22', notes: '', status: 'confirmed', createdByRole: 'coach', canEdit: false },
      today: '2026-10-16',
    }));
    assert.match(away, /data-event-chip="unavailable"/);
    assert.match(away, />Unavailable<\/span>/);
    assert.doesNotMatch(away, /<button/);
  } finally {
    await server.close();
  }
});
