import assert from 'node:assert/strict';
import test from 'node:test';
import { describeCoachAccessProblem } from './coachAccessCopy.ts';

test('each coach access problem gets plain words and a way out', () => {
  const noAccess = describeCoachAccessProblem({ canReadPlanning: false, clubId: 'c1' });
  assert.equal(noAccess.action.to, '/settings');
  assert.match(noAccess.description, /club owner/);

  const noClub = describeCoachAccessProblem({ canReadPlanning: true, clubId: ' ' });
  assert.equal(noClub.title, "You're not in a club yet");

  const notLoaded = describeCoachAccessProblem({ canReadPlanning: true, clubId: 'c1' });
  assert.equal(notLoaded.action.to, null);

  for (const copy of [noAccess, noClub, notLoaded]) {
    assert.doesNotMatch(`${copy.title} ${copy.description}`, /club context|Planning access|Contact support|backend|S3/i);
  }
});
