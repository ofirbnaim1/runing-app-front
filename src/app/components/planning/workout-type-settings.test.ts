import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_TYPE_SETTINGS,
  countByType,
  effectivePrefix,
  loadTypeSettings,
  normalizePrefix,
  parseTypeSettings,
  prefixProblem,
  saveTypeSettings,
  templateWorkoutType,
  visibleWorkoutTypes,
  withPrefix,
  withTypeHidden,
} from './workout-type-settings.ts';
import { setWorkoutTypePrefixOverrides, workoutTypePrefix } from './workout-code.ts';

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

test('a prefix is 2-4 upper case Latin letters or digits', () => {
  assert.equal(normalizePrefix(' ab-c1x '), 'ABC1');
  assert.equal(normalizePrefix('אב'), '');
  assert.equal(prefixProblem('intervals', 'A', EMPTY_TYPE_SETTINGS), 'too_short');
  assert.equal(prefixProblem('intervals', 'THRS', EMPTY_TYPE_SETTINGS), 'duplicate');
  assert.equal(prefixProblem('intervals', 'SPD', EMPTY_TYPE_SETTINGS), null);
});

test('changing a prefix sticks; the built-in value or an empty one resets it; a taken one is refused', () => {
  const changed = withPrefix(EMPTY_TYPE_SETTINGS, 'intervals', 'spd');
  assert.equal(effectivePrefix('intervals', changed), 'SPD');
  assert.equal(effectivePrefix('threshold', changed), 'THRS');
  assert.deepEqual(withPrefix(changed, 'intervals', 'INTV').prefixes, {});
  assert.deepEqual(withPrefix(changed, 'intervals', '').prefixes, {});
  assert.equal(withPrefix(changed, 'threshold', 'SPD'), changed);
  // The old built-in prefix of a renamed type is free for another type.
  assert.equal(effectivePrefix('tempo', withPrefix(changed, 'tempo', 'INTV')), 'INTV');
});

test('hiding a type removes it from the pickers but keeps the one being edited', () => {
  const hidden = withTypeHidden(EMPTY_TYPE_SETTINGS, 'strides', true);
  assert.equal(visibleWorkoutTypes(hidden).includes('strides'), false);
  assert.equal(visibleWorkoutTypes(hidden, 'strides').includes('strides'), true);
  assert.equal(visibleWorkoutTypes(withTypeHidden(hidden, 'strides', false)).includes('strides'), true);
});

test('settings survive a round trip and bad storage falls back to the defaults', () => {
  const store = memory();
  try {
    saveTypeSettings(withTypeHidden(withPrefix(EMPTY_TYPE_SETTINGS, 'long', 'LNR'), 'test', true), store);
    assert.equal(workoutTypePrefix('long'), 'LNR');
    const back = loadTypeSettings(store);
    assert.equal(back.prefixes.long, 'LNR');
    assert.deepEqual(back.hidden, ['test']);
  } finally {
    setWorkoutTypePrefixOverrides({});
  }
  assert.deepEqual(parseTypeSettings('not json'), EMPTY_TYPE_SETTINGS);
  assert.deepEqual(
    parseTypeSettings('{"prefixes":{"intervals":"x","nope":"ABC","long":"lnr"},"hidden":["race","zzz"]}'),
    { prefixes: { long: 'LNR' }, hidden: ['race'] },
  );
});

test('a library workout belongs to the type of its code prefix, whatever folder it is in', () => {
  assert.equal(templateWorkoutType({ name: 'x', code: 'INT · 5×(1.5K+90″)', workoutType: 'other' }), 'intervals');
  assert.equal(templateWorkoutType({ name: 'x', code: 'LNG · 18K', workoutType: '' }), 'long');
  assert.equal(templateWorkoutType({ name: 'Tempo run', code: '', workoutType: '' }), 'tempo');
  assert.equal(templateWorkoutType({ name: 'Mystery', code: '', workoutType: 'hills' }), 'hills');
  try {
    setWorkoutTypePrefixOverrides({ intervals: 'SPD' });
    assert.equal(templateWorkoutType({ name: 'x', code: 'SPD · 6×400' }), 'intervals');
    // Codes saved before the edit still resolve through the built-in prefix.
    assert.equal(templateWorkoutType({ name: 'x', code: 'INT · 6×400' }), 'intervals');
  } finally {
    setWorkoutTypePrefixOverrides({});
  }
  assert.deepEqual(countByType([{ name: 'a', code: 'INT · 1' }, { name: 'b', code: 'INT · 2' }, { name: 'c', code: 'LNG · 18K' }]), { intervals: 2, long: 1 });
});

test('the prefixes dialog accepts a swap, refuses duplicates and short codes, and keeps only real changes', async () => {
  const { settingsFromDraft } = await import('./workout-type-settings.ts');
  assert.deepEqual(settingsFromDraft({}, []).settings, { prefixes: {}, hidden: [] });
  const swapped = settingsFromDraft({ intervals: 'THRS', threshold: 'INTV' }, ['race']);
  assert.deepEqual(swapped.settings, { prefixes: { intervals: 'THRS', threshold: 'INTV' }, hidden: ['race'] });
  const clash = settingsFromDraft({ intervals: 'THRS' }, []);
  assert.equal(clash.settings, null);
  assert.equal(clash.errors.intervals, 'duplicate');
  assert.equal(clash.errors.threshold, 'duplicate');
  assert.equal(settingsFromDraft({ long: 'L' }, []).errors.long, 'too_short');
  // An emptied field falls back to the built-in prefix.
  assert.equal(settingsFromDraft({ long: '' }, []).settings?.prefixes.long, undefined);
});

test('the new types are listed, hideable and recognised by their prefix; old 3-letter codes keep their type', () => {
  assert.equal(visibleWorkoutTypes(EMPTY_TYPE_SETTINGS).length, 15);
  assert.equal(visibleWorkoutTypes(EMPTY_TYPE_SETTINGS).includes('runwalk'), true);
  assert.equal(visibleWorkoutTypes(EMPTY_TYPE_SETTINGS).includes('marathon_pace'), true);
  assert.equal(visibleWorkoutTypes(EMPTY_TYPE_SETTINGS).includes('other' as never), false);
  assert.equal(templateWorkoutType({ name: 'x', code: 'MPCE·3×5K·15.0KM' }), 'marathon_pace');
  assert.equal(templateWorkoutType({ name: 'x', code: 'RNWK·8×(1m+2mW)' }), 'runwalk');
  assert.equal(templateWorkoutType({ name: 'x', code: 'THR · 3×10′' }), 'threshold');
  assert.equal(templateWorkoutType({ name: 'x', code: 'TMP · 40′' }), 'tempo');
});

test('a stored 3-letter override still loads, and a 4-letter one is accepted', () => {
  const settings = parseTypeSettings('{"prefixes":{"intervals":"SPD","long":"LNGR"},"hidden":[]}');
  assert.deepEqual(settings.prefixes, { intervals: 'SPD', long: 'LNGR' });
  assert.equal(prefixProblem('tempo', 'TMPX', settings), null);
});
