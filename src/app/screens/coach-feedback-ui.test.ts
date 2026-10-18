import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildWeekWorkoutRows } from '../utils/coachGlass.ts';

const read = (path: string) => readFileSync(path, 'utf8');

test('the coach athlete view shows feedback on runs and never offers to edit it', () => {
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(view, /athleteFeedback: workout\.athleteFeedback \?\? null,/);
  assert.match(view, /<AthleteFeedbackDetails feedback=\{row\.athleteFeedback\} \/>/);
  assert.doesNotMatch(view, /AthleteFeedbackCard|saveMyWorkoutFeedback/);

  const list = read('src/app/components/workouts/WorkoutOverviewList.tsx');
  assert.match(list, /<FeedbackChips feedback=\{row\.athleteFeedback\} \/>/);
  assert.match(list, /title=\{row\.athleteFeedback\.note\}/);

  const week = read('src/app/components/coach/CoachAthleteInsights.tsx');
  assert.match(read('src/app/api/planning-contracts.ts'), /athleteFeedback\?: AthleteFeedbackDto \| null;/);
  assert.equal((week.match(/<FeedbackChips feedback=\{row\.athleteFeedback\}/g) || []).length, 3);
  assert.doesNotMatch(week, /AthleteFeedbackCard|saveMyWorkoutFeedback/);
});

test('week rows pick up the feedback of their linked run', () => {
  const feedback = { rpe: 8, note: null, pain: true, painNote: null, submittedAt: '2026-10-12T07:00:00Z', updatedAt: '2026-10-12T07:00:00Z' };
  const rows = buildWeekWorkoutRows({
    weekStart: '2026-10-11',
    days: [
      {
        date: '2026-10-12',
        planned: [
          { assignedWorkoutId: 'a1', name: 'Tempo', scheduledDate: '2026-10-12', executionStatus: 'completed', activityId: 'r1' },
          { assignedWorkoutId: 'a2', name: 'Easy', scheduledDate: '2026-10-12', executionStatus: 'missed', activityId: null },
        ],
        activities: [{ activityId: 'r1', distanceKm: 10, athleteFeedback: feedback }],
      },
    ],
  });
  assert.deepEqual(rows.map((row) => row.athleteFeedback), [feedback, null]);
});
