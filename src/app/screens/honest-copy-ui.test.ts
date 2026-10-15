import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

function read(relativePath: string) {
  return readFileSync(resolve(repoRoot, relativePath), 'utf8');
}

function withoutImports(source: string) {
  return source.split(/\r?\n/).filter((line) => !/^\s*import\s/.test(line)).join('\n');
}

test('the sign-in page makes no AI claims', () => {
  const login = read('src/app/screens/Login.tsx');

  assert.doesNotMatch(withoutImports(login), /AI-Powered|intelligent insights|\bAI\b/i);
  assert.match(login, /Planned vs actual/);
});

test('Home shows the dashboard insight only through the plain one-sentence filter', () => {
  const home = read('src/app/screens/Home.tsx');

  // utils/homeInsight keeps the first factual sentence and drops filler and the pre-run placeholder.
  assert.match(home, /const insightText = buildHomeInsight\(dashboard\.insight\);/);
  assert.doesNotMatch(home, /insight\.headline|insight\.body/);
});

test('Garmin connection screens use plain user language', () => {
  const technicalTerms = /backend|endpoint|frontend|\bAPI\b|source of truth|access token|connection record|athlete context|authorization flow/i;
  for (const screen of ['GarminError', 'GarminLoading', 'GarminSuccess', 'ConnectGarmin']) {
    assert.doesNotMatch(withoutImports(read(`src/app/screens/${screen}.tsx`)), technicalTerms, `${screen} shows technical copy`);
  }
});

test('Garmin error screen never renders raw backend or URL-supplied messages', () => {
  const garminError = read('src/app/screens/GarminError.tsx');

  assert.doesNotMatch(garminError, /status\.errorMessage/);
  assert.doesNotMatch(garminError, /searchParams\.get\('message'\)/);
});

test('the shared network error message is written for users', () => {
  const client = read('src/app/api/client.ts');

  assert.match(client, /export const NETWORK_ERROR_MESSAGE = `Could not reach \$\{APP_NAME\}\. Check your internet connection and try again\.`/);
  assert.doesNotMatch(client, /Check API URL/);
});
