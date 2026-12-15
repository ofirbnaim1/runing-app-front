import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const read = (path: string) => readFileSync(new URL(`../../../../${path}`, import.meta.url), 'utf8');

// 2026-11-03: the Library's one-row strip is the one workout chart before a run; the motif chart is drawn nowhere.
test('every planned-workout chart is the Library strip, never the motif chart', () => {
  const sites = [
    'src/app/screens/ScheduledWorkoutDetails.tsx',
    // Home's Today card drew its own folded motif chart until 2026-12-15 (owner: "one chart everywhere").
    'src/app/components/home/TodayCard.tsx',
    'src/app/components/coach-board/BoardChipPreview.tsx',
    'src/app/components/planning/FamilyCard.tsx',
    'src/app/components/planning/FamilyMatrixPane.tsx',
    'src/app/components/planning/LegacyPlannedSection.tsx',
    // The phone builder's summary drew its own 14px bars until 2026-12-15.
    'src/app/components/planning/PhoneWorkoutBuilder.tsx',
  ];
  for (const site of sites) {
    const source = read(site);
    assert.match(source, /<StructureStrip /, site);
    assert.doesNotMatch(source, /<(?:Workout|Steps)StructureBar\b/, site);
    assert.doesNotMatch(source, /layoutStructure|g-motif|g-step-fill/, site);
  }
  // 2026-12-15: the motif chart itself is deleted, so no screen can draw it again.
  const bar = read('src/app/components/planning/WorkoutStructureBar.tsx');
  assert.doesNotMatch(bar, /export function (?:Workout|Steps)StructureBar\b|g-step-fill|g-motif/);
  assert.doesNotMatch(read('src/styles/glass.css') + read('src/styles/library-families.css'), /\.g-motif|\.g-pb-motif|\.g-step-fill|\.g-structure-ruler|\.g-structure-block/);
  const summary = read('src/app/components/planning/WorkoutStructureBar.tsx');
  const panel = summary.slice(summary.indexOf('export function WorkoutSummaryPanel'));
  assert.match(panel.slice(0, panel.indexOf('\n}\n')), /<StructureStrip steps=\{steps\} \/>/);
  // A card that is a button keeps its bars out of the tab order.
  assert.match(read('src/app/components/planning/FamilyCard.tsx'), /<StructureStrip [^>]*\bstill\b/);
});

// The caption read "T@ק"מ 5×1.50": the count and the anchor sat in one left-to-right run around a Hebrew unit.
test('the strip caption reads 5×1.5K@T and uses the resolved pace of a scheduled step', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { StructureStrip, mainCaption } = await server.ssrLoadModule('/src/app/components/coach-board/StructureStrip.tsx');
    const step = (stepType: string, durationKind: string, durationValue: number, durationUnit: string, plannedNotes: string, extra = {}) => ({
      stepKey: `${stepType}${durationValue}`, stepType, advancementType: 'automatic', durationKind, durationValue, durationUnit, plannedNotes, repeatCount: null, children: [], ...extra,
    });
    const steps = [
      step('warmup', 'time', 20, 'minutes', 'vdot_easy'),
      { ...step('repeat', '', 0, '', ''), repeatCount: 5, children: [step('run', 'distance', 1.5, 'km', 'vdot_threshold', { resolvedPaceSecondsPerKm: 244 }), step('recover', 'time', 90, 'seconds', '')] },
      step('cooldown', 'time', 10, 'minutes', 'vdot_easy'),
    ];
    const caption = mainCaption(steps);
    const plain = caption.label.replace(/[\u2066-\u2069]/g, '');
    assert.doesNotMatch(plain, /1\.50/);
    assert.equal(plain, '5×1.5K@T');
    assert.match(caption.pace, /4:04/);
    const markup = renderToStaticMarkup(createElement(StructureStrip, { steps, still: true }));
    assert.match(markup, /data-testid="structure-strip"/);
    assert.doesNotMatch(markup, /data-tip=|tabindex/i);
    // 2026-12-15, the owner's Home card: a warm-up and a cool-down ended by the lap button have no length, and the
    // strip dropped their chapters; the chart showed the main part only. They keep a chapter, named without a length.
    const open = { advancementType: 'lap_button_press', durationValue: null, durationUnit: '' };
    const lapEnds = renderToStaticMarkup(createElement(StructureStrip, { steps: [{ ...steps[0], ...open }, steps[1], { ...steps[2], ...open }], still: true }));
    assert.equal((lapEnds.match(/class="g-ss-ch is-side/g) ?? []).length, 2, 'both open ends are drawn');
    assert.equal((lapEnds.match(/class="g-ss-easy"/g) ?? []).length, 2);
    assert.match(lapEnds, /<span class="g-ss-cap">Warm-up<\/span>/);
    assert.match(lapEnds, /<span class="g-ss-cap">Cool-down<\/span>/);
  } finally {
    await server.close();
  }
});
