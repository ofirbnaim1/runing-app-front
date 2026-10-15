import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('the Move to… picker opens on the workout’s week and cannot pick its current day', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { DayPicker } = await server.ssrLoadModule('/src/app/components/planning/DayPicker.tsx');
    const markup = renderToStaticMarkup(createElement(DayPicker, {
      label: 'Move to',
      value: '',
      onChange: () => {},
      today: '2026-10-15',
      initialWeekStart: '2026-10-21',
      isDisabled: (date: string) => date === '2026-10-21',
      hint: 'Now on Wed, Oct 21',
    }));
    assert.match(markup, /Oct 18 – 24/);
    assert.match(markup, /aria-label="Wed, Oct 21" tabindex="-1" disabled=""/);
    // The one tab stop moves to the first day that can be picked.
    assert.match(markup, /aria-label="Sun, Oct 18" tabindex="0"/);
    assert.equal((markup.match(/aria-checked="true"/g) || []).length, 0);
    assert.match(markup, /Pick a day/);
    assert.match(markup, /Now on Wed, Oct 21/);
    // 44px+ controls: icon arrows and 56px day buttons.
    assert.match(markup, /class="g-icon-btn" aria-label="Previous week"/);
    assert.match(markup, /class="g-icon-btn" aria-label="Next week"/);
    assert.equal((markup.match(/min-h-14/g) || []).length, 7);
  } finally {
    await server.close();
  }
});

test('every scheduled workout can be moved with the day picker, from the board and from the list', () => {
  const scheduled = read('src/app/screens/PlanningAssignments.tsx');

  // Board cards: a 44px "Move to…" button above the card link.
  assert.match(scheduled, /const move = resolveBoardCardMove\(group, uniformBatchIds\);/);
  assert.match(scheduled, /className="g-icon-btn relative z-10 self-end"\s+title=\{t\('Move to…'\)\}\s+aria-label=\{t\('Move \{name\} \(\{recipient\}\) to another day'/);
  assert.match(scheduled, /onClick=\{\(\) => openBoardCardMove\(move\)\}/);
  // List rows: the menu says "Move to…".
  for (const label of ['Move to…', 'Move this athlete to…', 'Move all athletes to…']) {
    assert.match(scheduled, new RegExp(`<DropdownMenuItem onClick=\\{[^\\n]*\\}>\\s*\\{t\\('${label}'\\)\\}\\s*</DropdownMenuItem>`), label);
  }
  assert.equal(/>\s*Reschedule(?: for (?:this|all) athletes?)?\s*</.test(scheduled), false);
  // The dialog: a week of days, today's week for nothing chosen, the current day blocked, the existing endpoints.
  assert.equal(scheduled.includes('DateInputField'), false);
  assert.match(scheduled, /initialWeekStart=\{moveFromDate\}\s+isDisabled=\{\(date\) => date === moveFromDate\}/);
  assert.match(scheduled, /rescheduleDate \? t\('Move to \{day\}', \{ day: formatDayLabel\(rescheduleDate\) \}\) : t\('Pick a day'\)/);
  assert.match(scheduled, /await rescheduleAssignment\(rescheduleTarget\.assignedWorkoutId, \{ clubId, coachEmail, scheduledDate: rescheduleDate \}\)/);
  assert.match(scheduled, /await rescheduleAssignmentBatch\(rescheduleBatchTarget\.assignmentBatchId, \{/);
});
