import assert from 'node:assert/strict';
import test from 'node:test';
import type { SeasonLongSegment } from '../api/planning-contracts.ts';
import { setLang } from '../i18n/i18n.ts';
import { longSegmentsCandidate, longSegmentsCode, longSegmentsSteps } from '../components/coach-board/season-long-shapes.ts';
import {
  averagePace,
  defaultSegments,
  durationText,
  fixedKm,
  overKm,
  paceSeconds,
  parseClock,
  segmentKm,
  segmentSeconds,
  segmentsFit,
  segmentsPreviewText,
  segmentsSeconds,
  segmentsStrip,
  sizeSegments,
  stepOf,
} from './longSegments.ts';

setLang('he');
const paces = { E: 360, M: 290, HM: 275, T: 260 };
const fill: SeasonLongSegment = { kind: 'run', km: 0, pace: 'E', fill: true };

test('every shape with a pace opens with the segments it runs today; hills and "other" have none', () => {
  assert.deepEqual(defaultSegments('easy', null, 18, null), [fill]);
  assert.deepEqual(defaultSegments('fast_finish', 'HM', 18, 5), [fill, { kind: 'run', km: 5, pace: 'HM' }]);
  assert.deepEqual(defaultSegments('fast_finish', 'M_HM', 22, 8), [fill, { kind: 'run', km: 6, pace: 'M' }, { kind: 'run', km: 2, pace: 'HM' }]);
  assert.deepEqual(defaultSegments('progressive', null, 18, null)?.map((s) => [s.km, s.pace]), [[0, 'E'], [6, 'S'], [6, 'M']]);
  assert.equal(defaultSegments('repeats_inside', 'T', 18, 4)?.[1].kind, 'repeats');
  assert.equal(defaultSegments('surges', 'every_km', 18, 6)?.[1].kind, 'surges');
  assert.equal(defaultSegments('surges', 'hills', 18, null), null);
  assert.equal(defaultSegments('other', null, 18, null), null);
  assert.equal(segmentsFit('surges', 'hills'), false);
  assert.equal(segmentsFit('middle_block', 'M'), true);
});

test('the filler takes the rest of the week, at least 2 km; the rest can run past the week', () => {
  const segments: SeasonLongSegment[] = [fill, { kind: 'run', km: 5, pace: 'HM' }];
  assert.equal(sizeSegments(segments, 18, null)[0].km, 13);
  assert.equal(sizeSegments(segments, 6, null)[0].km, 2);
  assert.equal(overKm(sizeSegments(segments, 6, null), 6), 1);
  assert.equal(overKm(sizeSegments(segments, 18, null), 18), 0);
  assert.equal(fixedKm(segments), 5);
});

test('a growing segment steps from its km to its "up to" across the block, by halves', () => {
  const grows: SeasonLongSegment[] = [fill, { kind: 'run', km: 4, kmTo: 7, pace: 'HM' }];
  const weeks = [0, 1, 2, 3].map((index) => sizeSegments(grows, 18, stepOf(index, 4))[1].km);
  assert.deepEqual(weeks, [4, 5, 6, 7]);
  assert.equal(sizeSegments(grows, 18, null)[1].km, 4);
  assert.equal(sizeSegments(grows, 18, 1)[1].kmTo, null);
  assert.equal(stepOf(0, 1), 1);
});

test('repeats and surges count their km; the strip and the line read them', () => {
  const repeats: SeasonLongSegment = { kind: 'repeats', reps: 3, km: 2, pace: 'M', restKm: 1, restPace: 'E' };
  assert.equal(segmentKm(repeats), 8);
  assert.equal(segmentKm({ kind: 'surges', reps: 6, km: 0, pace: 'T', restKm: 1, surgeSec: 30 }), 6);
  const sized = sizeSegments([fill, repeats], 20, null);
  assert.equal(sized[0].km, 12);
  assert.equal(segmentsStrip(sized).length, 6);
  assert.equal(segmentsPreviewText(sized, null), '20 ק"מ: 12 קל · 3×2 ק"מ בקצב M, מנוחה 1 ק"מ קל');
});

test('the coach\'s own pace wins over the anchor; upper easy is easy less 15 s; the clock reads m:ss', () => {
  assert.equal(paceSeconds('M', 300, paces), 300);
  assert.equal(paceSeconds('S', null, paces), 345);
  assert.equal(paceSeconds('HM', null, null), null);
  assert.equal(parseClock('4:35'), 275);
  assert.equal(parseClock('4:75'), null);
  assert.equal(segmentsSeconds([{ kind: 'run', km: 10, pace: 'E' }], paces), 3600);
  assert.equal(durationText(3600), '1:00 שע׳');
  assert.match(segmentsPreviewText([{ kind: 'run', km: 5, pace: 'M', paceSec: 280 }], paces), /4:40/);
});

test('the summary: each segment\'s average pace per km (repeats with their rest), and the whole run\'s', () => {
  const repeats: SeasonLongSegment = { kind: 'repeats', reps: 3, km: 2, pace: 'M', restKm: 1, restPace: 'E' };
  // 3×2 km at 4:50 + 2×1 km at 6:00 = 1740 + 720 s over 8 km = 5:08 per km.
  assert.equal(segmentSeconds(repeats, paces), 2460);
  assert.equal(averagePace(segmentSeconds(repeats, paces), segmentKm(repeats)), 308);
  const sized = sizeSegments([fill, repeats], 20, null);
  // 12 km at 6:00 + the repeats = 6780 s over 20 km = 5:39 per km.
  assert.equal(averagePace(segmentsSeconds(sized, paces), 20), 339);
  assert.equal(averagePace(segmentSeconds(repeats, null), 8), null);
  assert.equal(averagePace(100, 0), null);
});

test('the segments become workout steps with a stable code and id', () => {
  const sized = sizeSegments([fill, { kind: 'run', km: 5, pace: 'HM' }], 18, null);
  const steps = longSegmentsSteps(sized);
  assert.equal(steps.length, 2);
  assert.equal(longSegmentsSteps(sizeSegments([fill], 16, null), true).length, 2);
  const own = longSegmentsSteps([{ kind: 'run', km: 5, pace: 'M', paceSec: 280 }]);
  assert.equal(own.length, 1);
  const a = longSegmentsCandidate(sized);
  const b = longSegmentsCandidate(sizeSegments([fill, { kind: 'run', km: 5, pace: 'HM' }], 18, null));
  assert.equal(a.templateId, b.templateId);
  assert.equal(a.km, 18);
  assert.equal(a.code, longSegmentsCode(sized));
  assert.notEqual(a.templateId, longSegmentsCandidate(sizeSegments([fill, { kind: 'run', km: 6, pace: 'HM' }], 18, null)).templateId);
});
