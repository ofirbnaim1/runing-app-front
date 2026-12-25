import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { resolveBackNavigation } from '../../navigation/backNavigation.ts';
import { boardAthletePagePath, seasonPlanMark } from './board-season-mark.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

// 2026-12-25, the coach: "beside the name on the board, a mark that shows who has no season plan; a click on the
// athlete's name opens the athlete page".
test('the season mark shows for no plan and a draft, never for an approved plan or an unknown state', () => {
  assert.equal(seasonPlanMark('none'), 'none');
  assert.equal(seasonPlanMark('draft'), 'draft');
  assert.equal(seasonPlanMark('approved'), null);
  // Still loading (no entry) or a word this client does not know: no mark rather than a wrong one.
  assert.equal(seasonPlanMark(undefined), null);
  assert.equal(seasonPlanMark('archived'), null);
});

test('both boards put the season mark beside the name and link the name to the athlete page', () => {
  const desk = read('./CoachBoard.tsx');
  assert.match(desk, /data-testid="athlete-name-line">\s*<Link\s+to=\{boardAthletePagePath\(row\.athleteId\)\}[\s\S]*?<NoSeasonPlanTag state=\{seasonPlans\.get\(row\.athleteId\)\}/);
  assert.match(desk, /seasonPlans=\{seasonPlans\}/);
  const phone = read('./MobileWeekBoard.tsx');
  assert.match(phone, /<Link\s+to=\{boardAthletePagePath\(row\.athleteId\)\}[\s\S]*?data-testid="mboard-name-link"/);
  assert.match(phone, /data-testid="mboard-tags">[\s\S]*?<NoSeasonPlanTag state=\{seasonPlans\?\.get\(row\.athleteId\)\} compact \/>/);
  // The rest of the phone cell still opens the athlete's week.
  assert.match(phone, /onClick=\{\(\) => setSheet\(\{ kind: 'athlete', athleteId: row\.athleteId \}\)\}[\s\S]*?data-testid="mboard-name"/);
});

test('Back from the athlete page returns to the board week it was opened from', () => {
  assert.equal(boardAthletePagePath('a b'), '/planning/athlete-view?athleteId=a%20b');
  const view = read('../../screens/PlanningAthleteView.tsx');
  assert.match(view, /allowedOrigins=\{\[[^\]]*\{ to: '\/planning\/assignments', label: t\('Calendar'\) \}/);
  const back = resolveBackNavigation(
    { backNavigation: { to: '/planning/assignments?week=2026-12-21', label: 'Calendar' } },
    { to: '/planning/athletes', label: 'Athletes' },
    [{ to: '/planning/assignments', label: 'Calendar' }],
  );
  assert.equal(back.to, '/planning/assignments?week=2026-12-21');
});
