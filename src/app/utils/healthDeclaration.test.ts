import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { AuthMeDto } from '../api/contracts';
import {
  DEVICE_ID_STORAGE_KEY,
  buildDeclarationRequest,
  declarationProblems,
  emptyDeclarationForm,
  getDeviceId,
  isHealthDeclarationRequired,
  isHealthDeclarationRequiredError,
  isOnForcedScreen,
  resolveGateRedirect,
  statusLabel,
  athleteStatusLabel,
  yesQuestions,
  stripDataUrlPrefix,
  withHealthDeclarationRequired,
} from './healthDeclaration.ts';
import { setLang } from '../i18n/i18n.ts';

const read = (path: string) => readFileSync(path, 'utf8');

const athlete = (extra: Partial<AuthMeDto> = {}) => ({ isAuthenticated: true, mustChangePassword: false, role: 'athlete', ...extra } as AuthMeDto);
const gate = (required: boolean) => ({ required, reason: required ? 'missing' : null, currentVersion: '1', status: required ? 'missing' : 'valid' }) as AuthMeDto['healthDeclaration'];

test('ProtectedRoute gate: a required declaration redirects every other path to /health-declaration', () => {
  const needs = athlete({ healthDeclaration: gate(true) });
  assert.equal(resolveGateRedirect(needs, '/'), '/health-declaration');
  assert.equal(resolveGateRedirect(needs, '/workouts'), '/health-declaration');
  assert.equal(resolveGateRedirect(needs, '/health-declaration'), null);
  // Not required (enforcement off, or already signed), and people without a gate (coaches), are never redirected.
  assert.equal(resolveGateRedirect(athlete({ healthDeclaration: gate(false) }), '/'), null);
  assert.equal(resolveGateRedirect(athlete(), '/'), null);
  assert.equal(resolveGateRedirect({ ...athlete(), role: 'coach', healthDeclaration: null }, '/planning'), null);
  assert.equal(resolveGateRedirect(null, '/'), null);
  // A temporary password comes first.
  const both = athlete({ mustChangePassword: true, healthDeclaration: gate(true) });
  assert.equal(resolveGateRedirect(both, '/'), '/change-password');
  assert.equal(resolveGateRedirect(both, '/health-declaration'), '/change-password');
  assert.equal(resolveGateRedirect(both, '/change-password'), null);
});

test('no bottom nav, side rail or top bar on the forced declaration screen', () => {
  const needs = athlete({ healthDeclaration: gate(true) });
  assert.equal(isOnForcedScreen(needs, '/health-declaration'), true);
  assert.equal(isOnForcedScreen(athlete({ healthDeclaration: gate(false) }), '/health-declaration'), false);
  assert.equal(isOnForcedScreen(needs, '/'), false);
  assert.equal(isOnForcedScreen(athlete({ mustChangePassword: true }), '/change-password'), true);

  const routes = read('src/app/routes.tsx');
  assert.match(routes, /path: HEALTH_DECLARATION_PATH,\s*element: <ProtectedRoute><HealthDeclaration \/><\/ProtectedRoute>/);
  assert.match(routes, /const gateRedirect = resolveGateRedirect\(authContext, location\.pathname\);\s*if \(gateRedirect\) \{\s*return <Navigate to=\{gateRedirect\} replace \/>;/);
  assert.match(routes, /<AppShell showBottomNav=\{!isForcedScreen\}>/);
});

test('HTTP 428 health_declaration_required is handled globally and closes the gate', () => {
  const blocked = { response: { status: 428, data: { code: 'health_declaration_required' } } };
  assert.equal(isHealthDeclarationRequiredError(blocked), true);
  assert.equal(isHealthDeclarationRequiredError({ response: { status: 428, data: { code: 'other' } } }), false);
  assert.equal(isHealthDeclarationRequiredError({ response: { status: 403, data: { code: 'health_declaration_required' } } }), false);
  // The backend body is a superset: flat code plus the error envelope. Either shape counts.
  assert.equal(isHealthDeclarationRequiredError({ response: { status: 428, data: { code: 'health_declaration_required', message: 'm', error: { code: 'health_declaration_required' } } } }), true);
  assert.equal(isHealthDeclarationRequiredError({ response: { status: 428, data: { error: { code: 'health_declaration_required' } } } }), true);
  assert.equal(isHealthDeclarationRequiredError(new Error('x')), false);
  assert.equal(isHealthDeclarationRequiredError(null), false);

  const after = withHealthDeclarationRequired(athlete({ healthDeclaration: gate(false) }));
  assert.equal(isHealthDeclarationRequired(after), true);
  assert.equal(resolveGateRedirect(after, '/calendar'), '/health-declaration');
  assert.equal(isHealthDeclarationRequired(withHealthDeclarationRequired(athlete())), true);

  const client = read('src/app/api/client.ts');
  assert.match(client, /if \(isHealthDeclarationRequiredError\(error\)\) \{\s*healthDeclarationRequiredHandler\?\.\(\);/);
  const provider = read('src/app/session-provider.tsx');
  assert.match(provider, /setHealthDeclarationRequiredHandler\(\(\) => \{\s*setAuthContext\(\(current\) => \(current \? withHealthDeclarationRequired\(current\) : current\)\);/);
});

test('deviceId is created once, persisted, and survives blocked storage', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const first = getDeviceId(storage);
  assert.ok(first.length >= 16);
  assert.equal(store.get(DEVICE_ID_STORAGE_KEY), first);
  assert.equal(getDeviceId(storage), first);
  store.set(DEVICE_ID_STORAGE_KEY, 'existing-device');
  assert.equal(getDeviceId(storage), 'existing-device');

  const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  const fallback = getDeviceId(throwing);
  assert.ok(fallback.length >= 16);
  assert.equal(getDeviceId(throwing), fallback);
  assert.ok(getDeviceId(null).length >= 16);
});

const text = {
  version: '1',
  isMinor: false,
  questions: [{ id: 'heart', textHe: 'a' }, { id: 'dizzy', textHe: 'b' }],
};

test('the form needs every answer, the consent, a name, a valid id and a signature; minors also need a guardian', () => {
  const form = emptyDeclarationForm();
  assert.deepEqual(declarationProblems(text, form, '2026-10-19'), ['answers', 'consent', 'name', 'nationalId', 'signature']);
  form.answers = { heart: false, dizzy: false };
  form.fullName = ' Dana Levi ';
  form.nationalId = '123456782';
  form.signaturePng = 'AAAA';
  form.consent = true;
  assert.deepEqual(declarationProblems(text, form, '2026-10-19'), []);

  const minor = { ...text, isMinor: true };
  assert.deepEqual(declarationProblems(minor, form, '2026-10-19'), ['guardian']);
  form.guardian = { name: 'Rina', phone: '050', relation: 'mother', signaturePng: 'BBBB' };
  assert.deepEqual(declarationProblems(minor, form, '2026-10-19'), []);

  const request = buildDeclarationRequest(minor, form, { deviceId: 'dev', clientRequestId: 'req', now: new Date('2026-10-18T08:00:00Z') });
  assert.deepEqual(request, {
    version: '1',
    answers: [{ id: 'heart', answer: false }, { id: 'dizzy', answer: false }],
    fullName: 'Dana Levi',
    nationalId: '123456782',
    signatureKind: 'drawn',
    signaturePng: 'AAAA',
    guardian: { name: 'Rina', phone: '050', relation: 'mother', signaturePng: 'BBBB' },
    deviceId: 'dev',
    clientRequestId: 'req',
    clientTimeIso: '2026-10-18T08:00:00.000Z',
  });
  assert.equal(stripDataUrlPrefix('data:image/png;base64,QUJD'), 'QUJD');
});

test('a "yes" answer asks for the certificate and its date, and sends them; "no" answers never send one', () => {
  const file = { contentBase64: 'QUJD', contentType: 'application/pdf' as const, fileName: 'c.pdf', sizeBytes: 3 };
  const form = emptyDeclarationForm();
  form.answers = { heart: false, dizzy: true };
  form.fullName = 'Dana Levi';
  form.nationalId = '123456782';
  form.signaturePng = 'AAAA';
  form.consent = true;
  assert.deepEqual(declarationProblems(text, form, '2026-10-19'), ['certificate', 'certificateDate']);
  form.certificate = { file, issuedOn: '2026-10-12' };
  assert.deepEqual(declarationProblems(text, form, '2026-10-19'), []);
  assert.deepEqual(buildDeclarationRequest(text, form, { deviceId: 'd', clientRequestId: 'r' }).medicalCertificate, {
    contentBase64: 'QUJD',
    contentType: 'application/pdf',
    fileName: 'c.pdf',
    issuedOn: '2026-10-12',
  });
  // Changing the answer back to "no": the file stays in the form but is neither required nor sent.
  form.answers = { heart: false, dizzy: false };
  assert.equal(buildDeclarationRequest(text, form, { deviceId: 'd', clientRequestId: 'r' }).medicalCertificate, undefined);
  assert.deepEqual(yesQuestions(text.questions, { heart: true, dizzy: false }).map((q) => q.id), ['heart']);
});

test('status labels are Hebrew for all five statuses; an unknown status reads as not filled in', () => {
  setLang('he');
  try {
    assert.equal(statusLabel('valid'), 'בתוקף');
    assert.equal(statusLabel('pending_review'), 'אישור רפואי לבדיקה');
    assert.equal(statusLabel('rejected'), 'נדרש אישור אחר');
    assert.equal(statusLabel('expired'), 'פג תוקף');
    assert.equal(statusLabel('missing'), 'לא מילא');
    assert.equal(statusLabel('whatever'), 'לא מילא');
    assert.equal(athleteStatusLabel('pending_review'), 'ממתין לאישור המאמן');
  } finally {
    setLang('en');
  }
});

test('the athlete screen has the questionnaire, the certificate step, the declaration, the details, the guardian and no brand name', () => {
  const screen = read('src/app/screens/HealthDeclaration.tsx');
  assert.match(screen, /data-testid="yes-no-choice"/);
  assert.match(screen, /data-testid="certificate-step"/);
  assert.match(screen, /data-testid="declaration-step"/);
  assert.match(screen, /data-testid="guardian-step"/);
  assert.match(screen, /data-testid="health-declaration-done"/);
  assert.match(screen, /data-testid="health-declaration-view"/);
  assert.match(screen, /<SignaturePad/);
  assert.match(screen, /type="checkbox"/);
  assert.match(screen, /type="file"/);
  assert.match(screen, /capture="environment"/);
  assert.match(screen, /getDeviceId\(\)/);
  assert.doesNotMatch(screen, /RunCompare|APP_NAME/);
  assert.doesNotMatch(screen, /<select/);
  // No default answer: the choice starts with neither side pressed.
  assert.doesNotMatch(screen, /answers: \{[^}]*: (true|false)/);
});
