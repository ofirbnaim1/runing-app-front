import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import type { AuthMeDto, GarminConnectionStatusDto } from './api/contracts';
import { finishGarminStatus, startGarminStatus } from './utils/bootGarminStatus.ts';

const provider = readFileSync(resolve(process.cwd(), 'src/app/session-provider.tsx'), 'utf8');

test('a session that must change its password makes no data calls besides auth/me', () => {
  // Every Garmin status read goes through the guarded boot helpers (refresh and login: start + finish each).
  const garminCalls = provider.match(/fetchGarminConnectionStatus\)/g) ?? [];
  const guardedGarminCalls = provider.match(/(startGarminStatus\(auth, resolveAuthenticatedEmail\(auth\)|finishGarminStatus\(earlyGarmin, enrichedAuth, resolvedEmail), fetchGarminConnectionStatus\)/g) ?? [];

  assert.equal(garminCalls.length, 4);
  assert.equal(guardedGarminCalls.length, 4);
  assert.doesNotMatch(provider, /fetchGarminConnectionStatus\(/);
  assert.match(provider, /if \(!auth\.isAuthenticated \|\| auth\.mustChangePassword \|\| isHealthDeclarationRequired\(auth\)\) \{\s*return normalizeAuthProfileImageUrl\(auth\);/);
});

const status = { connected: true } as unknown as GarminConnectionStatusDto;
const auth = (patch: Partial<AuthMeDto> = {}) => ({ mustChangePassword: false, ...patch }) as AuthMeDto;
const counting = () => {
  const emails: string[] = [];
  return { emails, fetch: async (email: string) => { emails.push(email); return status; } };
};

test('the boot never reads the Garmin status while a password change or a health declaration is required', async () => {
  for (const blocked of [auth({ mustChangePassword: true }), auth({ healthDeclaration: { required: true } } as Partial<AuthMeDto>)]) {
    const reads = counting();
    const early = startGarminStatus(blocked, 'a@example.com', reads.fetch);
    assert.equal(early, null);
    assert.equal(await finishGarminStatus(early, blocked, 'a@example.com', reads.fetch), null);
    assert.deepEqual(reads.emails, []);
  }
});

test('the Garmin status starts with the profile read and is read once', async () => {
  const reads = counting();
  const early = startGarminStatus(auth(), 'a@example.com', reads.fetch);
  assert.deepEqual(reads.emails, ['a@example.com']);

  assert.equal(await finishGarminStatus(early, auth(), 'a@example.com', reads.fetch), status);
  assert.deepEqual(reads.emails, ['a@example.com']);
});

test('a different final email reads the status again, and no email reads nothing', async () => {
  const reads = counting();
  const early = startGarminStatus(auth(), 'a@example.com', reads.fetch);
  await finishGarminStatus(early, auth(), 'b@example.com', reads.fetch);
  assert.deepEqual(reads.emails, ['a@example.com', 'b@example.com']);

  assert.equal(startGarminStatus(auth(), '', reads.fetch), null);
  assert.equal(await finishGarminStatus(null, auth(), '', reads.fetch), null);
});

test('an early failure reaches only the caller that awaits it', async () => {
  const early = startGarminStatus(auth(), 'a@example.com', () => Promise.reject(new Error('offline')));
  await new Promise((resolveTick) => setTimeout(resolveTick, 0));
  await assert.rejects(finishGarminStatus(early, auth(), 'a@example.com', async () => status), /offline/);
});
