import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('the feedback wrapper PUTs the run feedback for the signed-in athlete only', () => {
  const api = read('src/app/api/runcompare.ts');
  const section = api.slice(api.indexOf('export async function saveMyWorkoutFeedback'), api.indexOf('export async function compareWorkouts'));
  assert.match(section, /apiClient\.put<AthleteFeedbackDto>\(\s*`\/api\/workouts\/\$\{encodeURIComponent\(activityId\)\}\/feedback`,\s*payload,/);
  assert.doesNotMatch(section, /athleteEmail/);

  const contracts = read('src/app/api/contracts.ts');
  assert.equal((contracts.match(/athleteFeedback\?: AthleteFeedbackDto \| null;/g) || []).length, 3);
  assert.match(contracts, /sessionLoad\?: number \| null;/);
});

test('workout details lets the athlete rate their run; coaches read it in the chat card, tagged in the header', () => {
  const details = read('src/app/screens/WorkoutDetails.tsx');
  assert.match(details, /const canGiveFeedback = canEditFeedback\(authContext\?\.role\);/);
  // The athlete rates through the "How did it feel?" link in the date row, which opens the form in a bottom sheet;
  // "Share" sits next to it and the compare button is gone for the athlete.
  // 2026-11-03: the feedback is a card in the run chat; the coach's header RPE tag jumps to it.
  assert.doesNotMatch(details, /AthleteFeedbackReadOnlyCard/);
  assert.match(details, /data-testid="run-feedback-tag"/);
  assert.match(details, /\[data-comment-id="feedback"\]/);
  assert.match(details, /const metaActions = canGiveFeedback \? \([\s\S]*?<AthleteFeedbackChip\s+variant="link"\s+activityId=\{workout\.activityId\}\s+feedback=\{workout\.athleteFeedback\}[\s\S]*?<ShareRunButton variant="link"/);
  assert.match(details, /actions=\{canGiveFeedback \? undefined : \(/);
  assert.match(details, /setWorkout\(\(current\) => \(current \? \{ \.\.\.current, athleteFeedback: saved \} : current\)\);\s*setThreadReload/);
  // The Home prompt lands on the card.
  assert.match(details, /routeState\?\.focusFeedback \|\| location\.hash === `#\$\{FEEDBACK_CARD_ID\}`/);
  assert.match(details, /\[location\.hash, routeState\?\.focusFeedback, workout\?\.activityId\]/);
});

test('athlete Home shows a small prompt for the newest unrated run of the last 48 hours', () => {
  const home = read('src/app/screens/Home.tsx');
  assert.match(home, /const feedbackPromptRun = pickFeedbackPromptRun\(dashboard\.recentWorkouts\);/);
  // A run of today is rated from the Today card ("How was it?"); an older one keeps the small prompt.
  assert.match(home, /feedbackActivityId=\{feedbackInTodayCard \? feedbackPromptRun\?\.activityId : null\}/);
  assert.match(home, /\{feedbackPromptRun && !feedbackInTodayCard \? \(\s*<GlassCard as="section" padding="sm"/);
  assert.match(home, /\{getFeedbackPromptTitle\(feedbackPromptRun\)\}/);
  assert.match(home, /onClick=\{\(\) => openFeedback\(feedbackPromptRun\)\}>\{t\('Rate it'\)\}<\/button>/);
  const openFeedback = home.slice(home.indexOf('const openFeedback'), home.indexOf('const handleOpenTodayResult'));
  assert.match(openFeedback, /navigate\(`\/workout\/\$\{workout\.activityId\}`/);
  assert.match(openFeedback, /focusFeedback: true/);
  assert.match(openFeedback, /\{ to: '\/', label: t\('Home'\) \}/);
});
