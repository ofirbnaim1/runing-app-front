import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHART_HEIGHT,
  CHART_WIDTH,
  buildFitnessChart,
  buildFitnessSummary,
  buildYScale,
  describeDay,
  describeFitnessChart,
  formLabelFromValue,
  formLabelInfo,
  formatChartDay,
  hasFitnessData,
  nearestDayIndex,
  niceStep,
  readFitnessDays,
} from './fitness-chart.ts';

const day = (date: string, fitness: number, fatigue: number, load = 0) => ({ date, load, fitness, fatigue, form: Math.round((fitness - fatigue) * 10) / 10 });

test('form labels follow the backend thresholds', () => {
  assert.equal(formLabelFromValue(5.1), 'fresh');
  assert.equal(formLabelFromValue(5), 'neutral');
  assert.equal(formLabelFromValue(-10), 'neutral');
  assert.equal(formLabelFromValue(-10.1), 'tired');
  assert.equal(formLabelFromValue(-30), 'tired');
  assert.equal(formLabelFromValue(-30.1), 'overreaching');
  assert.equal(formLabelInfo('tired').word, 'Tired');
  assert.equal(formLabelInfo('TIRED').key, 'tired');
  // Unknown label from the server: fall back to the value.
  assert.equal(formLabelInfo('mystery', 12).key, 'fresh');
  assert.equal(formLabelInfo(undefined).key, 'neutral');
  // Every label has a word as well as a colour, so status is never colour alone.
  for (const key of ['fresh', 'neutral', 'tired', 'overreaching']) {
    const info = formLabelInfo(key);
    assert.ok(info.word.length > 0 && info.color.length > 0 && info.meaning.length > 0);
  }
});

test('nice steps and a y scale that always includes zero', () => {
  assert.equal(niceStep(40), 10);
  assert.equal(niceStep(9), 2.5);
  assert.equal(niceStep(0), 1);
  const scale = buildYScale([day('2026-10-13', 42, 60), day('2026-10-14', 41, 58)]);
  assert.ok(scale.min <= -19);
  assert.ok(scale.max >= 60);
  assert.ok(scale.ticks.includes(0));
  assert.equal(scale.ticks[0], scale.min);
  assert.equal(scale.ticks[scale.ticks.length - 1], scale.max);
  const empty = buildYScale([]);
  assert.deepEqual([empty.min, empty.max], [0, 10]);
});

test('chart geometry: lines, form bars around zero and x ticks ending on Today', () => {
  const days = [day('2026-10-11', 10, 0), day('2026-10-12', 20, 40, 90), day('2026-10-13', 30, 20), day('2026-10-14', 40, 10)];
  const chart = buildFitnessChart(days, 3);

  assert.equal(chart.points.length, 4);
  assert.equal(chart.points[0].x, CHART_WIDTH / 8);
  assert.ok(chart.fitnessPath.startsWith(`M${CHART_WIDTH / 8} `));
  assert.equal(chart.fitnessPath.split('L').length, 4);
  // Higher values sit higher (smaller y).
  assert.ok(chart.points[3].fitnessY < chart.points[0].fitnessY);
  assert.ok(chart.zeroY > 0 && chart.zeroY < CHART_HEIGHT);
  // Negative form hangs below zero, positive form stands on it.
  const negative = chart.bars[1];
  assert.equal(negative.negative, true);
  assert.equal(negative.y, chart.zeroY);
  const positive = chart.bars[3];
  assert.equal(positive.negative, false);
  assert.equal(Math.round(positive.y + positive.height), Math.round(chart.zeroY));
  assert.deepEqual(chart.xTicks.map((tick) => tick.label), ['11 Oct', '13 Oct', 'Today']);
  assert.ok(chart.yTicks.every((tick) => tick.percent >= 0 && tick.percent <= 100));
});

test('reading the response tolerates missing and non-numeric values', () => {
  const days = readFitnessDays({ days: [{ date: '2026-10-14', load: Number.NaN, fitness: 3, fatigue: 1, form: 2 }, null as never] });
  assert.deepEqual(days, [{ date: '2026-10-14', load: 0, fitness: 3, fatigue: 1, form: 2 }]);
  assert.equal(hasFitnessData(days), true);
  assert.equal(hasFitnessData([day('2026-10-14', 0, 0)]), false);
  assert.deepEqual(readFitnessDays(null), []);
});

test('summary, ramp and accessible descriptions', () => {
  const days = [day('2026-10-13', 40, 55), day('2026-10-14', 41.2, 58.9, 96.4)];
  const summary = buildFitnessSummary({ current: { fitness: 41.2, fatigue: 58.9, form: -17.7, formLabel: 'tired' }, rampRate7d: 3.4 }, days);
  assert.equal(summary.fitness, 41);
  assert.equal(summary.fatigue, 59);
  assert.equal(summary.formText, '−18');
  assert.equal(summary.label.key, 'tired');
  assert.equal(summary.rampText, 'Fitness +3 in the last 7 days');
  assert.equal(buildFitnessSummary({ rampRate7d: 0.2 }, days).rampText, null);
  assert.match(describeFitnessChart(days, summary), /last 2 days, in TRIMP points\. Today: fitness 41, fatigue 59, form −18 \(Tired\)/);
  assert.equal(describeDay(days[1]), '14 Oct: fitness 41, fatigue 59, form −18, load 96');
});

test('nearest day from a pointer position and day labels', () => {
  assert.equal(nearestDayIndex(0, 90), 0);
  assert.equal(nearestDayIndex(0.999, 90), 89);
  assert.equal(nearestDayIndex(1.4, 90), 89);
  assert.equal(nearestDayIndex(-1, 90), 0);
  assert.equal(nearestDayIndex(0.5, 0), -1);
  assert.equal(formatChartDay('2026-07-05'), '5 Jul');
  assert.equal(formatChartDay('soon'), 'soon');
});
