import assert from 'node:assert/strict';
import test from 'node:test';
import { isNewAppHost, isOldAppHost, shouldReportAppMoved, shouldShowOldDomainNotice } from './appMove.ts';

test('old-domain notice only on the old host, installed, not dismissed', () => {
  const base = { hostname: 'running-app1.pages.dev', installed: true, dismissed: false };
  assert.equal(shouldShowOldDomainNotice(base), true);
  assert.equal(shouldShowOldDomainNotice({ ...base, installed: false }), false);
  assert.equal(shouldShowOldDomainNotice({ ...base, dismissed: true }), false);
  assert.equal(shouldShowOldDomainNotice({ ...base, hostname: 'abc123.running-app1.pages.dev' }), false);
  assert.equal(shouldShowOldDomainNotice({ ...base, hostname: 'localhost' }), false);
  assert.equal(isOldAppHost('Running-App1.pages.dev'), true);
});

test('app-moved report needs the new host, install, granted permission, a subscription and no earlier report', () => {
  const base = { hostname: 'coachofir.com', installed: true, permission: 'granted', subscribed: true, alreadyReported: false };
  assert.equal(shouldReportAppMoved(base), true);
  assert.equal(shouldReportAppMoved({ ...base, hostname: 'www.coachofir.com' }), true);
  assert.equal(shouldReportAppMoved({ ...base, hostname: 'running-app1.pages.dev' }), false);
  assert.equal(shouldReportAppMoved({ ...base, installed: false }), false);
  assert.equal(shouldReportAppMoved({ ...base, permission: 'default' }), false);
  assert.equal(shouldReportAppMoved({ ...base, subscribed: false }), false);
  assert.equal(shouldReportAppMoved({ ...base, alreadyReported: true }), false);
  assert.equal(isNewAppHost('preview.coachofir.com'), false);
});
