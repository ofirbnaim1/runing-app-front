import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { changeCountLabel, countChangedFields, daysUntil, goalDateHint, goalPaceHint, heartRateMarks, raceDistanceFromName } from './editSheets.ts';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('the footer counts only the fields of the open sheet', () => {
  const baseline = { maxHr: '188', restingHr: '50', lthr: '', basePace: '05:30' };
  const current = { maxHr: '190', restingHr: '50 ', lthr: '170', basePace: '05:10' };
  assert.equal(countChangedFields(baseline, current, ['maxHr', 'restingHr', 'lthr']), 2, 'a trailing space is not a change');
  assert.equal(countChangedFields(null, current, ['maxHr']), 0);
  assert.equal(changeCountLabel(0), 'No changes');
  assert.equal(changeCountLabel(1), 'One change');
  assert.equal(changeCountLabel(3), '3 changes');
});

test('the goal date hint counts days up to three weeks, then weeks', () => {
  assert.equal(daysUntil('2027-01-08', '2026-10-20'), 80);
  assert.equal(daysUntil('', '2026-10-20'), null);
  assert.equal(goalDateHint('2026-10-20', '2026-10-20'), 'Today');
  assert.equal(goalDateHint('2026-10-21', '2026-10-20'), 'Tomorrow');
  assert.equal(goalDateHint('2026-11-01', '2026-10-20'), '12 days ahead');
  assert.equal(goalDateHint('2027-01-08', '2026-10-20'), '11 weeks ahead');
  assert.equal(goalDateHint('2026-10-01', '2026-10-20'), '', 'nothing for a past day');
});

test('the goal time shows the pace it asks for', () => {
  assert.match(goalPaceHint('42.2', '3:15:00'), /4:37/);
  assert.match(goalPaceHint('10', '45:00'), /4:30/);
  assert.equal(goalPaceHint('', '45:00'), '');
  assert.equal(goalPaceHint('10', 'abc'), '');
  assert.match(goalPaceHint('10', '45:00'), /^Average pace 4:30/);
});

test('without a distance, the goal time still shows its pace by the distance the race name implies', () => {
  // Yuval's "חצי מרתון טבריה" came to the coach with 1:57:00 and no distance.
  const hint = goalPaceHint('', '01:57:00', 'חצי מרתון טבריה');
  assert.match(hint, /5:33/);
  assert.match(hint, /21\.1/);
  assert.equal(goalPaceHint('', '45:00', 'Some race'), '');
  assert.match(goalPaceHint('10', '45:00', 'חצי מרתון'), /4:30/, 'an entered distance wins over the name');
  assert.equal(raceDistanceFromName('מרתון תל אביב'), 42.2);
  assert.equal(raceDistanceFromName('Berlin Half-Marathon'), 21.1);
  assert.equal(raceDistanceFromName('10K Night Run'), 10);
  assert.equal(raceDistanceFromName('מירוץ 15 ק"מ'), 15);
  assert.equal(raceDistanceFromName('ריצת הלילה'), null);
});

test('the heart-rate line places resting, threshold and max in order', () => {
  const { marks, ordered } = heartRateMarks({ restingHr: '50', lthr: '170', maxHr: '188' });
  assert.deepEqual(marks.map((mark) => mark.key), ['restingHr', 'lthr', 'maxHr']);
  assert.ok(marks[0].percent < marks[1].percent && marks[1].percent < marks[2].percent);
  assert.equal(ordered, true);
  assert.equal(heartRateMarks({ restingHr: '50', lthr: '190', maxHr: '188' }).ordered, false);
  assert.equal(heartRateMarks({ restingHr: '', lthr: 'x', maxHr: '188' }).marks.length, 1);
});

test('the edit sheets use the grouped list, heart rate has its own sheet, and the athlete never sees VDOT', () => {
  const editor = read('src/app/components/me/ProfileEditor.tsx');
  assert.match(editor, /<RunningRows/);
  assert.match(editor, /<HeartRows/);
  assert.match(editor, /<SheetFooterStatus>\{changeCountLabel\(changeCount\)\}/);
  const me = read('src/app/screens/Me.tsx');
  assert.match(me, /<MeZonesCard [^>]*onEdit=\{openHeart\}/);
  assert.match(me, /variant="goal"/);
  const dialog = read('src/app/components/calendar-events/CalendarEventDialog.tsx');
  assert.match(dialog, /<BottomSheet/);
  assert.doesNotMatch(dialog, /<datalist|from '..\/ui\/dialog'/, 'no native datalist, no old dialog');
  assert.match(dialog, /<ChoiceChips[\s\S]*variant="cards"/);
  for (const file of ['src/app/components/me/ProfileEditorRows.tsx', 'src/app/components/me/ProfileEditor.tsx', 'src/app/components/calendar-events/CalendarEventDialog.tsx', 'src/app/components/glass/GroupedList.tsx']) {
    assert.doesNotMatch(read(file), /vdot/i, file);
  }
});
