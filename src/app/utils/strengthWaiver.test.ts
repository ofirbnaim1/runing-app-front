import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isWaiverKnownSigned, rememberWaiverSigned, waiverProblems } from './strengthWaiver.ts';

const VALID = { fullName: 'Runner One', nationalId: '000000018', signaturePng: 'iVBOR' };

test('a full form has nothing missing', () => {
  assert.deepEqual(waiverProblems(VALID), []);
});

test('name, ID number and signature are each required', () => {
  assert.deepEqual(waiverProblems({ ...VALID, fullName: ' ' }), ['name']);
  assert.deepEqual(waiverProblems({ ...VALID, nationalId: '123456789' }), ['nationalId']);
  assert.deepEqual(waiverProblems({ ...VALID, signaturePng: '' }), ['signature']);
  assert.deepEqual(waiverProblems({ fullName: '', nationalId: '', signaturePng: '' }), ['name', 'nationalId', 'signature']);
});

test('once signed, the session does not ask again', () => {
  assert.equal(isWaiverKnownSigned(), false);
  rememberWaiverSigned('1');
  assert.equal(isWaiverKnownSigned(), true);
});

test('both strength screens open only behind the waiver', () => {
  const screen = readFileSync(new URL('../screens/Strength.tsx', import.meta.url), 'utf8');
  assert.equal(screen.match(/<StrengthWaiverGate>/g)?.length, 2);
  assert.equal(screen.match(/<\/StrengthWaiverGate>/g)?.length, 2);
});
