import assert from 'node:assert/strict';
import test from 'node:test';
import { heDictionary } from '../i18n/he/index.ts';
import { CLUB_LOGO_MAX_BYTES, validateClubLogoFile } from './clubLogo.ts';

test('club logo accepts png, jpeg and webp up to 1 MB', () => {
  for (const type of ['image/png', 'image/jpeg', 'image/webp']) {
    assert.equal(validateClubLogoFile({ type, size: 1000 }), '');
  }
  assert.equal(validateClubLogoFile({ type: 'image/png', size: CLUB_LOGO_MAX_BYTES }), '');
});

test('club logo rejects other types, empty and oversize files with Hebrew messages', () => {
  const messages = [
    validateClubLogoFile({ type: 'image/gif', size: 100 }),
    validateClubLogoFile({ type: 'image/png', size: 0 }),
    validateClubLogoFile({ type: 'image/png', size: CLUB_LOGO_MAX_BYTES + 1 }),
    validateClubLogoFile(null),
  ];
  for (const message of messages) {
    assert.ok(message.length > 0);
    // Tests render English keys; each message must have a Hebrew entry.
    assert.match(String(heDictionary[message]), /[א-ת]/);
  }
});
