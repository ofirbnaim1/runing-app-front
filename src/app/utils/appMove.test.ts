import assert from 'node:assert/strict';
import test from 'node:test';
import { appStateToReport, isNewAppHost, isOldAppHost, shouldShowOldDomainNotice } from './appMove.ts';

test('old-domain notice only on the old host, installed, not dismissed', () => {
  const base = { hostname: 'running-app1.pages.dev', installed: true, dismissed: false };
  assert.equal(shouldShowOldDomainNotice(base), true);
  assert.equal(shouldShowOldDomainNotice({ ...base, installed: false }), false);
  assert.equal(shouldShowOldDomainNotice({ ...base, dismissed: true }), false);
  assert.equal(shouldShowOldDomainNotice({ ...base, hostname: 'abc123.running-app1.pages.dev' }), false);
  assert.equal(shouldShowOldDomainNotice({ ...base, hostname: 'localhost' }), false);
  assert.equal(isOldAppHost('Running-App1.pages.dev'), true);
});

// Reported 2026-12-11: a brand-new athlete showed "not on the new address yet", because the app said nothing
// until it was installed with push on. It now reports each state, so the coach sees what is missing.
test('the app state is reported from the new host only, once per state', () => {
  const base = { hostname: 'coachofir.com', installed: true, permission: 'granted', subscribed: true, lastReported: null };
  assert.deepEqual(appStateToReport(base), { installed: true, pushOn: true, key: '11' });
  assert.deepEqual(appStateToReport({ ...base, hostname: 'www.coachofir.com' }), { installed: true, pushOn: true, key: '11' });
  assert.equal(appStateToReport({ ...base, hostname: 'running-app1.pages.dev' }), null);
  // A browser tab: on the new address, not installed.
  assert.deepEqual(appStateToReport({ ...base, installed: false, permission: 'default', subscribed: false }), { installed: false, pushOn: false, key: '00' });
  // Installed, notifications not on: no permission, or a permission without a subscription.
  assert.deepEqual(appStateToReport({ ...base, permission: 'default' }), { installed: true, pushOn: false, key: '10' });
  assert.deepEqual(appStateToReport({ ...base, subscribed: false }), { installed: true, pushOn: false, key: '10' });
  // The same state is not sent twice; a new one is.
  assert.equal(appStateToReport({ ...base, lastReported: '11' }), null);
  assert.deepEqual(appStateToReport({ ...base, lastReported: '10' }), { installed: true, pushOn: true, key: '11' });
  assert.equal(isNewAppHost('preview.coachofir.com'), false);
});
