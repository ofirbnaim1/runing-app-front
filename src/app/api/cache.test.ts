import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApiCache, familiesChangedBy, FRESH_MS, pathOf, requestKey, resourceFamily, STALE_MS } from './cache.ts';

function clock(start = 1_000) {
  let now = start;
  return { now: () => now, advance: (ms: number) => { now += ms; } };
}

function counter<T>(values: T[]) {
  let calls = 0;
  const fetcher = () => {
    const value = values[Math.min(calls, values.length - 1)];
    calls += 1;
    return Promise.resolve(value);
  };
  return { fetcher, calls: () => calls };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test('a fresh entry is served from memory without a request', async () => {
  const time = clock();
  const cache = createApiCache({ now: time.now });
  const source = counter(['first', 'second']);

  assert.equal(await cache.get('token-a', '/api/coach/roster', source.fetcher), 'first');
  time.advance(FRESH_MS - 1);
  assert.equal(await cache.get('token-a', '/api/coach/roster', source.fetcher), 'first');
  assert.equal(source.calls(), 1);
});

test('a stale entry is returned at once and refreshed in the background', async () => {
  const time = clock();
  const cache = createApiCache({ now: time.now });
  const source = counter(['first', 'second']);

  await cache.get('token-a', '/api/dashboard/home', source.fetcher);
  time.advance(FRESH_MS + 1);
  assert.equal(await cache.get('token-a', '/api/dashboard/home', source.fetcher), 'first');
  assert.equal(source.calls(), 2);
  await flush();
  assert.equal(await cache.get('token-a', '/api/dashboard/home', source.fetcher), 'second');
  assert.equal(source.calls(), 2);
});

test('an entry older than the stale window is fetched again before answering', async () => {
  const time = clock();
  const cache = createApiCache({ now: time.now });
  const source = counter(['first', 'second']);

  await cache.get('token-a', '/api/workouts', source.fetcher);
  time.advance(STALE_MS);
  assert.equal(await cache.get('token-a', '/api/workouts', source.fetcher), 'second');
});

test('never serves one user the data of another', async () => {
  const cache = createApiCache({ now: clock().now });
  const alice = counter(['alice-data']);
  const bob = counter(['bob-data']);

  assert.equal(await cache.get('token-alice', '/api/athlete/workouts', alice.fetcher), 'alice-data');
  assert.equal(await cache.get('token-bob', '/api/athlete/workouts', bob.fetcher), 'bob-data');
  assert.equal(bob.calls(), 1);
  // Switching user dropped everything: Alice signing back in fetches again.
  assert.equal(cache.size(), 1);
  assert.equal(await cache.get('token-alice', '/api/athlete/workouts', alice.fetcher), 'alice-data');
  assert.equal(alice.calls(), 2);
});

test('a request that was in flight for the previous user is not stored for the next one', async () => {
  const cache = createApiCache({ now: clock().now });
  const slow = deferred<string>();

  const aliceRead = cache.get('token-alice', '/api/coach/roster', () => slow.promise);
  const bob = counter(['bob-roster']);
  assert.equal(await cache.get('token-bob', '/api/coach/roster', bob.fetcher), 'bob-roster');
  slow.resolve('alice-roster');
  assert.equal(await aliceRead, 'alice-roster');
  assert.equal(await cache.get('token-bob', '/api/coach/roster', bob.fetcher), 'bob-roster');
  assert.equal(bob.calls(), 1);
});

test('without a user nothing is cached', async () => {
  const cache = createApiCache({ now: clock().now });
  const source = counter(['a', 'b']);

  await cache.get('', '/api/dashboard/home', source.fetcher);
  assert.equal(await cache.get('  ', '/api/dashboard/home', source.fetcher), 'b');
  assert.equal(cache.size(), 0);
});

test('concurrent calls share one request, and errors are not cached', async () => {
  const cache = createApiCache({ now: clock().now });
  let calls = 0;
  const failing = () => { calls += 1; return Promise.reject(new Error('down')); };

  const [first, second] = await Promise.allSettled([
    cache.get('token-a', '/api/coach/roster', failing),
    cache.get('token-a', '/api/coach/roster', failing),
  ]);
  assert.equal(first.status, 'rejected');
  assert.equal(second.status, 'rejected');
  assert.equal(calls, 1);
  assert.equal(await cache.get('token-a', '/api/coach/roster', () => Promise.resolve('back')), 'back');
});

test('a mutation drops its family, and a planning change also drops run data', async () => {
  const cache = createApiCache({ now: clock().now });
  await cache.get('t', '/api/coach/roster', () => Promise.resolve('roster'));
  await cache.get('t', '/api/workouts?athleteEmail=a', () => Promise.resolve('runs'));

  cache.noteMutation('put', '/api/workouts/123/feedback');
  assert.equal(cache.size(), 1);
  assert.equal(await cache.get('t', '/api/coach/roster', () => Promise.resolve('new')), 'roster');

  await cache.get('t', '/api/workouts?athleteEmail=a', () => Promise.resolve('runs'));
  cache.noteMutation('post', '/api/coach/assignments/copy-week');
  assert.equal(cache.size(), 0);
});

test('read-only POSTs and GETs never invalidate; unknown mutations drop everything', async () => {
  const cache = createApiCache({ now: clock().now });
  await cache.get('t', '/api/coach/roster', () => Promise.resolve('roster'));

  cache.noteMutation('get', '/api/coach/athletes');
  cache.noteMutation('post', '/api/comparisons/weekly');
  cache.noteMutation('post', '/api/coach/workout-templates/t1/assignment-preview');
  assert.equal(cache.size(), 1);

  cache.noteMutation('post', '/api/session/logout');
  assert.equal(cache.size(), 0);
});

test('a GET in flight during a mutation is returned but not stored', async () => {
  const cache = createApiCache({ now: clock().now });
  const slow = deferred<string>();

  const read = cache.get('t', '/api/coach/workout-templates', () => slow.promise);
  cache.noteMutation('post', '/api/coach/workout-templates');
  slow.resolve('before-the-change');
  assert.equal(await read, 'before-the-change');
  assert.equal(await cache.get('t', '/api/coach/workout-templates', () => Promise.resolve('after')), 'after');
});

test('clear drops everything (sign-out)', async () => {
  const cache = createApiCache({ now: clock().now });
  await cache.get('t', '/api/dashboard/home', () => Promise.resolve('home'));
  cache.clear();
  assert.equal(cache.size(), 0);
});

test('keys ignore param order and empty params; families come from the path', () => {
  assert.equal(requestKey('/api/coach/roster', { weekStart: '2026-10-11', groupId: 'g1' }), requestKey('/api/coach/roster?groupId=g1', { weekStart: '2026-10-11', extra: undefined }));
  assert.notEqual(requestKey('/api/coach/roster', { weekStart: '2026-10-11' }), requestKey('/api/coach/roster', { weekStart: '2026-10-18' }));
  assert.equal(requestKey('/api/dashboard/home'), '/api/dashboard/home');
  assert.equal(pathOf('https://api.example.com/api/workouts/?x=1'), '/api/workouts');
  assert.equal(resourceFamily('/api/coach/athletes/a1/fitness'), 'planning');
  assert.equal(resourceFamily('/api/weekly-running-target/coach/athletes/a1'), 'planning');
  assert.equal(resourceFamily('/api/weekly-running-target'), 'runs');
  assert.equal(resourceFamily('/api/athlete/fitness'), 'runs');
  assert.equal(resourceFamily('/api/coachy'), null);
  assert.deepEqual(familiesChangedBy('delete', '/api/profile/image'), ['runs']);
  assert.deepEqual(familiesChangedBy('put', '/api/coach/assignments/a1/activity'), ['planning', 'runs']);
  assert.equal(familiesChangedBy('post', '/api/auth/login'), 'all');
});

test('the client wires the cache into the hot read paths without changing their signatures', () => {
  const client = readFileSync('src/app/api/client.ts', 'utf8');
  const runcompare = readFileSync('src/app/api/runcompare.ts', 'utf8');
  const coach = readFileSync('src/app/api/coach.ts', 'utf8');
  assert.match(client, /apiCache\.get<T>\(getAccessToken\(\), requestKey\(url, config\?\.params\)/);
  assert.match(client, /apiCache\.noteMutation\(config\.method \?\? 'get', config\.url \?\? ''\)/);
  assert.match(client, /if \(endsSession\(error\)\) apiCache\.clear\(\);/);
  assert.match(runcompare, /export async function fetchHomeDashboard\(athleteEmail: string, range: DashboardRange\) \{\s*const response = await cachedGet<HomeDashboardDto>/);
  assert.match(runcompare, /cachedGet<AthleteWorkoutListResponseDto>\('\/api\/athlete\/workouts'/);
  assert.match(runcompare, /cachedGet<WorkoutSearchResponseDto>\('\/api\/workouts'/);
  assert.match(coach, /cachedGet<CoachRosterResponse>\('\/api\/coach\/roster'/);
  assert.match(coach, /cachedGet<ListResponse<WorkoutTemplate>>\('\/api\/coach\/workout-templates'/);
  assert.match(coach, /cachedGet<AthleteWeeklySummaryResponse>\(/);
});
