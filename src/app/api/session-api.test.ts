import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const api = readFileSync(resolve(process.cwd(), 'src/app/api/runcompare.ts'), 'utf8');

test('the frontend never calls the retired email-cookie login', () => {
  assert.doesNotMatch(api, /\/api\/session\/login/);
  assert.match(api, /'\/api\/session\/bootstrap'/);
  assert.match(api, /'\/api\/session\/logout'/);
});
