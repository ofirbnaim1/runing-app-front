import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import { buildActivityHeading, resolveOwnRunName } from './activityHeading.ts';

test('a generic Garmin sport word is not a run name', () => {
  for (const word of ['Running', 'running', 'ריצה', 'ריצת Garmin', 'Garmin run', '  ', '']) assert.equal(resolveOwnRunName(word), null, word);
  assert.equal(resolveOwnRunName('ריצה', 'אינטרוולים 5×1.5 ק"מ'), 'אינטרוולים 5×1.5 ק"מ');
});

test('an unnamed unscheduled run is titled with the single tag', () => {
  setLang('he');
  try {
  const heading = buildActivityHeading({ unplanned: true, displayTitle: 'ריצה' });
  assert.equal(heading.title, 'לא מתוכנן');
  assert.equal(heading.titleIsUnplannedTag, true);
  } finally {
    setLang('en');
  }
});

test('a named run shows its name and no tag in the title', () => {
  const heading = buildActivityHeading({ unplanned: true, displayTitle: 'ריצה בפארק הירקון' });
  assert.equal(heading.title, 'ריצה בפארק הירקון');
  assert.equal(heading.titleIsUnplannedTag, false);
});

test('a planned run without any name falls back to the generic workout word', () => {
  assert.equal(buildActivityHeading({ unplanned: false }).titleIsUnplannedTag, false);
});
