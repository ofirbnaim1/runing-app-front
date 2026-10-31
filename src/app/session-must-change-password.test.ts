import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import type { AuthMeDto, GarminConnectionStatusDto, MyProfileDto } from './api/contracts';
import { splitBootParts } from './utils/authBoot.ts';
import { finishGarminStatus, startGarminStatus } from './utils/bootGarminStatus.ts';

const provider = readFileSync(resolve(process.cwd(), 'src/app/session-provider.tsx'), 'utf8');

test('a session that must change its password makes no data calls besides auth/me', () => {
  // Every Garmin status read goes through the guarded boot helpers (refresh and login: start + finish each).
  const garminCalls = provider.match(/fetchGarminConnectionStatus(?:, bootGarmin)?\)/g) ?? [];
  const guardedGarminCalls = provider.match(/startGarminStatus\(auth, resolveAuthenticatedEmail\(auth\), fetchGarminConnectionStatus, bootGarmin\)|finishGarminStatus\(earlyGarmin, enrichedAuth, resolvedEmail, fetchGarminConnectionStatus\)/g) ?? [];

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

test('the opening auth/me carries the profile and the Garmin status, and the kept auth never holds them', () => {
  assert.equal(provider.match(/splitBootParts\(await fetchAuthMe\(\{ boot: true \}\)\)/g)?.length, 2);
  assert.equal(provider.match(/enrichAuthContext\(auth, bootProfile\)/g)?.length, 2);
  assert.match(provider, /const profile = included \?\? \(await fetchMyProfile\(\)\);/);

  const profile = { gender: 'female' } as MyProfileDto;
  const garmin = { email: 'a@example.com', status };
  const split = splitBootParts({ ...auth(), profile, garmin });
  assert.equal(split.profile, profile);
  assert.equal(split.garmin, garmin);
  assert.equal('profile' in split.auth || 'garmin' in split.auth, false);
  assert.deepEqual(splitBootParts(auth()), { auth: auth(), profile: null, garmin: null });
});

test('a Garmin status that came with auth/me is used for the same email only, and never while a gate is open', async () => {
  const included = { email: 'a@example.com', status };
  const reads = counting();

  const early = startGarminStatus(auth(), 'a@example.com', reads.fetch, included);
  assert.equal(await finishGarminStatus(early, auth(), 'a@example.com', reads.fetch), status);
  assert.deepEqual(reads.emails, []);

  startGarminStatus(auth(), 'b@example.com', reads.fetch, included);
  assert.deepEqual(reads.emails, ['b@example.com']);

  assert.equal(startGarminStatus(auth({ mustChangePassword: true }), 'a@example.com', reads.fetch, included), null);
});
