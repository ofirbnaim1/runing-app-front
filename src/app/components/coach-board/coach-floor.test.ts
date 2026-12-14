import assert from 'node:assert/strict';
import test from 'node:test';
import type { WeekProposalSeason } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import { seasonSessions } from './season-proposal.ts';
import { coachFloorSeconds, pickOnLadder, raisedToCoachFloor, type ProposalTemplate } from './week-proposal.ts';

setLang('he');

// The coach's answers of 2026-12-12 to the debrief suggestion "size and pace of the quality session by the goal":
// the floor is the last session he gave himself, and the tempo runs at the goal pace from the build phase.

const template = (templateId: string, code: string, workoutType: string, mainVolume: number): ProposalTemplate => ({
  templateId, name: code, code, workoutType, km: mainVolume / 1000 + 5, mainVolume, mainSeconds: mainVolume * 0.3,
});

const TEMPOS: ProposalTemplate[] = [
  template('t-hm-6', 'TMPO·6K@HM', 'tempo', 6000),
  template('t-hm-10', 'TMPO·10K@HM', 'tempo', 10000),
  template('t-hm-15', 'TMPO·15K@HM', 'tempo', 15000),
  template('t-t-5', 'TMPO·5K@T', 'tempo', 5000),
  template('t-t-8', 'TMPO·8K@T', 'tempo', 8000),
];

const session = (extra: Record<string, unknown>) => ({
  date: '2026-10-13', code: 'TMPO·15K@HM', workoutType: 'tempo', sourceTemplateId: 't-hm-15', executed: true, score: 80, ...extra,
});

test('the floor is the work of the last session of the type and pace the coach gave himself', () => {
  assert.equal(coachFloorSeconds([session({})], TEMPOS, 'tempo', 'HM'), 4500);
  // Another pace of the same type is another workout: 15 km at HM is no floor for a threshold tempo.
  assert.equal(coachFloorSeconds([session({})], TEMPOS, 'tempo', 'T'), null);
  // A session that was the week's long run is no floor for a quality session.
  assert.equal(coachFloorSeconds([session({})], TEMPOS, 'tempo', 'HM', () => true), null);
  // A session from an approved proposal is not the coach's own choice.
  assert.equal(coachFloorSeconds([session({ fromProposal: true })], TEMPOS, 'tempo', 'HM'), null);
});

test('"a step down: the last one was not run" never goes under the session the coach gave', () => {
  const pick = pickOnLadder({ templates: TEMPOS.filter((item) => item.code.endsWith('@HM')), workoutType: 'tempo', recent: [session({ executed: false, score: null })], lighter: false, cap: { factor: 2 } });
  assert.equal(pick?.templateId, 't-hm-15');
});

test('a lighter week still goes under the floor', () => {
  const pick = pickOnLadder({ templates: TEMPOS.filter((item) => item.code.endsWith('@HM')), workoutType: 'tempo', recent: [session({})], lighter: true, cap: { factor: 2 } });
  assert.equal(pick?.templateId, 't-hm-10');
});

test('a small pick of the season plan goes up to the size the coach gave, and says so', () => {
  const pool = TEMPOS.filter((item) => item.code.endsWith('@HM'));
  const raised = raisedToCoachFloor({ template: pool[0], why: 'לפי תכנית העונה' }, pool, [session({})], TEMPOS);
  assert.equal(raised.template.templateId, 't-hm-15');
  assert.match(raised.why, /לא מתחת לאחרון ששיבצת \(75m עבודה\)/);
  // Nothing of his own at this pace: the plan's pick stays.
  const kept = raisedToCoachFloor({ template: TEMPOS[3], why: 'x' }, TEMPOS, [session({})], TEMPOS);
  assert.equal(kept.template.templateId, 't-t-5');
});

test('a session that was run and went badly still comes down: the floor does not raise it back', () => {
  const pool = TEMPOS.filter((item) => item.code.endsWith('@HM'));
  const pick = { template: pool[0], why: 'לפי תכנית העונה · מדרגה למטה: 59% בפעם הקודמת' };
  assert.equal(raisedToCoachFloor(pick, pool, [session({ score: 59 })], TEMPOS).template.templateId, 't-hm-6');
  // Not run at all: the coach's size stays the floor.
  assert.equal(raisedToCoachFloor(pick, pool, [session({ executed: false, score: null })], TEMPOS).template.templateId, 't-hm-15');
});

const season = (extra: Partial<WeekProposalSeason>): WeekProposalSeason => ({
  weekNumber: 5, totalWeeks: 16, phase: 'build', deload: false, recovering: false, postRace: false, raceName: 'חצי מרתון', raceDate: '2027-02-26',
  raceDistanceKm: 21.1, plannedKm: 50, longKm: 18, keySession: 'tempo_t', keySessionKm: 6, keySessionDay: 1, secondSession: 'intervals', secondSessionKm: 5, secondSessionDay: 3, races: [],
  ...extra,
} as WeekProposalSeason);

test('a half or a marathon ahead: the threshold tempo of a build week runs at the goal pace', () => {
  assert.deepEqual(seasonSessions(season({})).map((item) => [item.kind, item.library?.pace]), [['tempo_hm', 'HM'], ['intervals', 'I']]);
  assert.equal(seasonSessions(season({ raceDistanceKm: 42.2 }))[0].kind, 'tempo_m');
  // A 10 km goal keeps the threshold tempo, and so does a taper week.
  assert.equal(seasonSessions(season({ raceDistanceKm: 10 }))[0].kind, 'tempo_t');
  assert.equal(seasonSessions(season({ phase: 'taper' }))[0].kind, 'tempo_t');
  // The week already has a tempo at the goal pace: the threshold one stays, two sessions are never the same.
  assert.deepEqual(seasonSessions(season({ secondSession: 'tempo_hm' })).map((item) => item.kind), ['tempo_t', 'tempo_hm']);
  // The coach's own code for the week is never changed.
  assert.equal(seasonSessions(season({ keySessionCode: 'TMPO·8K@T' }))[0].kind, 'tempo_t');
});
