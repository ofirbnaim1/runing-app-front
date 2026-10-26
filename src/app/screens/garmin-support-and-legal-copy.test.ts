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

test('Terms and Privacy link to the in-app legal pages', () => {
  const connectGarmin = read('src/app/screens/ConnectGarmin.tsx');
  const footer = read('src/app/components/auth/AuthFooterLinks.tsx');

  assert.match(footer, /<Link key="terms" to="\/terms" className="g-link inline-flex min-h-11 items-center">\{t\('Terms of Service'\)\}<\/Link>/);
  assert.match(footer, /<Link key="privacy" to="\/privacy" className="g-link inline-flex min-h-11 items-center">\{t\('Privacy Policy'\)\}<\/Link>/);
  assert.match(connectGarmin, /footerLead=\{t\('By connecting, you agree to the'\)\}/);
  assert.equal(connectGarmin.includes('VITE_TERMS_URL'), false);
  assert.equal(connectGarmin.includes('href="#"'), false);
});
