import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { anchorLandingOffset, ANCHOR_LANDING_GAP, ANCHOR_SPY_TOLERANCE, pickCurrentSection } from '../components/workouts/activity-anchors.ts';

// The athlete's completed-run screen, approved sketch 3 (2026-10-19).
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the coach can mark any run linked to a plan as reviewed, also one without step groups (Chen, 2026-11-28)', () => {
  const details = read('./WorkoutDetails.tsx');
  assert.match(details, /const linkedToPlan = \(Boolean\(workout\.assignedWorkoutId\) \|\| comparisonMode === 'planned_vs_actual' \|\| comparisonMode === 'legacy_fallback'\) && Boolean\(workout\.activityId\);/);
  assert.match(details, /const canMarkReviewed = !isAthlete && linkedToPlan && Boolean\(athleteEmail\);/);
  assert.doesNotMatch(details, /canMarkReviewed = !isAthlete && reviewMode/);
});

test('an anchor lands just under the stuck bar, safe-area inset included', () => {
  // 48px title bar + a 47px notch inset, a 56px bar: the section top sits 12px below the bar.
  assert.equal(anchorLandingOffset(95, 56), 95 + 56 + ANCHOR_LANDING_GAP);
  assert.equal(anchorLandingOffset(Number.NaN || 0, 0), ANCHOR_LANDING_GAP);
  const bar = read('../components/workouts/ActivityAnchorBar.tsx');
  assert.match(bar, /window\.getComputedStyle\(bar\)\.top/);
  assert.doesNotMatch(bar, /scrollIntoView/);
});

test('the spy marks the section that landed under the bar, not the one ending the page', () => {
  const landing = anchorLandingOffset(95, 56); // 163px: more than the old fixed 150px line
  // summary, chart, segments, zones (just landed), chat below it
  assert.equal(pickCurrentSection([-1200, -700, -300, landing, landing + 400], landing, false), 3);
  assert.equal(pickCurrentSection([-1200, -700, -300, landing + ANCHOR_SPY_TOLERANCE + 1, 600], landing, false), 2);
  assert.equal(pickCurrentSection([0, 400, null, 900], landing, false), 0);
  assert.equal(pickCurrentSection([-900, -400, 200, 500], landing, true), 3);
  assert.equal(pickCurrentSection([], landing, false), -1);
  // A chosen anchor holds its mark until the user's own scroll, so a section near the end isn't overtaken by the chat.
  const bar = read('../components/workouts/ActivityAnchorBar.tsx');
  assert.match(bar, /if \(chosenRef\.current\) return;/);
  assert.doesNotMatch(bar, /SPY_OFFSET/);
});

test('the summary card keeps the sentence and shows distance, duration, average HR and pace', () => {
  const card = read('../components/workouts/review/ReviewSummaryCard.tsx');
  assert.match(card, /data-testid="review-sentence"/);
  assert.match(card, /key: 'hr', label: t\('Avg HR'\)/);
  assert.match(card, /key: 'pace', label: t\('Avg pace'\)/);
  // The reps count is in the sentence only: no "segments in range" fact and no progression pillar.
  assert.doesNotMatch(card, /Segments in range|Reps in range|Pace progression/);
  // Facts size to their text and wrap rather than overlap.
  assert.match(card, /className="m-0 flex flex-wrap items-start justify-between gap-x-3 gap-y-3" data-testid="review-facts"/);
});

test('the review page has no insights card for anyone; the athlete keeps the coach note card and the chat (owner 2026-12-22)', () => {
  const layout = read('../components/workouts/review/WorkoutReviewLayout.tsx');
  assert.doesNotMatch(layout, /InsightsCard|buildInsights/);
  assert.doesNotMatch(read('../components/workouts/review/ReviewCards.tsx'), /review-insights/);
  assert.match(layout, /\{isAthlete \? <CoachNoteCard activityId=\{workout\.activityId\} athleteEmail=\{athleteEmail\} \/> : null\}/);
  assert.match(layout, /<WorkoutThreadSection kind="activity"/);
});

test('the review page has no cadence/climb tiles for anyone, but keeps the charts card', () => {
  const layout = read('../components/workouts/review/WorkoutReviewLayout.tsx');
  // Owner 2026-11-30: cadence and climb already show in the charts and the segments table.
  assert.doesNotMatch(layout, /ReviewDataTiles/);
  assert.doesNotMatch(read('../components/workouts/review/ReviewCards.tsx'), /review-data-tiles/);
  // The completed run's route and data card is for both (2026-10-19, sketch A).
  assert.match(layout, /<WorkoutStreamsSection [^>]*hideSplits \/>/);
  assert.doesNotMatch(layout, /hideAnalysis/);
  const details = read('./WorkoutDetails.tsx');
  assert.match(details, /const chartAnchor: ActivityAnchor\[\] = \(streamSections\.analysis \|\| streamState\.status === 'loading'\)/);
  assert.doesNotMatch(details, /reviewMode && isAthlete\) &&/);
  // "Matched from the watch workout" is for the coach only.
  assert.match(details, /\{matchSourceLabel && !canGiveFeedback \?/);
});

test('the zones card is always open and shows each zone share', () => {
  const section = read('../components/workouts/WorkoutStreamsSection.tsx');
  assert.doesNotMatch(section, /zonesOpen|hr-zones-toggle|zones-body/);
  assert.match(section, /<HrZoneBar minutes=\{zoneMinutes\} ranges=\{.*formatZoneRange\(stream, zone\)\)\} showPercent \/>/);
});

test('the sticky anchor bar and segments header have no blur or layer transform, which shake on iOS (2026-11-02)', () => {
  const css = read('../../styles/glass.css').replace(/\r\n/g, '\n');
  const rule = (selector: string) => {
    const start = css.indexOf(`${selector} {\n`);
    assert.ok(start >= 0, selector);
    return css.slice(start, css.indexOf('}', start)).replace(/\/\*[\s\S]*?\*\//g, '');
  };
  for (const body of [rule('.g-anchor-bar'), rule('  .g-ladder-head')]) {
    assert.match(body, /position: sticky/);
    assert.doesNotMatch(body, /backdrop-filter|transform|rgba\(/);
  }
});
