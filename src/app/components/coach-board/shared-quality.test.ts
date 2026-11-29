import assert from 'node:assert/strict';
import test from 'node:test';
import type { WeekAutofillAthleteContext, WeekProposalHistory } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import { addDays, type AutofillResult, type AutofillSuggestion } from './week-autofill.ts';
import { computeWeekProposal, type ProposalTemplate } from './week-proposal.ts';
import { firstName, paceAnchors, shareOptions, sharedQuality, withShared } from './shared-quality.ts';

setLang('he');

// Group quality (approved 2026-11-29): 49% of the coach's quality sessions are one Library workout given to 2+
// athletes the same week (Hananel, Yuval and Amit on REPS·3K@T+3m›6×(200@R+200), 11-10/11-11). The engine gave each
// athlete their own. Athletes due the same type now share one workout, never above what they would get alone.

const quality = (templateId: string, options: string[], extra: Partial<AutofillSuggestion> = {}): AutofillSuggestion => ({
  id: `sg:${templateId}`, date: '2026-12-07', km: 12, kind: 'quality', slot: 'single', target: { mode: 'none' }, locked: false,
  workoutType: 'intervals', templateId, code: templateId, groupOptions: options, ...extra,
});
const result = (...suggestions: AutofillSuggestion[]) => ({ suggestions } as unknown as AutofillResult);
const NAMES: Record<string, string> = { a: 'חננאל', b: 'יובל', c: 'עמית', d: 'חן' };

test('athletes due the same type share the workout most of them can take, never one above their own pick', () => {
  const groups = sharedQuality(new Map([
    ['a', result(quality('i4', ['i4', 'i3']))],
    ['b', result(quality('i3', ['i3', 'i2']))],
    ['c', result(quality('i3', ['i3', 'i2']))],
    // Two steps below the others: not in their group.
    ['d', result(quality('i1', ['i1']))],
  ]), (id) => NAMES[id]);
  assert.deepEqual(groups.get('a'), { intervals: { templateId: 'i3', names: 'יובל, עמית' } });
  assert.deepEqual(groups.get('b'), { intervals: { templateId: 'i3', names: 'חננאל, עמית' } });
  assert.equal(groups.get('d'), undefined);
});

test('on a tie the shared workout is the one that is more athletes\' own pick', () => {
  const groups = sharedQuality(new Map([
    ['a', result(quality('i3', ['i3', 'i2']))],
    ['b', result(quality('i3', ['i3', 'i2']))],
  ]), (id) => NAMES[id]);
  assert.equal(groups.get('a')?.intervals.templateId, 'i3');
});

test('different types, a changed session or a single athlete make no group', () => {
  const none = sharedQuality(new Map([
    ['a', result(quality('i3', ['i3', 'i2']))],
    ['b', result(quality('t3', ['t3', 't2'], { workoutType: 'tempo' }))],
    ['c', result(quality('i3', ['i3', 'i2'], { locked: true }))],
  ]), (id) => NAMES[id]);
  assert.equal(none.size, 0);
});

test('a shared workout replaces the pick only when it is one of the options, and says with whom', () => {
  const tpl = (templateId: string): ProposalTemplate => ({ templateId, name: templateId, code: templateId.toUpperCase(), workoutType: 'intervals', km: 12, mainVolume: 1000 });
  const pick = { template: tpl('i4'), why: 'מדרגה למעלה' };
  const options = [tpl('i4'), tpl('i3')];
  const same = withShared(pick, options, 'intervals', { intervals: { templateId: 'i4', names: 'יובל' } });
  assert.equal(same.template.templateId, 'i4');
  assert.equal(same.why, 'מדרגה למעלה · אותו אימון כמו יובל');
  const down = withShared(pick, options, 'intervals', { intervals: { templateId: 'i3', names: 'יובל, עמית' } });
  assert.equal(down.template.templateId, 'i3');
  assert.match(down.why, /קצת קטן יותר, כדי לעשות את אותו אימון כמו יובל, עמית/);
  // Not one of the options: the athlete keeps their own.
  assert.equal(withShared(pick, options, 'intervals', { intervals: { templateId: 'i2', names: 'יובל' } }).template.templateId, 'i4');
  assert.deepEqual(down.options, ['i4', 'i3']);
});

// Live check 2026-12-06: Amit's TMPO·8K@HM became TMPO·8K@T (same meters, a faster pace) and Chen's 7 km
// FRTK·4×(3m@I/2m) became an 8 km FRTK·12×(1m@I/1m), to share with others. A shared workout keeps the pick's paces,
// is no longer, and has no more work.
test('a workout to share keeps the paces of the pick and is never longer or harder', () => {
  const tpl = (templateId: string, code: string, km: number, mainVolume: number, workoutType = 'tempo'): ProposalTemplate => ({ templateId, name: code, code, workoutType, km, mainVolume });
  const size = (item: ProposalTemplate) => item.mainVolume;
  const hm = tpl('hm8', 'TMPO·8K@HM', 14, 8000);
  const pool = [hm, tpl('t8', 'TMPO·8K@T', 14, 8000), tpl('hm6', 'TMPO·6K@HM', 12, 6000), tpl('hm4', 'TMPO·4K@HM', 10, 4000)];
  assert.deepEqual(shareOptions(hm, pool, 6000, size).map((item) => item.templateId), ['hm8', 'hm6']);
  const fartlek = tpl('f4', 'FRTK·4×(3m@I/2m)', 7, 2400, 'fartlek');
  const longer = tpl('f12', 'FRTK·12×(1m@I/1m)', 8, 2400, 'fartlek');
  assert.deepEqual(shareOptions(fartlek, [fartlek, longer], 0, size).map((item) => item.templateId), ['f4']);
  assert.equal(paceAnchors('INTV·4×(1K@T+1m)›4×(1K@T-10s)'), 'T');
  assert.equal(paceAnchors('REPS·3K@T+3m›6×(200@R+200)'), 'R,T');
});

test('the engine offers its pick and the step below, and takes the shared one', () => {
  const WEEK = '2026-10-18';
  const day = (index: number) => addDays(WEEK, index);
  const history: WeekProposalHistory = { recentWeeksKm: [50, 52, 48], lastLongKm: 16, recentQuality: [
    { date: day(-5), code: 'I2', workoutType: 'intervals', sourceTemplateId: 'i2', executed: true, score: 98 },
  ], painDates: [], nextRace: null };
  const athlete: WeekAutofillAthleteContext = {
    athleteId: 'a1', targetKm: 50, targetIsCarried: false, previousWeekTargetKm: 50, previousWeekCompletedKm: 50, completedKm: 0, unplannedRuns: [],
    restDays: [5], restDaysThisWeek: null, longRunDay: 6, blockedDates: [], history,
    easyTarget: { mode: 'none', easySlowPaceSeconds: 335, vdot: 48, hrLow: 150, hrHigh: 155, maxHr: 190 },
  };
  const templates: ProposalTemplate[] = ['i1', 'i2', 'i3'].map((id, index) => ({ templateId: id, name: id, code: id.toUpperCase(), workoutType: 'intervals', km: 12, mainVolume: 2000 + index * 1000 }));
  const base = { athlete, assignments: [], weekStart: WEEK, today: WEEK, templates };
  const own = computeWeekProposal(base).suggestions.find((item) => item.workoutType === 'intervals');
  assert.equal(own?.templateId, 'i3');
  assert.deepEqual(own?.groupOptions, ['i3', 'i2']);
  const joined = computeWeekProposal({ ...base, shared: { intervals: { templateId: 'i2', names: 'יובל' } } }).suggestions.find((item) => item.workoutType === 'intervals');
  assert.equal(joined?.templateId, 'i2');
  assert.match(joined?.why ?? '', /כמו יובל/);
});

test('a first name for the line', () => {
  assert.equal(firstName('חננאל כהן'), 'חננאל');
  assert.equal(firstName('  יובל '), 'יובל');
});
