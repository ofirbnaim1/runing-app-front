import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import {
  CERTIFICATE_MAX_BYTES,
  addMonthsToIsoDay,
  certificateDateError,
  certificateFileError,
  coachHealthDeclarationLink,
  countByHealthFilter,
  daysUntilIsoDay,
  decodedBase64Size,
  healthDeclarationErrorMessage,
  healthFilterOf,
  isRenewalDue,
  isValidNationalId,
  maskNationalId,
  matchesHealthFilter,
  nationalIdError,
  normalizeNationalId,
  oldestCertificateDate,
  readHealthDeclarationErrorCode,
  sortHealthRows,
} from './healthDeclaration.ts';
import { canMarkReasonHandled, buildInboxRows } from './coachInbox.ts';
import { getAttentionLink, getAttentionReasonInfo, getAttentionShortAction, getReasonUrgency } from './needsAttention.ts';

const read = (path: string) => readFileSync(path, 'utf8');

test('national id: 5 to 9 digits, zero-padded, Israeli check digit', () => {
  assert.equal(isValidNationalId('123456782'), true);
  assert.equal(isValidNationalId('123456789'), false);
  // Short ids are padded with zeros: 000000018 is valid, so 18 is.
  assert.equal(isValidNationalId('000000018'), true);
  assert.equal(isValidNationalId('18'), false, 'fewer than 5 digits');
  assert.equal(isValidNationalId('00018'), true);
  assert.equal(isValidNationalId('1234567890'), false, 'more than 9 digits');
  assert.equal(isValidNationalId('12345678a'), false);
  assert.equal(isValidNationalId(''), false);
  // Spaces and dashes people type are dropped.
  assert.equal(normalizeNationalId('123-456 782'), '123456782');
  assert.equal(isValidNationalId('123-456-782'), true);
  assert.equal(nationalIdError(''), 'required');
  assert.equal(nationalIdError('   '), 'required');
  assert.equal(nationalIdError('123456789'), 'invalid');
  assert.equal(nationalIdError('123456782'), null);
});

test('certificate date: not in the future, not older than 3 calendar months', () => {
  const today = '2026-10-19';
  assert.equal(oldestCertificateDate(today), '2026-07-19');
  assert.equal(certificateDateError('', today), 'required');
  assert.equal(certificateDateError('2026-13-40', today), 'invalid');
  assert.equal(certificateDateError('19.10.2026', today), 'invalid');
  assert.equal(certificateDateError('2026-10-20', today), 'future');
  assert.equal(certificateDateError('2026-10-19', today), null, 'today is fine');
  assert.equal(certificateDateError('2026-07-19', today), null, 'exactly 3 months ago is fine');
  assert.equal(certificateDateError('2026-07-18', today), 'too_old');
  assert.equal(certificateDateError('2025-01-01', today), 'too_old');
  // Month ends clamp: 3 months before 31 May is 28 February (2027 is not a leap year).
  assert.equal(addMonthsToIsoDay('2027-05-31', -3), '2027-02-28');
  assert.equal(addMonthsToIsoDay('2026-01-15', -3), '2025-10-15');
  assert.equal(addMonthsToIsoDay('2026-10-19', 24), '2028-10-19');
  assert.equal(addMonthsToIsoDay('nope', 1), null);
});

test('certificate file: JPEG, PNG or PDF up to 4 MB', () => {
  assert.equal(certificateFileError({ contentType: 'image/jpeg', sizeBytes: 1000 }), null);
  assert.equal(certificateFileError({ contentType: 'application/pdf', sizeBytes: CERTIFICATE_MAX_BYTES }), null);
  assert.equal(certificateFileError({ contentType: 'application/pdf', sizeBytes: CERTIFICATE_MAX_BYTES + 1 }), 'size');
  assert.equal(certificateFileError({ contentType: 'image/gif', sizeBytes: 10 }), 'type');
  assert.equal(certificateFileError({ contentType: 'text/html', sizeBytes: 10 }), 'type');
  assert.equal(decodedBase64Size('QUJD'), 3);
  assert.equal(decodedBase64Size('QUI='), 2);
  assert.equal(decodedBase64Size('QQ=='), 1);
});

test('status maps to the coach filter chips and the counts add up', () => {
  assert.equal(healthFilterOf('valid'), 'valid');
  assert.equal(healthFilterOf('pending_review'), 'review');
  assert.equal(healthFilterOf('rejected'), 'missing');
  assert.equal(healthFilterOf('missing'), 'missing');
  assert.equal(healthFilterOf('expired'), 'expired');
  assert.equal(healthFilterOf('something_new'), 'missing');
  assert.equal(matchesHealthFilter('pending_review', 'all'), true);
  assert.equal(matchesHealthFilter('pending_review', 'review'), true);
  assert.equal(matchesHealthFilter('pending_review', 'valid'), false);
  const rows = [{ status: 'valid' }, { status: 'valid' }, { status: 'pending_review' }, { status: 'missing' }, { status: 'rejected' }, { status: 'expired' }];
  assert.deepEqual(countByHealthFilter(rows), { all: 6, valid: 2, review: 1, missing: 2, expired: 1 });
});

test('rows needing the coach come first: certificate to review, sent back, not filled in, expired, valid', () => {
  const rows = [
    { athleteName: 'Dana', status: 'valid' },
    { athleteName: 'Ben', status: 'expired' },
    { athleteName: 'Avi', status: 'missing' },
    { athleteName: 'Eli', status: 'pending_review' },
    { athleteName: 'Cory', status: 'rejected' },
    { athleteName: 'Abe', status: 'valid' },
  ];
  assert.deepEqual(sortHealthRows(rows).map((row) => row.athleteName), ['Eli', 'Cory', 'Avi', 'Ben', 'Abe', 'Dana']);
});

test('the id is shown masked on the coach screen', () => {
  assert.equal(maskNationalId('5678'), '••••5678');
  assert.equal(maskNationalId('123456782'), '••••6782');
  assert.equal(maskNationalId(null), '');
});

test('renewal reminder: 30 days before the declaration ends, not before, not after', () => {
  const today = '2026-10-19';
  assert.equal(daysUntilIsoDay('2026-11-18', today), 30);
  assert.equal(daysUntilIsoDay('2026-10-18T00:00:00Z', today), -1);
  assert.equal(isRenewalDue({ status: 'valid', validUntil: '2026-11-18' }, today), true);
  assert.equal(isRenewalDue({ status: 'valid', validUntil: '2026-11-19' }, today), false, '31 days left');
  assert.equal(isRenewalDue({ status: 'valid', validUntil: '2026-10-19' }, today), true, 'ends today');
  assert.equal(isRenewalDue({ status: 'valid', validUntil: '2026-10-18' }, today), false, 'already ended: the gate takes over');
  assert.equal(isRenewalDue({ status: 'pending_review', validUntil: '2026-11-01' }, today), true);
  assert.equal(isRenewalDue({ status: 'expired', validUntil: '2026-11-01' }, today), false);
  assert.equal(isRenewalDue({ status: 'valid', validUntil: null }, today), false);
  assert.equal(isRenewalDue(null, today), false);
});

test('backend error codes map to Hebrew sentences', () => {
  setLang('he');
  try {
    const error = (code: string) => ({ response: { status: 400, data: { error: { code, message: 'x' } } } });
    assert.equal(readHealthDeclarationErrorCode(error('Invalid_National_Id')), 'invalid_national_id');
    assert.equal(readHealthDeclarationErrorCode({ response: { data: { code: 'national_id_required' } } }), 'national_id_required');
    assert.equal(readHealthDeclarationErrorCode(new Error('x')), '');
    assert.equal(healthDeclarationErrorMessage(error('national_id_required')), 'יש להקליד מספר תעודת זהות.');
    assert.equal(healthDeclarationErrorMessage(error('invalid_national_id')), 'מספר תעודת הזהות אינו תקין. בדקו את הספרות.');
    assert.equal(healthDeclarationErrorMessage(error('medical_certificate_required')), 'יש לצרף את האישור הרפואי כדי להמשיך.');
    assert.equal(healthDeclarationErrorMessage(error('invalid_medical_certificate')), 'לא ניתן לקרוא את קובץ האישור. צרפו תמונה או PDF עד 4 מגה.');
    assert.equal(healthDeclarationErrorMessage(error('medical_certificate_too_old')), 'האישור חייב להיות מ-3 החודשים האחרונים.');
    assert.equal(healthDeclarationErrorMessage(error('something_else')), null);
  } finally {
    setLang('en');
  }
});

test('inbox: a health declaration to approve links to the coach screen with the athlete, and has no "mark handled"', () => {
  setLang('he');
  try {
    const info = getAttentionReasonInfo('health_review');
    assert.equal(info.label, 'הצהרת בריאות לאישור');
    assert.equal(info.action, 'לאישור');
    assert.equal(getAttentionShortAction('health_review'), 'לאישור');
    assert.equal(getAttentionLink('health_review', 'a 1').to, '/planning/health-declarations?athleteId=a%201');
    assert.equal(getAttentionLink('health_review', 'a-1').to, coachHealthDeclarationLink('a-1'));
    assert.equal(canMarkReasonHandled('health_review'), false);
    assert.equal(canMarkReasonHandled('workout_to_review'), false);
    // 2026-11-03: a "handled" swipe hid two races the athlete was still waiting on.
    assert.equal(canMarkReasonHandled('race_to_approve'), false);
    assert.equal(canMarkReasonHandled('pain_reported'), true);
    // The same tier as pain: right after it and before everything else.
    assert.equal(getReasonUrgency('health_review'), getReasonUrgency('pain_reported') + 1);
    assert.ok(getReasonUrgency('health_review') < getReasonUrgency('new_comment'));

    const rows = buildInboxRows([{ athleteId: 'a-1', displayName: 'Dana', attentionItems: [{ reason: 'health_review', occurredAt: '2026-10-19T08:42:00Z', detail: null, handled: false }] }]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].link.to, '/planning/health-declarations?athleteId=a-1');
    assert.equal(rows[0].detail, 'תשובת "כן" בשאלון הרפואי');
    assert.equal(rows[0].label, 'הצהרת בריאות לאישור');
  } finally {
    setLang('en');
  }
});

test('the inbox row hides the handled check for a health review, the coach screen and its routes are wired', () => {
  assert.match(read('src/app/components/coach/CoachTodayInbox.tsx'), /item\.kind === 'attention' && canMarkReasonHandled\(item\.row\.reason\)/);
  const routes = read('src/app/routes.tsx');
  assert.match(routes, /path: COACH_HEALTH_DECLARATIONS_PATH,\s*element: <CoachRoute><PlanningHealthDeclarations \/><\/CoachRoute>/);
  const screen = read('src/app/screens/PlanningHealthDeclarations.tsx');
  assert.match(screen, /fetchCoachHealthDeclarations/);
  assert.match(screen, /reviewHealthDeclaration/);
  assert.match(screen, /searchParams\.get\('athleteId'\)/);
  assert.match(screen, /data-testid="approve-certificate"/);
  assert.match(screen, /maskNationalId/);
  assert.match(read('src/app/components/health/HealthDeclarationCard.tsx'), /coachHealthDeclarationLink\(athleteId\)/);
  assert.match(read('src/app/screens/Home.tsx'), /isRenewalDue\(authContext\?\.healthDeclaration\)/);
  // The athlete's declaration is a row in the Account card of You.
  assert.match(read('src/app/components/me/MeSections.tsx'), /data-testid="me-health-declaration-row"/);
  assert.match(read('src/app/screens/Me.tsx'), /healthDeclaration=\{\{ status: authContext\?\.healthDeclaration\?\.status \}\}/);
  // Coaches: the declarations row counts the ones that are not valid.
  assert.match(read('src/app/screens/Me.tsx'), /rows\.filter\(\(row\) => row\.status !== 'valid'\)\.length/);
  assert.match(read('src/app/screens/Me.tsx'), /data-testid="me-health-declarations-badge"/);
});

test('the forced screens keep their order: password change, then the health declaration', () => {
  const provider = read('src/app/session-provider.tsx');
  assert.match(provider, /if \(auth\?\.mustChangePassword\) \{\s*return '\/change-password';\s*\}\s*if \(isHealthDeclarationRequired\(auth\)\) \{\s*return '\/health-declaration';/);
});
