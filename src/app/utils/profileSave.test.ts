import assert from 'node:assert/strict';
import test from 'node:test';
import { ProfileSaveFailure, uploadProfileImageIfNeeded } from './profileSave.ts';

const image = { name: 'profile.png', type: 'image/png', size: 128 };
const prepared = { uploadUrl: 'https://upload.invalid', objectKey: 'safe-object-key' };

test('upload URL failure reports a safe preparation message', async () => {
  await assert.rejects(
    uploadProfileImageIfNeeded(image, 'existing', async () => { throw new Error('private detail'); }, async () => ({ ok: true })),
    (error: unknown) => error instanceof ProfileSaveFailure
      && error.category === 'image_upload_prepare_failed'
      && error.message === 'Could not prepare profile image upload. Please try again.',
  );
});

test('direct image upload failure reports a safe image message', async () => {
  await assert.rejects(
    uploadProfileImageIfNeeded(image, 'existing', async () => prepared, async () => ({ ok: false })),
    (error: unknown) => error instanceof ProfileSaveFailure
      && error.category === 'image_upload_put_failed'
      && !error.message.includes(prepared.uploadUrl),
  );
});

test('failed image upload prevents profile save from running', async () => {
  let profileSaveCalls = 0;
  await assert.rejects(async () => {
    const profileImageUrl = await uploadProfileImageIfNeeded(image, 'existing', async () => prepared, async () => ({ ok: false }));
    profileSaveCalls += 1;
    return profileImageUrl;
  });
  assert.equal(profileSaveCalls, 0);
});

test('successful image upload proceeds with the persisted image key', async () => {
  const key = await uploadProfileImageIfNeeded(image, 'existing', async () => prepared, async () => ({ ok: true }));
  assert.equal(key, prepared.objectKey);
});

test('saving without a new image skips upload and preserves the current image', async () => {
  let prepareCalls = 0;
  const current = await uploadProfileImageIfNeeded(null, ' existing ', async () => {
    prepareCalls += 1;
    return prepared;
  }, async () => ({ ok: true }));
  assert.equal(current, 'existing');
  assert.equal(prepareCalls, 0);
});

test('profile save failure can preserve a safe backend validation message', () => {
  const failure = new ProfileSaveFailure('profile_save_failed', 'Email is already used by another user.');
  assert.equal(failure.category, 'profile_save_failed');
  assert.equal(failure.message, 'Email is already used by another user.');
});
