import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('body map renders both views, marks regions and exposes keyboard/aria only when interactive', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const map = await server.ssrLoadModule('/src/app/components/body/BodyMap.tsx');
    const field = await server.ssrLoadModule('/src/app/components/body/PainPointsField.tsx');
    const chips = await server.ssrLoadModule('/src/app/components/body/PainPointChips.tsx');
    const render = (component: unknown, props: Record<string, unknown>) => renderToStaticMarkup(createElement(component as never, props as never));

    const points = [{ region: 'knee_l', level: 2 }, { region: 'achilles_l', level: 1 }];

    // Read-only: both figures, the marked regions, no buttons, no tab stops.
    const readOnly = render(map.BodyMap, { points, size: 'sm' });
    assert.match(readOnly, /data-body-view="front"/);
    assert.match(readOnly, /data-body-view="back"/);
    assert.match(readOnly, /g-body-region is-on level-2[^"]*" data-region="knee_l"/);
    assert.match(readOnly, /g-body-region is-on level-1[^"]*" data-region="achilles_l"/);
    assert.doesNotMatch(readOnly, /role="button"|tabindex|role="radiogroup"/i);

    // Interactive: every region is a labelled button with aria-pressed; phones get Front/Back.
    const interactive = render(map.BodyMap, { points, onToggle: () => {} });
    assert.equal((interactive.match(/role="button"/g) || []).length, 44);
    assert.match(interactive, /aria-pressed="true" aria-label="Left knee"/);
    assert.match(interactive, /aria-pressed="false" aria-label="Right knee"/);
    assert.match(interactive, /role="radiogroup" aria-label="Body view"/);
    assert.match(interactive, /class="[^"]*sm:hidden[^"]*" data-glass="segmented"|class="g-seg[^"]*sm:hidden[^"]*"/);
    // The captions say whose side is whose: in the front view the athlete's right is on the screen left.
    assert.match(interactive, /dir="ltr"[^>]*><span>Athlete(&#x27;|')s right<\/span><span>Athlete(&#x27;|')s left<\/span>/);
    assert.match(interactive, /dir="ltr"[^>]*><span>Athlete(&#x27;|')s left<\/span><span>Athlete(&#x27;|')s right<\/span>/);

    // The field: chips with intensity and a remove button, the dropdown fallback, and the max-5 message.
    const form = render(field.PainPointsField, { points, onChange: () => {} });
    assert.equal((form.match(/data-testid="pain-point-chip"/g) || []).length, 2);
    assert.match(form, /aria-label="Remove Left knee"/);
    assert.match(form, /aria-label="Choose an area"/);
    assert.doesNotMatch(form, /<select/);
    assert.doesNotMatch(form, /data-testid="pain-points-max"/);
    const five = ['knee_l', 'knee_r', 'head', 'chest', 'calf_l'].map((region) => ({ region }));
    const full = render(field.PainPointsField, { points: five, onChange: () => {} });
    assert.match(full, /data-testid="pain-points-max"/);
    assert.doesNotMatch(full, /aria-label="Choose an area"/);

    // Chips-only version for small coach cards.
    const small = render(chips.PainPointChips, { points });
    assert.match(small, /Left knee · Moderate/);
    assert.match(small, /Left Achilles · Mild/);
    assert.equal(render(chips.PainPointChips, { points: [] }), '');
  } finally {
    await server.close();
  }
});
