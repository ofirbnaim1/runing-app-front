import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

function read(relativePath: string) {
  return readFileSync(resolve(repoRoot, relativePath), 'utf8');
}

test('Garmin error screen has no dead "Contact support" button', () => {
  const garminError = read('src/app/screens/GarminError.tsx');

  assert.equal(/Contact support/i.test(garminError.replace(/\{\/\*[\s\S]*?\*\/\}/g, '')), false);
});

test('Terms and Privacy only become links when their URLs are configured', () => {
  const connectGarmin = read('src/app/screens/ConnectGarmin.tsx');

  assert.ok(connectGarmin.includes('import.meta.env.VITE_TERMS_URL'));
  assert.ok(connectGarmin.includes('import.meta.env.VITE_PRIVACY_URL'));
  assert.ok(connectGarmin.includes("termsOfServiceUrl ? ("));
  assert.ok(connectGarmin.includes("privacyPolicyUrl ? ("));
  assert.equal(connectGarmin.includes('href="#"'), false);
});
