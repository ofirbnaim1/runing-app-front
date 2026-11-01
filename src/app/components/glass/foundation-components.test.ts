import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { getStatusChipSpec, getWorkoutRowName, shouldShowRowChip } from './status-chip.ts';
import { clearPageTitle, getPageTitle, setPageTitle } from '../shell/pageTitle.ts';

test('status chip: five statuses, colours only from statusTone', () => {
  assert.equal(getStatusChipSpec('completed').label, 'Done');
  assert.equal(getStatusChipSpec('completed').badgeClass, 'g-badge-good');
  // A tag says only done or not done: a partial run is tagged Done.
  assert.equal(getStatusChipSpec('partial').badgeClass, 'g-badge-good');
  assert.equal(getStatusChipSpec('partial').label, 'Done');
  assert.equal(getStatusChipSpec('missed').badgeClass, 'g-badge-bad');
  assert.equal(getStatusChipSpec('planned').badgeClass, 'g-badge-planned');
  assert.equal(getStatusChipSpec('unplanned').badgeClass, 'g-badge-neutral');
  assert.equal(getStatusChipSpec('unplanned').label, 'Unplanned');
});

test('workout row: an unnamed unscheduled run says "Unplanned" once; a named run keeps its name and one chip', () => {
  assert.equal(getWorkoutRowName('', 'unplanned'), 'Unplanned');
  assert.equal(getWorkoutRowName('  ', 'unplanned'), 'Unplanned');
  assert.equal(shouldShowRowChip('', 'unplanned'), false);
  assert.equal(getWorkoutRowName('Hills 6x400', 'unplanned'), 'Hills 6x400');
  assert.equal(shouldShowRowChip('Hills 6x400', 'unplanned'), true);
  assert.equal(shouldShowRowChip(null, 'completed'), true);
});

test('page title store publishes and clears only its own title', () => {
  setPageTitle('Athletes');
  assert.equal(getPageTitle(), 'Athletes');
  setPageTitle('Library');
  clearPageTitle('Athletes');
  assert.equal(getPageTitle(), 'Library');
  clearPageTitle('Library');
  assert.equal(getPageTitle(), '');
});

test('foundation components render', async () => {
  // Vite owns react-router here, so MemoryRouter and the components' Link share one context.
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', ssr: { noExternal: ['react-router'] } });
  try {
    const glass = await server.ssrLoadModule('/src/app/components/glass/index.ts');
    const topBar = await server.ssrLoadModule('/src/app/components/shell/CoachTopBar.tsx');
    const { MemoryRouter } = await server.ssrLoadModule('react-router');
    const render = (component: unknown, props: Record<string, unknown>) =>
      renderToStaticMarkup(createElement(MemoryRouter, null, createElement(component as never, props as never)));

    const chip = render(glass.StatusChip, { status: 'partial' });
    // A tag says only done or not done: a partial run is tagged Done.
    assert.match(chip, /g-badge g-badge-good/);
    assert.match(chip, />Done</);

    const unnamed = render(glass.WorkoutRow, { status: 'unplanned', distanceText: '8.2 km', paceText: '5:52' });
    assert.match(unnamed, /g-workout-row-name">Unplanned</);
    assert.doesNotMatch(unnamed, /g-badge/);
    const link = render(glass.WorkoutRow, { status: 'completed', name: 'Tempo', to: '/workout/1' });
    assert.match(link, /<a [^>]*class="g-workout-row"[^>]*href="\/workout\/1"|<a [^>]*href="\/workout\/1"[^>]*class="g-workout-row"/);
    assert.match(link, /g-badge-good/);

    const nav = render(glass.DateNavigator, { label: 'Oct 12-18', onPrev() {}, onNext() {}, onToday() {} });
    assert.match(nav, /data-glass="date-navigator"/);
    assert.match(nav, /aria-label="Previous"/);
    assert.match(nav, /aria-label="Next"/);
    assert.match(nav, />Today</);
    assert.doesNotMatch(render(glass.DateNavigator, { label: 'x', onPrev() {}, onNext() {}, onToday() {}, isCurrent: true }), />Today</);

    const bar = render(topBar.CoachTopBar, { name: 'Dana Levi', fallbackTitle: 'Coach' });
    assert.match(bar, /data-variant="coach"/);
    assert.match(bar, />Coach</);
    // Messages have their own button: the top bar is the title and the avatar only.
    assert.doesNotMatch(bar, /coach-inbox-link|g-count-badge/);
  } finally {
    await server.close();
  }
});

// Type scale guard (docs/ui-conventions.md 5.3): no text under 12px anywhere.
function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx$/.test(name)) out.push(full);
  }
  return out;
}

test('no text-[Npx] below 14px survives in markup (use the t-* tokens) and no font-size under 12px in CSS', () => {
  const offenders: string[] = [];
  for (const file of sourceFiles('src')) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/(?<![\w-])text-\[(\d+(?:\.\d+)?)px\]/g)) {
      if (Number(m[1]) < 14) offenders.push(`${file}: ${m[0]}`);
    }
  }
  assert.deepEqual(offenders, []);

  const css = readFileSync('src/styles/glass.css', 'utf8');
  const small: string[] = [];
  for (const m of css.matchAll(/font(?:-size)?:\s*(?:\d{3}\s+)?(\d+(?:\.\d+)?)px/g)) {
    if (Number(m[1]) < 12) small.push(m[0]);
  }
  assert.deepEqual(small, []);
});

test('type tokens: mobile keeps the current sizes, 1024+ and 1600+ grow, controls read the tokens', () => {
  const css = readFileSync('src/styles/glass.css', 'utf8');
  assert.match(css, /:root \{\s*--t-caption: 12px;\s*--t-small: 13px;/);
  assert.match(css, /@media \(min-width: 1024px\) \{\s*:root \{\s*--t-caption: 13px;[\s\S]*?--t-btn: 15px;[\s\S]*?--t-body: 16px;/);
  assert.match(css, /@media \(min-width: 1600px\) \{\s*:root \{\s*--t-caption: 14px;[\s\S]*?--t-body: 17px;/);
  assert.match(css, /\.g-btn \{[\s\S]*?font: 600 var\(--t-btn\)/);
  assert.match(css, /\.g-badge \{[\s\S]*?font-size: var\(--t-caption\)/);
  assert.match(css, /\.g-table td \{[\s\S]*?font-size: var\(--t-cell\)/);
});

test('one sheet: the dialog and the bottom sheet share the g-sheet skin; phones get a bottom sheet', () => {
  const dialog = readFileSync('src/app/components/ui/dialog.tsx', 'utf8');
  const sheet = readFileSync('src/app/components/ui/bottom-sheet.tsx', 'utf8');
  assert.match(dialog, /"g-sheet /);
  assert.match(dialog, /max-sm:bottom-0/);
  assert.match(sheet, /from "vaul"/);
  assert.match(sheet, /g-sheet/);
  assert.match(sheet, /85dvh/);
  assert.match(sheet, /safe-area-inset-bottom/);
});

// 2026-10-31 owner bug (Add-goal sheet): a flick at the top of the body threw the person out, and vaul's pointer
// capture on every tap made buttons feel dead. Only the handle drags a sheet closed; a tap on it does nothing.
test('a phone sheet closes by its handle, never by a drag on the form', () => {
  const sheet = readFileSync('src/app/components/ui/bottom-sheet.tsx', 'utf8');
  const css = readFileSync('src/styles/glass.css', 'utf8');
  assert.match(sheet, /<Drawer\.Root[^>]*\bhandleOnly\b/);
  assert.match(sheet, /<Drawer\.Handle[^>]*\bpreventCycle\b[^>]*className="g-sheet-handle"/);
  assert.doesNotMatch(sheet, /<div aria-hidden="true" className="g-sheet-handle" \/>/);
  assert.match(css, /\.g-sheet-handle\[data-vaul-handle\] \{[\s\S]*?opacity: 1;/);
});

// 2026-11-01 owner bug (Add-goal sheet, iPhone): after typing the name and closing the keyboard, ביטול and שמירה
// no longer responded. vaul's input repositioning had pinned a stale height/bottom on the sheet, so the buttons
// were drawn in one place and hit in another. No phone sheet lets vaul move it for the keyboard.
test('a phone sheet never lets vaul reposition it for the keyboard', () => {
  const sheet = readFileSync('src/app/components/ui/bottom-sheet.tsx', 'utf8');
  const select = readFileSync('src/app/components/ui/app-select.tsx', 'utf8');
  assert.match(sheet, /<Drawer\.Root[^>]*repositionInputs=\{false\}/);
  assert.match(select, /<Drawer\.Root[^>]*repositionInputs=\{false\}/);
});
