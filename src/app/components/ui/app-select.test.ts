import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('AppSelect: closed trigger is a combobox in the g-input style, with the selected label and a hidden form input', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const mod = await server.ssrLoadModule('/src/app/components/ui/app-select.tsx');
    const options = [
      { value: 'a', label: 'Alpha' },
      { value: 'b', label: 'Beta', disabled: true },
    ];
    const markup = renderToStaticMarkup(
      createElement(mod.AppSelect, { value: 'a', onChange: () => {}, options, name: 'letter', 'aria-label': 'Letter' }),
    );
    assert.match(markup, /role="combobox"/);
    assert.match(markup, /aria-haspopup="listbox"/);
    assert.match(markup, /aria-expanded="false"/);
    assert.match(markup, /aria-label="Letter"/);
    assert.match(markup, /class="g-input /);
    assert.match(markup, />Alpha</);
    assert.match(markup, /<input type="hidden" name="letter" value="a"\/>/);
    // Closed: the list is not rendered.
    assert.doesNotMatch(markup, /role="option"|cmdk/);

    const empty = renderToStaticMarkup(createElement(mod.AppSelect, { value: '', onChange: () => {}, options, placeholder: 'Pick' }));
    assert.match(empty, />Pick</);
    assert.match(empty, /text-g-muted/);
  } finally {
    await server.close();
  }
});

test('AppSelect: native-style option children become options (groups, fragments, arrays, disabled)', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const mod = await server.ssrLoadModule('/src/app/components/ui/app-select.tsx');
    const h = createElement;
    const converted = mod.optionsFromChildren([
      h('option', { key: 'none', value: '' }, 'None'),
      [1, 2].map((n) => h('option', { key: n, value: n }, `Week ${n}`)),
      false,
      h('optgroup', { key: 'g', label: 'Group' }, h('option', { value: 'x', disabled: true }, 'X')),
    ]);
    assert.deepEqual(
      converted.map((o: { value: string; label: string; disabled?: boolean; group?: string }) => [o.value, o.label, !!o.disabled, o.group ?? null]),
      [['', 'None', false, null], ['1', 'Week 1', false, null], ['2', 'Week 2', false, null], ['x', 'X', true, 'Group']],
    );
  } finally {
    await server.close();
  }
});

test('AppSelect: search shows above 8 options and normalises Hebrew (niqqud, case, spaces)', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const mod = await server.ssrLoadModule('/src/app/components/ui/app-select.tsx');
    assert.equal(mod.shouldShowSearch(8), false);
    assert.equal(mod.shouldShowSearch(9), true);
    assert.equal(mod.shouldShowSearch(3, true), true);
    assert.equal(mod.shouldShowSearch(30, false), false);
    assert.equal(mod.normalizeSearchText('  שָׁלוֹם  Abc '), 'שלום abc');
    const opts = [
      { value: '1', label: 'שָׁלוֹם' },
      { value: '2', label: 'Noa Cohen' },
    ];
    assert.deepEqual(mod.filterOptions(opts, 'שלום').map((o: { value: string }) => o.value), ['1']);
    assert.deepEqual(mod.filterOptions(opts, ' NOA').map((o: { value: string }) => o.value), ['2']);
    assert.equal(mod.filterOptions(opts, '').length, 2);
    assert.equal(mod.filterOptions(opts, 'zzz').length, 0);
  } finally {
    await server.close();
  }
});

test('AppSelect source: rtl popover and sheet, 40px/48px rows, 85dvh sheet with safe-area, desktop query', () => {
  const src = readFileSync('src/app/components/ui/app-select.tsx', 'utf8');
  assert.match(src, /@radix-ui\/react-popover/);
  assert.match(src, /from "cmdk"/);
  assert.match(src, /from "vaul"/);
  assert.match(src, /\(min-width: 768px\) and \(pointer: fine\)/);
  assert.equal((src.match(/dir="rtl"/g) || []).length >= 3, true);
  assert.match(src, /rowClass="h-10"/);
  assert.match(src, /rowClass="h-12"/);
  assert.match(src, /maxHeight: "85dvh"/);
  assert.match(src, /env\(safe-area-inset-bottom\)/);
  assert.match(src, /role="combobox"/);
  assert.match(src, /aria-expanded/);
  assert.match(src, /aria-controls/);
});
