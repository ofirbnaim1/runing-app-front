import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../../i18n/i18n.ts';
import { HILL_CLIMB_MAX_SECONDS, longestClimbSeconds, proposalMayGive } from './short-hills.ts';
import { pickOnLadder, type ProposalTemplate } from './week-proposal.ts';

setLang('he');

// Hills the proposal gives are short (approved 2026-11-29, r-hills): climbs up to 90 seconds; 3-minute hills only
// when the coach picks them himself.

test('the longest climb of a hills code, by time or by distance', () => {
  assert.equal(longestClimbSeconds('HILL·8×(45s@fast+75s↓)'), 45);
  assert.equal(longestClimbSeconds('HILL·10×(1m@fast+90s↓)'), 60);
  assert.equal(longestClimbSeconds('HILL·4×(1m@fast+90s↓)›4×(45s@fast+75s↓)›4×(30s@fast+1m↓)'), 60);
  assert.equal(longestClimbSeconds('HILL·5×(3m@T+3m↓)'), 180);
  assert.equal(Math.round(longestClimbSeconds('HILL·6×(300@5K+2m↓)')), 86);
  assert.ok(longestClimbSeconds('HILL·4×(0.8K@T+3m↓)') > HILL_CLIMB_MAX_SECONDS);
});

test('the proposal gives short hills only; other types are not touched', () => {
  assert.equal(proposalMayGive({ workoutType: 'hills', code: 'HILL·8×(45s@fast+75s↓)' }), true);
  assert.equal(proposalMayGive({ workoutType: 'hills', code: 'HILL·5×(3m@T+3m↓)' }), false);
  assert.equal(proposalMayGive({ workoutType: 'intervals', code: 'INTV·5×(3m@I+2m)' }), true);
});

test('a 3-minute hills workout is never the ladder pick, even after the athlete ran it', () => {
  const tpl = (templateId: string, code: string, mainVolume: number): ProposalTemplate => ({ templateId, name: code, code, workoutType: 'hills', km: 10, mainVolume });
  const ladder = [tpl('h1', 'HILL·8×(30s@fast+1m↓)', 1500), tpl('h2', 'HILL·10×(45s@fast+75s↓)', 2500), tpl('h3', 'HILL·5×(3m@T+3m↓)', 4000)];
  const ran = [{ date: '2026-10-26', code: 'HILL·5×(3m@T+3m↓)', workoutType: 'hills', sourceTemplateId: 'h3', executed: true, score: 95 }];
  for (const recent of [[], ran]) {
    const pick = pickOnLadder({ templates: ladder, workoutType: 'hills', recent, lighter: false, level: 'advanced' });
    assert.notEqual(pick?.templateId, 'h3');
  }
});
