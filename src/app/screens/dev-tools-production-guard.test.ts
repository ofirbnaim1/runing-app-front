import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

function read(relativePath: string) {
  return readFileSync(resolve(repoRoot, relativePath), 'utf8');
}

test('DevTools is only reachable through a DEV-gated dynamic import', () => {
  const routes = read('src/app/routes.tsx');

  assert.equal(/import\s*\{\s*DevTools\s*\}\s*from/.test(routes), false, 'routes.tsx must not import DevTools statically');
  assert.match(routes, /const DevTools = import\.meta\.env\.DEV\s*\?\s*lazy\(\(\) => import\("\.\/screens\/DevTools"\)/);
  assert.equal(routes.includes('element: DevTools ?'), true);
  assert.equal(routes.includes(': <Navigate to="/" replace />'), true);
});

test('Welcome only renders the hidden Dev Tools link in development', () => {
  const welcome = read('src/app/screens/Welcome.tsx');

  assert.match(welcome, /\{import\.meta\.env\.DEV \? \(\s*<Link to="\/dev"/);
});

test('DevTools does not hardcode login credentials', () => {
  const devTools = read('src/app/screens/DevTools.tsx');

  assert.equal(/login\(\s*[^,)]*['"][^'"]*@[^'"]*['"]/.test(devTools), false, 'no hardcoded email in login()');
  assert.equal(/login\([^)]*,\s*['"]/.test(devTools), false, 'no hardcoded password literal in login()');
  assert.equal(devTools.includes('import.meta.env.VITE_DEV_LOGIN_PASSWORD'), true);
});
