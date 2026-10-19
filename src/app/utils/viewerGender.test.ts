import assert from 'node:assert/strict';
import test from 'node:test';
import { getViewerGender, setLang, t } from '../i18n/i18n.ts';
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
