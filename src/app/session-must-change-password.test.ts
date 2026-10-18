import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const provider = readFileSync(resolve(process.cwd(), 'src/app/session-provider.tsx'), 'utf8');

test('a session that must change its password makes no data calls besides auth/me', () => {
  const garminCalls = provider.match(/fetchGarminConnectionStatus\(/g) ?? [];
  const guardedGarminCalls = provider.match(/if \(resolvedEmail && !enrichedAuth\.mustChangePassword && !isHealthDeclarationRequired\(enrichedAuth\)\) \{\s*const status = await fetchGarminConnectionStatus\(resolvedEmail\)(\.catch\(\(\) => null\))?;/g) ?? [];

  assert.equal(garminCalls.length, 2);
  assert.equal(guardedGarminCalls.length, 2);
  assert.match(provider, /if \(!auth\.isAuthenticated \|\| auth\.mustChangePassword \|\| isHealthDeclarationRequired\(auth\)\) \{\s*return normalizeAuthProfileImageUrl\(auth\);/);
});
