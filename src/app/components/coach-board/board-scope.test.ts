import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { boardScopeOptions, boardScopeValue, parseBoardScope } from './board-scope.ts';
import { heDictionary as he } from '../../i18n/he/index.ts';

// The board's top-bar picker (2026-12-19, "שהכפתור הזה גם יהיה בורר של כל הספורטאים"): all, a group, or one athlete.

const groups = [{ groupId: 'g1', name: 'מתחילים' }];
const athletes = [
  { athleteId: 'a2', name: 'תמרה' },
  { athleteId: 'a1', name: 'אביב' },
];

test('the picker lists all, the groups, then every athlete by name under its own heading', () => {
  const options = boardScopeOptions(groups, athletes);
  assert.deepEqual(options.map((option) => [option.label, option.group ?? '']), [
    ['All groups', ''],
    ['מתחילים', 'Groups'],
    ['אביב', 'Athletes'],
    ['תמרה', 'Athletes'],
  ]);
  assert.equal(he['Group or athlete'], 'קבוצה או ספורטאי');
  assert.equal(he.Athletes, 'ספורטאים');
});

test('a club without groups still gets the picker, opening on all athletes', () => {
  const options = boardScopeOptions([], athletes);
  assert.equal(options[0].label, 'All athletes');
  assert.equal(options.length, 3);
});

test('picking an athlete clears the group, picking a group clears the athlete', () => {
  assert.deepEqual(parseBoardScope(boardScopeValue({ groupId: '', athleteId: 'a1' })), { groupId: '', athleteId: 'a1' });
  assert.deepEqual(parseBoardScope(boardScopeValue({ groupId: 'g1', athleteId: '' })), { groupId: 'g1', athleteId: '' });
  assert.deepEqual(parseBoardScope('a:a1'), { groupId: '', athleteId: 'a1' });
  assert.deepEqual(parseBoardScope(''), { groupId: '', athleteId: '' });
});

test('the board passes every active athlete to the picker and drops the duplicate chip for a listed one', () => {
  const board = readFileSync(resolve(process.cwd(), 'src/app/components/coach-board/CoachBoard.tsx'), 'utf8');
  const page = readFileSync(resolve(process.cwd(), 'src/app/screens/PlanningAssignments.tsx'), 'utf8');
  assert.match(board, /boardScopeOptions\(groups, athleteChoices\)/);
  assert.match(board, /athleteFilterLabel && !\(onScopeChange && athleteListed\)/);
  assert.match(page, /athleteChoices=\{boardAthleteChoices\}/);
  assert.doesNotMatch(board, /onGroupChange/);
});
