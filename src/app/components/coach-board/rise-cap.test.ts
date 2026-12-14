import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../../i18n/i18n.ts';
import { seasonPick, type SeasonSession } from './season-proposal.ts';
import { pickOnLadder, type ProposalTemplate } from './week-proposal.ts';

setLang('he');

// The coach's answer of 2026-12-12 to the debrief suggestion "gradual against what was really done": one week rises
// at most 30% above what was done. Michael got HILL 12×1m after 9×45s.

const template = (templateId: string, workoutType: string, seconds: number): ProposalTemplate => ({
  templateId, name: templateId, code: templateId.toUpperCase(), workoutType, km: 10, mainVolume: Math.round(seconds / 0.3), mainSeconds: seconds,
});

const HILLS = [template('h-6', 'hills', 360), template('h-7', 'hills', 420), template('h-12', 'hills', 720)];
const last = (sourceTemplateId: string, extra: Record<string, unknown> = {}) => ({
  date: '2026-10-13', code: sourceTemplateId.toUpperCase(), workoutType: 'hills', sourceTemplateId, executed: true, score: 100, ...extra,
});
const pick = (recent: Parameters<typeof pickOnLadder>[0]['recent']) => pickOnLadder({ templates: HILLS, workoutType: 'hills', recent, lighter: false, cap: { factor: 2 } })?.templateId;

test('a step up of up to 30% more work is taken', () => {
  assert.equal(pick([last('h-6')]), 'h-7');
});

test('a step up of over 30% more work than the last one waits on the same step', () => {
  assert.equal(pick([last('h-7')]), 'h-7');
});

test('the same step run twice in a row: the next one is taken, however big', () => {
  assert.equal(pick([last('h-7', { date: '2026-10-06' }), last('h-7')]), 'h-12');
  // The first of the two was not run: still waiting.
  assert.equal(pick([last('h-7', { date: '2026-10-06', executed: false, score: null }), last('h-7')]), 'h-7');
});

test('the rise is measured against the work the session really had, not its Library source', () => {
  // Built from the 7-minute workout but sent with 10 minutes of climbing: 12 minutes is within 30% of what was done.
  assert.equal(pick([last('h-7', { code: 'H-7', runSeconds: 600 })]), 'h-12');
});

test('a season session steps up within 30% of the last one too', () => {
  const session: SeasonSession = { role: 'key', kind: 'hills', label: 'עליות', km: null, day: 1, library: { type: 'hills' } };
  const up = { templateId: 'h-7', step: 1 as const, why: 'מדרגה למעלה' };
  const out = seasonPick(HILLS, session, up);
  assert.equal(out?.template.templateId, 'h-7');
  assert.match(out?.why ?? '', /גדולה ביותר מ-30% מהאימון הקודם/);
  assert.equal(seasonPick(HILLS, session, { ...up, templateId: 'h-6' })?.template.templateId, 'h-7');
});
