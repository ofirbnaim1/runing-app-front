import assert from 'node:assert/strict';
import test from 'node:test';
import { getViewerGender, setLang, subscribeViewerGender, t } from '../i18n/i18n.ts';
import { applyProfileGender, applyViewerSession } from './viewerGender.ts';

test('only an athlete session is worded by the profile gender', () => {
  setLang('he');
  try {
    applyViewerSession('athlete', 'female');
    assert.equal(getViewerGender(), 'female');
    assert.equal(t('Athlete'), 'ספורטאית');
    applyProfileGender({ gender: 'male' });
    assert.equal(t('Athlete'), 'ספורטאי');
    applyProfileGender({ gender: '' });
    assert.equal(t('Athlete'), 'ספורטאי/ת');

    applyViewerSession('coach', 'female');
    assert.equal(getViewerGender(), '');
    applyProfileGender({ gender: 'female' });
    assert.equal(getViewerGender(), '', 'a coach profile never sets the viewer gender');
    assert.equal(t('Athlete'), 'ספורטאי/ת');

    applyViewerSession('athlete');
    assert.equal(getViewerGender(), '', 'unknown gender stays neutral');
    applyViewerSession(null, 'female');
    assert.equal(getViewerGender(), '');
  } finally {
    applyViewerSession(null);
    setLang('en');
  }
});

test('reloading an athlete session keeps the known gender until the profile says otherwise', () => {
  let changes = 0;
  const unsubscribe = subscribeViewerGender(() => { changes += 1; });
  try {
    // First load: neutral until the profile is read, then the profile gender.
    applyViewerSession('athlete');
    applyProfileGender({ gender: 'male' });
    assert.equal(getViewerGender(), 'male');
    assert.equal(changes, 1);

    // The gender change remounts the app and SessionProvider loads the session again: no flip back to
    // neutral (that remounted the app again, in a loop), and the same profile gender changes nothing.
    applyViewerSession('athlete');
    assert.equal(getViewerGender(), 'male');
    applyViewerSession('athlete', 'male');
    applyProfileGender({ gender: 'male' });
    assert.equal(changes, 1, 'a session reload with the same gender notifies no one');

    // Signing out, then a coach session, stays neutral.
    applyViewerSession(null);
    assert.equal(getViewerGender(), '');
    applyViewerSession('coach');
    applyProfileGender({ gender: 'female' });
    assert.equal(getViewerGender(), '');
  } finally {
    unsubscribe();
    applyViewerSession(null);
  }
});
