import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('the workout-permission warning renders the message, with Reconnect only when it has an action', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { GarminWorkoutPermissionWarning } = await server.ssrLoadModule('/src/app/components/GarminWorkoutPermissionWarning.tsx');
    const { GARMIN_WORKOUT_PERMISSION_WARNING } = await server.ssrLoadModule('/src/app/utils/garminConnectionUi.ts');
    const escaped = GARMIN_WORKOUT_PERMISSION_WARNING.replace(/'/g, '&#x27;');

    const withAction = renderToStaticMarkup(createElement(GarminWorkoutPermissionWarning, { onReconnect: () => {} }));
    assert.ok(withAction.includes(escaped));
    assert.match(withAction, /role="status"/);
    assert.match(withAction, /<button type="button" class="g-btn shrink-0">Reconnect Garmin<\/button>/);

    const withoutAction = renderToStaticMarkup(createElement(GarminWorkoutPermissionWarning, {}));
    assert.ok(withoutAction.includes(escaped));
    assert.doesNotMatch(withoutAction, /<button/);
  } finally {
    await server.close();
  }
});
