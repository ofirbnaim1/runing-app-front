import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RACE_STEPS, TIPS, TIP_TOPICS, tipsOf } from './tips-content.ts';
import { ROAD_WINDOW_DAYS, daysLeftLabel, raceRoad } from './tips-road.ts';

const states = (daysUntil: number) => raceRoad({ name: 'חצי מרתון טבריה', daysUntil })?.steps.map((step) => `${step.days}:${step.state}`).join(' ');

test('the road shows only from two weeks before the race, and never for a past one', () => {
  assert.equal(raceRoad(null), null);
  assert.equal(raceRoad({ name: 'x', daysUntil: ROAD_WINDOW_DAYS + 1 }), null);
  assert.equal(raceRoad({ name: 'x', daysUntil: -1 }), null);
  assert.equal(raceRoad({ name: 'x', daysUntil: 3, isPast: true }), null);
  assert.equal(raceRoad({ name: 'x', daysUntil: ROAD_WINDOW_DAYS })?.daysLeft, ROAD_WINDOW_DAYS);
});

test('one step is "now": the last one already reached', () => {
  assert.equal(states(10), '7:next 3:next 2:next 1:next 0:next');
  assert.equal(states(7), '7:now 3:next 2:next 1:next 0:next');
  assert.equal(states(5), '7:now 3:next 2:next 1:next 0:next');
  assert.equal(states(3), '7:done 3:now 2:next 1:next 0:next');
  assert.equal(states(1), '7:done 3:done 2:done 1:now 0:next');
  assert.equal(states(0), '7:done 3:done 2:done 1:done 0:now');
});

test('a goal without a name still has a title', () => {
  assert.equal(raceRoad({ name: ' ', daysUntil: 3 })?.name, 'המירוץ שלך');
});

test('the days left read as Hebrew', () => {
  assert.deepEqual([0, 1, 2, 3, 14].map(daysLeftLabel), ['היום', 'מחר', 'עוד יומיים', 'עוד 3 ימים', 'עוד 14 ימים']);
});

test('the content: 20 tips, every topic has one, ids are unique, the race steps run from far to near', () => {
  assert.equal(TIPS.length, 20);
  assert.equal(new Set(TIPS.map((tip) => tip.id)).size, TIPS.length);
  for (const topic of TIP_TOPICS) assert.ok(tipsOf(topic.id).length > 0, topic.id);
  assert.deepEqual(RACE_STEPS.map((tip) => tip.daysBefore), [7, 3, 2, 1, 0]);
  for (const tip of TIPS) {
    assert.ok(tip.title && tip.line && tip.body.length > 0, tip.id);
    // House wording rules: never these words in anything an athlete reads.
    assert.doesNotMatch([tip.title, tip.line, ...tip.body].join(' '), /מתאמנ|Garmin|VDOT|RunCompare/, tip.id);
  }
});
