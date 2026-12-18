import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { setLang } from '../../i18n/i18n.ts';
import {
  blockSummary,
  hrText,
  hrValue,
  duplicateBlock,
  insertBlock,
  lengthText,
  moveBlock,
  moveFold,
  newBlock,
  restText,
  rungSummary,
  targetText,
  tokenTarget,
  withOffset,
  withRestKind,
} from './block-builder-model.ts';
import { anchorTarget, blockWarnings, blocksToSteps, defaultBlocks, EASY, garminStepCount, meters, minutes, parseTarget, stepsToBlocks, targetNotes, warmupStrideReps, withStrideReps, type WarmupBlock } from './workout-blocks.ts';
import { describeWorkout } from './workout-description.ts';
import { heartRateBandFor } from '../coach-board/athlete-estimate.ts';

test('targets: an anchor keeps its adjustment between anchors; heart rate and efforts round-trip through notes', () => {
  const t5 = withOffset(anchorTarget('T'), 'o-5');
  assert.deepEqual(tokenTarget('aI', t5), anchorTarget('I', -5));
  assert.deepEqual(tokenTarget('a3K', anchorTarget('E')), anchorTarget('3K'));
  assert.deepEqual(withOffset(anchorTarget('I'), 'q95'), anchorTarget('I', 0, 95));
  for (const token of ['hr', 'eeasy', 'ewalk', 'afeel', 'p245']) {
    const target = tokenTarget(token, { kind: 'none' });
    assert.deepEqual(parseTarget(targetNotes(target)), target, token);
  }
  setLang('en');
  assert.equal(targetText(anchorTarget('3K', 0, 95)), '@R 95%');
});

test('heart rate: the chip starts from the athlete own easy band (70% of max HR, 5 bpm below), not one band for all', () => {
  assert.deepEqual(tokenTarget('hr', { kind: 'none' }, 187), { kind: 'hr', text: 'hr 126-131 bpm' });
  assert.deepEqual(tokenTarget('hr', { kind: 'none' }, 194), { kind: 'hr', text: 'hr 131-136 bpm' });
  assert.notDeepEqual(tokenTarget('hr', { kind: 'none' }, 177), tokenTarget('hr', { kind: 'none' }, 200));
  // A typed heart rate stays when the chip is picked again.
  assert.deepEqual(tokenTarget('hr', { kind: 'hr', text: 'hr 150 bpm' }, 187), { kind: 'hr', text: 'hr 150 bpm' });
  // No single athlete (the Library, several athletes) or no max HR: "דופק קל", each athlete's own band on the server.
  assert.deepEqual(tokenTarget('hr', { kind: 'none' }), { kind: 'hr', text: 'hr easy' });
  assert.deepEqual(tokenTarget('hr', { kind: 'none' }, null), { kind: 'hr', text: 'hr easy' });
  const easy = { kind: 'hr' as const, text: 'hr easy' };
  assert.deepEqual(parseTarget(targetNotes(easy)), easy);
  assert.deepEqual(hrValue('hr easy'), { value: '', unit: 'easy' });
  assert.equal(hrText('', 'easy'), 'hr easy');
  setLang('he');
  assert.equal(targetText(easy), 'דופק קל');
  setLang('en');
});

test('heart rate: the per-athlete table reads "דופק קל" as each athlete own band', () => {
  assert.deepEqual(heartRateBandFor('hr easy', { anchors: null, maxHr: 187 }), { low: 126, high: 131 });
  assert.deepEqual(heartRateBandFor('hr easy', { anchors: null, maxHr: 194 }), { low: 131, high: 136 });
  assert.deepEqual(heartRateBandFor('hr easy', { anchors: null }), { low: 150, high: 155 });
  assert.deepEqual(heartRateBandFor('hr 140-145 bpm', { anchors: null, maxHr: 187 }), { low: 140, high: 145 });
  assert.deepEqual(heartRateBandFor('hr 80%', { anchors: null, maxHr: 190 }), { low: 152, high: 152 });
  assert.equal(heartRateBandFor('vdot_easy', { anchors: null, maxHr: 190 }), null);
});

test('heart rate as typed: a range or one value in bpm, or a percent', () => {
  assert.equal(hrText('145 - 155', 'bpm'), 'hr 145-155 bpm');
  assert.equal(hrText('150', 'bpm'), 'hr 150 bpm');
  assert.equal(hrText('85', '%'), 'hr 85%');
  assert.equal(hrText('160-150', 'bpm'), null);
  assert.equal(hrText('120', '%'), null);
  assert.deepEqual(hrValue('hr 85%'), { value: '85', unit: '%' });
  assert.deepEqual(hrValue('hr 145-155 bpm'), { value: '145-155', unit: 'bpm' });
  for (const text of ['hr 145-155 bpm', 'hr 150 bpm', 'hr 85%']) assert.deepEqual(parseTarget(text), { kind: 'hr', text });
});

test('blocks go in order: warm-up first, cool-down last, work before the cool-down; the ends never move', () => {
  const base = defaultBlocks();
  const added = insertBlock(base, newBlock('rest'));
  assert.equal(added.index, 2);
  assert.deepEqual(added.blocks.map((block) => block.kind), ['warmup', 'work', 'rest', 'cooldown']);
  assert.deepEqual(moveBlock(added.blocks, 2, -1).map((block) => block.kind), ['warmup', 'rest', 'work', 'cooldown']);
  assert.deepEqual(moveBlock(added.blocks, 1, -1), added.blocks);
  assert.deepEqual(moveBlock(added.blocks, 2, 1), added.blocks);
  const warmupless = base.slice(1);
  assert.equal(insertBlock(warmupless, newBlock('warmup')).index, 0);
});

test('every new block survives saving: steps read back to the same blocks', () => {
  for (const kind of ['work', 'ladder', 'rest', 'warmup', 'cooldown'] as const) {
    const blocks = insertBlock(defaultBlocks().filter((block) => block.kind !== kind), newBlock(kind)).blocks;
    assert.deepEqual(stepsToBlocks(blocksToSteps(blocks)), blocks, kind);
  }
  const walk = { kind: 'work' as const, reps: 4, length: { kind: 'open' as const }, target: tokenTarget('hr', { kind: 'none' }), rest: withRestKind({ kind: 'none' }, 'walk'), sets: 2, setRest: { kind: 'stand' as const, length: minutes(3) } };
  assert.deepEqual(stepsToBlocks(blocksToSteps([walk])), [walk]);
});

test('a sequence: X steps of their own repeated in Y sets, saved as one repeat the watch takes', () => {
  const fresh = newBlock('ladder');
  assert.equal(fresh.kind === 'ladder' && fresh.rungs.length, 2);
  assert.ok(fresh.kind === 'ladder' && fresh.rungs.every((rung) => rung.rest.kind === 'none'));
  const none = { kind: 'none' as const };
  const rung = (seconds: number, target: typeof EASY) => ({ length: { kind: 'time' as const, seconds }, target, rest: none });
  for (const sets of [10, 20]) {
    const sequence = { kind: 'ladder' as const, rungs: [rung(120, anchorTarget('I')), rung(60, EASY), rung(60, anchorTarget('I')), rung(60, anchorTarget('M'))], sets, setRest: none };
    const steps = blocksToSteps([sequence]);
    assert.deepEqual(stepsToBlocks(steps), [sequence], `${sets} sets`);
    assert.equal(garminStepCount(steps), 5, `${sets} sets`);
  }
});

test('a rung of a sequence folds to one line (length, pace, recovery) and its fold follows a move (2026-11-28)', async () => {
  setLang('en');
  const none = { kind: 'none' as const };
  const strip = (text: string) => text.replace(/[⁦-⁩]/g, '');
  assert.equal(strip(rungSummary({ length: meters(1000), target: anchorTarget('T', 5), rest: none })), `1K${targetText(anchorTarget('T', 5))}`);
  const withRest = rungSummary({ length: minutes(2), target: anchorTarget('I'), rest: { kind: 'jog', length: minutes(1) } });
  assert.match(strip(withRest), / · /);
  assert.ok(strip(withRest).endsWith(strip(restText({ kind: 'jog', length: minutes(1) }))));
  assert.deepEqual(moveFold([true, false, false], 0, 1), [false, true, false]);
  assert.deepEqual(moveFold([], 1, 2), [false, false, false]);
  // The head of every rung is the fold button; folded, the fields are not rendered and the line shows.
  const { readFileSync } = await import('node:fs');
  const source = readFileSync('src/app/components/planning/BlockBuilder.tsx', 'utf8');
  assert.match(source, /data-testid="bb-rung-fold"/);
  assert.match(source, /\{folded \? <span className="g-bb-rung-sum g-num" data-testid="bb-rung-sum">\{rungSummary\(rung\)\}<\/span> : null\}/);
  assert.match(source, /\{folded \? null : \(\r?\n\s+<>\r?\n\s+<LengthField kind="ladder"/);
});

test('the summary line reads the block', () => {
  setLang('en');
  const work = { kind: 'work' as const, reps: 5, length: meters(1000), target: anchorTarget('I', -5), rest: { kind: 'jog' as const, length: minutes(3) }, sets: 2, setRest: { kind: 'jog' as const, length: minutes(4) } };
  const summary = blockSummary(work).replace(/[⁦-⁩]/g, '');
  assert.match(summary, /^2 sets · 5×/);
  assert.match(summary, /@I −5s|@I -5s/);
});

test('every length in the summary is its own bidi island, so "2m … 5m" never swap around a Hebrew word', () => {
  setLang('en');
  const work = { kind: 'work' as const, reps: 4, length: minutes(2), target: { kind: 'effort' as const, effort: 'fast' as const }, rest: { kind: 'pace' as const, length: minutes(5), target: { kind: 'effort' as const, effort: 'medium' as const } }, sets: 1, setRest: { kind: 'none' as const } };
  const summary = blockSummary(work);
  assert.match(summary, /⁦4×2m⁩ ⁨Fast⁩ · ⁨5m⁩ ⁨Medium⁩/);
});

test('a work block with a pace anchor reads as one code island "4×3m@I", never "@I 4 × 3m" (2026-12-05)', () => {
  setLang('he');
  const work = { kind: 'work' as const, reps: 4, length: minutes(3), target: anchorTarget('I'), rest: { kind: 'jog' as const, length: minutes(2) }, sets: 1, setRest: { kind: 'none' as const } };
  // A left-to-right island (LRI … PDI), distances written like the workout's name: "10×400@I", "5×1.5K@T".
  assert.equal(blockSummary(work), "⁦4×3m@I⁩ · ⁨2m⁩ ג'וג");
  assert.equal(blockSummary({ ...work, reps: 10, length: meters(400) }).split(' · ')[0], '⁦10×400@I⁩');
  assert.equal(blockSummary({ ...work, reps: 5, length: meters(1500), target: anchorTarget('T') }).split(' · ')[0], '⁦5×1.5K@T⁩');
  // A Hebrew target keeps the unit outside the left-to-right count: "10×400 מ' מהיר".
  assert.equal(blockSummary({ ...work, reps: 10, length: meters(400), target: { kind: 'effort', effort: 'fast' } }).split(' · ')[0], "⁦10×400⁩ מ' ⁨מהיר⁩");
  const warmup = { kind: 'warmup' as const, length: minutes(20), target: anchorTarget('E'), strides: false };
  assert.equal(blockSummary(warmup), '⁦20m@E⁩');
  const paced = { ...work, rest: { kind: 'pace' as const, length: minutes(5), target: anchorTarget('M') } };
  assert.match(blockSummary(paced), / · ⁦5m@M⁩$/);
  setLang('en');
});

test('the builder renders the blocks, the locked code (no Garmin counter tag) and the add chips', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { BlockBuilder } = await server.ssrLoadModule('/src/app/components/planning/BlockBuilder.tsx');
    const blocksModule = await server.ssrLoadModule('/src/app/components/planning/workout-blocks.ts');
    const i18n = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
    i18n.setLang('he');
    const blocks = blocksModule.defaultBlocks();
    const html = renderToStaticMarkup(createElement(BlockBuilder, { blocks, onChange: () => {}, code: 'INTV·5×1K@I·~14.3KM', duplicateName: 'אינטרוולים 5×1000' }));
    assert.match(html, /data-testid="bb-code"[^>]*>.*INTV·5×1K@I/);
    assert.doesNotMatch(html, /bb-garmin|צעדי Garmin/);
    assert.match(html, /בלוק עבודה/);
    assert.match(html, /אימון זהה כבר קיים בספרייה: אינטרוולים 5×1000/);
    assert.match(html, /פתוח · הקפה/);
    assert.match(html, /דופק/);
    assert.match(html, /לפי תחושה/);
    assert.match(html, /data-testid="bb-add-ladder"/);
    assert.doesNotMatch(html, /data-testid="bb-add-warmup"/);
  } finally {
    await server.close();
  }
});

test('an open recovery: the athlete ends the rest with the lap button; it saves as a lap-button step and reads well', () => {
  setLang('he');
  const work = { kind: 'work' as const, reps: 6, length: meters(1000), target: anchorTarget('T'), rest: { kind: 'jog' as const, length: { kind: 'open' as const } }, sets: 1, setRest: { kind: 'none' as const } };
  const blocks = [newBlock('warmup'), work, { kind: 'rest' as const, rest: { kind: 'walk' as const, length: { kind: 'open' as const } } }, newBlock('cooldown')];
  const steps = blocksToSteps(blocks);
  const recover = steps.find((step) => step.stepType === 'repeat' && step.repeatCount === 6)?.children?.[1];
  assert.equal(recover?.stepType, 'recover');
  assert.equal(recover?.advancementType, 'lap_button_press');
  assert.equal(recover?.durationValue, null);
  assert.deepEqual(stepsToBlocks(steps), blocks);
  // Switching the kind keeps the recovery open.
  assert.deepEqual(withRestKind(work.rest, 'walk'), { kind: 'walk', length: { kind: 'open' } });
  assert.match(blockSummary(work), /ג'וג עד לחיצה$/);
  assert.equal(blockSummary(blocks[2]!), 'הליכה עד לחיצה');
  const text = describeWorkout('intervals', blocks);
  assert.match(text, /עם ג'וג עד לחיצה על כפתור ההקפה בין החזרות/);
  assert.match(text, /הליכה עד לחיצה על כפתור ההקפה להתאוששות/);
  assert.doesNotMatch(text, /קטע פתוח/);
  // The athlete decides how long it lasts, so Daniels' "too little rest" never fires on it.
  const iReps = { ...work, reps: 10, length: meters(400), target: anchorTarget('I') };
  assert.deepEqual(blockWarnings([iReps]), []);
  assert.equal(blockWarnings([{ ...iReps, rest: { kind: 'jog' as const, length: { kind: 'time' as const, seconds: 30 } } }]).length, 1);
});

test('the recovery editor offers an open length next to time and distance, and hides the length chips when open', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { BlockBuilder } = await server.ssrLoadModule('/src/app/components/planning/BlockBuilder.tsx');
    const i18n = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
    i18n.setLang('he');
    const rest = (length: unknown) => [{ kind: 'rest', rest: { kind: 'jog', length } }];
    const render = (length: unknown) => renderToStaticMarkup(createElement(BlockBuilder, { blocks: rest(length), onChange: () => {}, code: 'X' }));
    const timed = render({ kind: 'time', seconds: 180 });
    assert.match(timed, /פתוח · הקפה/);
    assert.match(timed, /aria-checked="true"[^>]*>זמן</);
    const open = render({ kind: 'open' });
    assert.match(open, /aria-checked="true"[^>]*>פתוח · הקפה</);
    assert.doesNotMatch(open, />3′<|>180″</);
  } finally {
    await server.close();
  }
});

test('every length of the builder can be open: warm-up and cool-down end with the lap button too', async () => {
  setLang('he');
  // Owner 2026-11-28: wherever time or distance can be chosen, the lap button is a choice as well.
  const open = { kind: 'open' as const };
  const warmup = { ...newBlock('warmup'), length: open };
  const cooldown = { ...newBlock('cooldown'), length: open };
  const blocks = [warmup, newBlock('work'), cooldown];
  const steps = blocksToSteps(blocks);
  for (const type of ['warmup', 'cooldown']) {
    const step = steps.find((one) => one.stepType === type);
    assert.equal(step?.advancementType, 'lap_button_press');
    assert.equal(step?.durationValue, null);
  }
  assert.deepEqual(stepsToBlocks(steps), blocks);
  assert.match(blockSummary(warmup), /פתוח · הקפה/);
  const text = describeWorkout('intervals', blocks);
  assert.match(text, /מתחילים עם חימום קל עד לחיצה על כפתור ההקפה, ואחריו Strides/);
  assert.match(text, /ומסיימים עם שחרור עד לחיצה על כפתור ההקפה/);
  assert.doesNotMatch(text, /קטע פתוח/);

  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { BlockBuilder } = await server.ssrLoadModule('/src/app/components/planning/BlockBuilder.tsx');
    const i18n = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
    i18n.setLang('he');
    for (const kind of ['warmup', 'cooldown', 'work', 'ladder'] as const) {
      const html = renderToStaticMarkup(createElement(BlockBuilder, { blocks: [newBlock(kind)], onChange: () => {}, code: 'X' }));
      assert.match(html, /פתוח · הקפה/, kind);
    }
    const html = renderToStaticMarkup(createElement(BlockBuilder, { blocks: [warmup], onChange: () => {}, code: 'X' }));
    assert.match(html, /aria-checked="true"[^>]*>פתוח · הקפה</);
  } finally {
    await server.close();
  }
});

test('the warm-up ends with 4, 3 or 2 Strides, or none; each count saves, reads back and is named', async () => {
  setLang('he');
  // Owner 2026-11-28: choose 4, 3 or 2 Strides in the warm-up, with a comfortable pick.
  const warmup = newBlock('warmup') as WarmupBlock;
  assert.equal(warmupStrideReps(warmup), 4);
  for (const reps of [4, 3, 2] as const) {
    const block = withStrideReps(warmup, reps);
    const blocks = [block, newBlock('work'), newBlock('cooldown')];
    const steps = blocksToSteps(blocks);
    assert.equal(steps[1]?.stepType, 'repeat');
    assert.equal(steps[1]?.repeatCount, reps);
    assert.deepEqual(stepsToBlocks(steps), blocks);
    assert.match(blockSummary(block), new RegExp(`Strides ${reps}×100 מ'`));
    assert.match(describeWorkout('intervals', blocks), new RegExp(`שמסתיים ב-Strides ${reps}×100 מ'`));
  }
  // Four is the plain warm-up of before: no extra field, so stored workouts and their codes stay as they were.
  assert.deepEqual(withStrideReps(withStrideReps(warmup, 2), 4), warmup);
  const none = withStrideReps(withStrideReps(warmup, 3), 0);
  assert.deepEqual(none, { ...warmup, strides: false });
  assert.equal(blocksToSteps([none]).length, 1);

  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { BlockBuilder } = await server.ssrLoadModule('/src/app/components/planning/BlockBuilder.tsx');
    const i18n = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
    i18n.setLang('he');
    const html = renderToStaticMarkup(createElement(BlockBuilder, { blocks: [withStrideReps(warmup, 3)], onChange: () => {}, code: 'X' }));
    assert.match(html, /aria-checked="true"[^>]*>3×100 מ&#x27;</);
    assert.match(html, />4×100 מ&#x27;</);
    assert.match(html, />2×100 מ&#x27;</);
    assert.match(html, />ללא Strides</);
  } finally {
    await server.close();
  }
});

test('duplicate: a sequence is copied right after itself, steps and sets included; warm-up and cool-down are not', () => {
  const sequence = newBlock('ladder');
  const base = [newBlock('warmup'), sequence, newBlock('cooldown')];
  const copied = duplicateBlock(base, 1);
  assert.equal(copied.index, 2);
  assert.deepEqual(copied.blocks.map((block) => block.kind), ['warmup', 'ladder', 'ladder', 'cooldown']);
  assert.deepEqual(copied.blocks[2], sequence);
  assert.notEqual(copied.blocks[2], sequence);
  assert.ok(blocksToSteps(copied.blocks).length > blocksToSteps(base).length);
  assert.deepEqual(duplicateBlock(base, 0).blocks, base);
  assert.deepEqual(duplicateBlock(base, 2).blocks, base);
});
