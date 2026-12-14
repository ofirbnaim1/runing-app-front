import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../../i18n/i18n.ts';
import { catalogCandidates, isCatalogPick, proposalPool, runwalkCandidates, sharpenerCandidates, withCatalog } from './week-proposal-catalog.ts';
import { ladderFor, type ProposalTemplate } from './week-proposal.ts';

setLang('he');

const tpl = (templateId: string, workoutType: string, mainVolume: number, code = templateId): ProposalTemplate => ({
  templateId, name: code, code, workoutType, km: 10, mainVolume,
});

test('catalog: one workout per ladder step of each quality type, within Daniels caps', () => {
  const list = catalogCandidates();
  assert.ok(list.length > 30);
  assert.ok(list.every((item) => isCatalogPick(item.templateId) && item.steps.length > 0 && item.code));
  for (const type of ['tempo', 'intervals', 'hills']) assert.ok(list.some((item) => item.workoutType === type), type);
  assert.equal(new Set(list.map((item) => item.templateId)).size, list.length);
});

test('proposal catalog: no fartlek or over/under segment under 2m (coach decision s2, 2026-12-11)', () => {
  const list = catalogCandidates();
  assert.ok(!list.some((item) => item.code.includes('90s@10K+2m@HM')), 'TMPO·3×(90s@10K+2m@HM) is out');
  assert.ok(!list.some((item) => /^TMPO·\d+×\((60|90)s@10K\+/.test(item.code)), 'no over/under with a 60s or 90s over');
  assert.ok(!list.some((item) => item.workoutType === 'fartlek' && /(^|[×(+›])1m@/.test(item.code)), 'no 1m fast fartlek segment (a 1m float after / is fine)');
  assert.ok(list.some((item) => item.workoutType === 'fartlek'), 'fartlek still proposed');
  assert.ok(list.some((item) => item.workoutType === 'tempo'), 'tempo still proposed');
});

test('catalog fills only the steps the Library leaves empty, never a saved code', () => {
  const library = [tpl('lib-a', 'intervals', 5000), tpl('lib-b', 'intervals', 8000)];
  const catalog = [
    tpl('catalog:x', 'intervals', 5100),  // same step as lib-a
    tpl('catalog:y', 'intervals', 3000),  // an empty step below
    tpl('catalog:z', 'intervals', 3050),  // the same empty step again
    tpl('catalog:w', 'intervals', 6500, 'lib-b'), // already saved under its code
    tpl('catalog:t', 'tempo', 5000),
  ];
  const pool = withCatalog(library, catalog);
  assert.deepEqual(ladderFor(pool, 'intervals').map((item) => item.templateId), ['catalog:y', 'lib-a', 'lib-b']);
  assert.ok(pool.some((item) => item.templateId === 'catalog:t'));
});

test('race-week sharpeners: one per race pace, kept out of the ladders, a saved copy stands in', () => {
  const pool = proposalPool([], { anchors: null, thresholdPaceSeconds: 240 });
  const marked = pool.filter((item) => item.sharpener);
  assert.deepEqual(marked.map((item) => item.sharpener), ['5K', '10K', 'HM', 'M']);
  assert.ok(marked.every((item) => isCatalogPick(item.templateId) && item.workoutType === 'intervals'));
  assert.ok(catalogCandidates().every((item) => !item.templateId.includes('int-sharpener')));
  const saved = { templateId: 'lib-1', name: 'x', code: sharpenerCandidates()[1].code, workoutType: 'intervals', steps: sharpenerCandidates()[1].steps };
  const withSaved = proposalPool([saved], { anchors: null, thresholdPaceSeconds: 240 });
  assert.equal(withSaved.find((item) => item.sharpener === '10K')?.templateId, 'lib-1');
});

test('the run/walk ladder goes from the most walking up, one step each', () => {
  const ladder = runwalkCandidates();
  assert.ok(ladder.length >= 10);
  assert.deepEqual(ladder.map((item) => item.runwalkStep), ladder.map((_, index) => index));
  assert.match(ladder[0].templateId, /rnw-30-90/);
  // After the last ratio (10m / 1m walk) the beginners ladder goes on to non-stop running.
  const lastRatio = ladder.findIndex((item) => /rnw-600-60/.test(item.templateId));
  assert.deepEqual(ladder.slice(lastRatio).map((item) => Math.round(item.longestRunSeconds / 60)), [10, 12, 16, 22, 30, 40]);
  assert.match(ladder[ladder.length - 1].templateId, /lad-c-nonstop/);
  assert.equal(ladder[0].longestRunSeconds, 30);
  const pool = proposalPool([], { anchors: null, thresholdPaceSeconds: 240 });
  const onLadder = pool.filter((item) => item.runwalkStep != null);
  assert.equal(onLadder.length, ladder.length);
  assert.ok(onLadder.every((item) => (item.longestRunSeconds ?? 0) > 0));
});
