import assert from 'node:assert/strict';
import test from 'node:test';
import { AxiosError, type AxiosResponse } from 'axios';
import { createServer } from 'vite';
import { isAthleteGarminLinked } from '../utils/athleteDelete.ts';

function failure(status: number, data: unknown) {
  const error = new AxiosError('failed');
  error.response = { status, data, headers: {}, statusText: '', config: {} } as AxiosResponse;
  return error;
}

test('delete-athlete error codes map to Hebrew; plain-string and unknown bodies keep working', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  const { toApiError } = await server.ssrLoadModule('/src/app/api/client.ts');
  const { setLang } = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
  setLang('he');
  try {
    assert.equal(toApiError(failure(503, { errorCode: 'ATHLETE_DELETE_GARMIN_CLEANUP_FAILED', message: 'x' })).message, 'לא ניתן היה למחוק את נתוני Garmin של הספורטאי. נסו שוב.');
    assert.match(toApiError(failure(409, { errorCode: 'ATHLETE_DELETE_MULTIPLE_MEMBERSHIPS', message: 'x' })).message, /יותר ממועדון אחד/);
    assert.match(toApiError(failure(409, { errorCode: 'ATHLETE_DELETE_OTHER_CLUB' })).message, /מועדון אחר/);
    assert.equal(toApiError(failure(503, { errorCode: 'SOMETHING_ELSE', message: 'boom' })).message, 'משהו השתבש. אפשר לנסות שוב.');
    assert.equal(toApiError(failure(409, 'Athlete already exists')).message.length > 0, true);
    assert.equal(toApiError(failure(500, 'plain')).message, 'משהו השתבש. אפשר לנסות שוב.');
    // ASP.NET's empty NotFound(): the reason phrase in English never reaches the screen.
    const notFound = toApiError(failure(404, { title: 'Not Found', status: 404 })).message;
    assert.doesNotMatch(notFound, /Not Found/);
    assert.match(notFound, /[֐-׿]/);
    assert.match(toApiError(failure(404, { title: 'Athlete not found' })).message, /.+/);
  } finally {
    setLang('en');
    await server.close();
  }
});

test('the delete dialog warns about Garmin only for linked athletes', () => {
  assert.equal(isAthleteGarminLinked('connected'), true);
  assert.equal(isAthleteGarminLinked('needs_reconnect'), true);
  assert.equal(isAthleteGarminLinked('not_connected'), false);
  assert.equal(isAthleteGarminLinked(null), false);
});

test('the delete dialog source shows the Garmin warning text conditionally', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync('src/app/screens/PlanningAthletes.tsx', 'utf8');
  assert.match(source, /deleteTargetHasGarmin\s*\?\s*t\('This will permanently remove this athlete from the current club, disconnect their Garmin and delete their Garmin history\.'\)/);
});
