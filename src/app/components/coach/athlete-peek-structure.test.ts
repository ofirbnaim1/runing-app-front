import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { heDictionary } from '../../i18n/he/index.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const peek = read('./AthletesMobile.tsx');
const peekSource = peek.slice(peek.indexOf('export function AthletePeek'), peek.indexOf('// Status sheet'));

test('the peek tiles are threshold pace, the 70% HR range, easy pace and last run, in that order', () => {
  const tiles = peekSource.slice(peekSource.indexOf('data-testid="peek-tiles"'), peekSource.indexOf('</div>', peekSource.indexOf('data-testid="peek-tiles"')));
  const labels = [...tiles.matchAll(/tile\(t\('([^']+)'\)/g)].map((match) => match[1]);
  assert.deepEqual(labels, ['Threshold pace', 'HR range 70%', 'Easy pace', 'Last run']);
  assert.equal(heDictionary['Threshold pace'], 'קצב סף');
  assert.equal(heDictionary['HR range 70%'], 'טווח דופק 70%');
  assert.equal(heDictionary['Easy pace'], 'קצב קל');
  assert.match(tiles, /formatPace\(row\.thresholdPaceSeconds\)/);
  assert.match(tiles, /formatPace\(row\.easyPaceSeconds\)/);
});

test('the peek no longer sends the coach to the home screen or repeats the nearest goal / next workout facts', () => {
  assert.doesNotMatch(peekSource, /home screen/);
  assert.equal(heDictionary['Handle on the home screen ›'], undefined);
  assert.doesNotMatch(read('../../screens/PlanningAthletes.tsx'), /Nearest goal'\), <span/);
  assert.doesNotMatch(read('../../screens/PlanningAthletes.tsx'), /peek-facts/);
});

test('the reason is one tappable row that opens its own place, not a chip plus a link', () => {
  assert.match(peekSource, /className="g-peek-reason"/);
  assert.match(peekSource, /getAttentionLink\(/);
  assert.doesNotMatch(peekSource, /ReasonChipLink/);
});

test('the arrows live in the footer around the open button on a phone, and the close button is not in the nav group', () => {
  assert.match(peekSource, /data-testid="peek-footer-nav"/);
  const navGroup = peekSource.slice(peekSource.indexOf('className="g-peek-nav"'), peekSource.indexOf('className="g-peek-nav"') + 400);
  assert.doesNotMatch(navGroup, /Close|XIcon/);
  assert.match(peekSource, /side$/m);
});

test('the 13-week card has a planned / done legend and range labels, and no comparison sentence', () => {
  const card = read('./athlete-view/PlannedVsDoneCard.tsx');
  const peekCard = card.slice(card.indexOf('export function PlannedVsDonePeek'));
  assert.match(peekCard, /data-testid="peek-legend"/);
  assert.match(peekCard, /t\('Planned'\)/);
  assert.match(peekCard, /t\('Done'\)/);
  assert.match(peekCard, /13 weeks ago/);
  assert.doesNotMatch(peekCard, /idleText/);
});

test('the peek shows the season arc toward the goal, and the 13 weeks only when there is no approved season', () => {
  assert.match(peekSource, /<SeasonPeek key=\{row\.athleteId\}/);
  assert.doesNotMatch(peekSource, /<PlannedVsDonePeek/);
  const season = read('./season/SeasonPeek.tsx');
  assert.match(season, /status === 'approved'/);
  assert.match(season, /<SeasonArc plan=\{plan\} progress=\{progress\} current=/);
  assert.match(season, /position\.state === 'after'[^\n]*<PlannedVsDonePeek/);
  // Every coloured bar has a visible legend (the arc is compact, so the peek draws its own).
  assert.match(season, /data-testid="peek-season-legend"/);
  // The goal and the days to it, the same line as the athlete page's season card.
  assert.match(season, /raceLine\(plan\.raceName, plan\.raceDistanceKm, daysUntil\)/);
  assert.match(read('./season/SeasonPlanCard.tsx'), /from '\.\/SeasonGoalLine'/);
  assert.match(season, /className="g-season-key" data-phase=/);
});

test('the four actions are compact round icon buttons', () => {
  assert.equal((peekSource.match(/className="g-peek-act"/g) ?? []).length, 4);
  assert.match(read('../../../styles/glass.css'), /\.g-peek-act-icon \{[^}]*border-radius: 999px/);
});

test('the side drawer keeps the page behind it live', () => {
  const sheet = read('../ui/bottom-sheet.tsx');
  assert.match(sheet, /modal=\{false\}/);
  assert.match(sheet, /data-sheet="side"/);
});

test('a plain click on a desktop roster row opens the peek instead of navigating', () => {
  const screen = read('../../screens/PlanningAthletes.tsx');
  const handler = screen.slice(screen.indexOf('data-athlete-row={row.athleteId}'), screen.indexOf('data-athlete-row={row.athleteId}') + 900);
  assert.match(handler, /setPeekId\(row\.athleteId\)/);
  assert.doesNotMatch(handler, /navigate\(athleteViewPath/);
  assert.doesNotMatch(screen, /key: 'peek'/);
});
