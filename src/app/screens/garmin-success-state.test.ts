import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('GarminSuccess declares the first-sync timer state it reads', () => {
  const source = readFileSync(new URL('./GarminSuccess.tsx', import.meta.url), 'utf8');
  assert.match(source, /const shownAt = useRef\(Date\.now\(\)\)/);
  assert.match(source, /const \[elapsedMs, setElapsedMs\] = useState\(0\)/);
});
