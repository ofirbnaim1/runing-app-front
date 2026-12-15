import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { resolveDeliveryStatusUi } from '../../utils/garminDelivery.ts';

const NOW = new Date(2026, 9, 15, 18, 0);

test('the Garmin delivery tile renders each state, and the action only when a handler is given', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { GarminDeliveryStatus } = await server.ssrLoadModule('/src/app/components/planning/GarminDeliveryStatus.tsx');
    const render = (props: Record<string, unknown>) => renderToStaticMarkup(createElement(GarminDeliveryStatus, props));

    const sent = resolveDeliveryStatusUi({ deliveryStatus: 'sent', sentAt: new Date(2026, 9, 13, 7, 12).toISOString() }, { now: NOW });
    const sentMarkup = render({ delivery: sent });
    assert.match(sentMarkup, /data-delivery-state="sent"/);
    assert.match(sentMarkup, /Sent to Garmin · Tue 07:12/);
    assert.doesNotMatch(sentMarkup, /next time it syncs/, "no second line for the athlete (owner 2026-12-15)");
    assert.doesNotMatch(sentMarkup, /<button/);

    const failed = resolveDeliveryStatusUi({ deliveryStatus: 'failed', lastDeliveryErrorCode: 'GARMIN_PERMISSION_MISSING' }, { now: NOW });
    const failedMarkup = render({ delivery: failed, onAction: () => {} });
    assert.match(failedMarkup, /data-delivery-state="failed"/);
    assert.match(failedMarkup, /Couldn(&#x27;|')t send to Garmin/);
    assert.match(failedMarkup, /<button type="button" class="g-btn[^"]*">Reconnect Garmin<\/button>/);
    assert.match(failedMarkup, /border-missed\/40/);

    // A coach view passes no handler: the athlete's action never shows.
    assert.doesNotMatch(render({ delivery: failed }), /<button/);

    const sending = resolveDeliveryStatusUi({ deliveryStatus: 'sending' }, { now: NOW });
    assert.match(render({ delivery: sending }), /animate-spin/);
  } finally {
    await server.close();
  }
});
