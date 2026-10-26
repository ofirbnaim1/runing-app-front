import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_LANG, LANG_STORAGE_KEY, dirFor, getLang, getLocale, interpolate, ltr, setLang, t, tk, tn } from './i18n.ts';
import { heDictionary } from './he/index.ts';

const g = globalThis as unknown as { localStorage?: unknown };

test('the default language is Hebrew', () => {
  assert.equal(DEFAULT_LANG, 'he');
  assert.equal(dirFor('he'), 'rtl');
  assert.equal(dirFor('en'), 'ltr');
});

test('English mode returns the key; Hebrew mode returns the translation; missing keys fall back to English', () => {
  heDictionary['__test greeting'] = 'שלום';
  setLang('en');
  assert.equal(t('__test greeting'), '__test greeting');
  assert.equal(getLocale(), 'en-US');
  setLang('he');
  assert.equal(t('__test greeting'), 'שלום');
  assert.equal(getLocale(), 'he-IL');
  assert.equal(t('__test never translated'), '__test never translated');
  delete heDictionary['__test greeting'];
  setLang('en');
});

test('interpolation replaces {name} and leaves unknown placeholders alone', () => {
  assert.equal(interpolate('Hi {name}, {n} runs', { name: 'Dana', n: 3 }), 'Hi Dana, 3 runs');
  assert.equal(interpolate('Hi {who}', { name: 'x' }), 'Hi {who}');
  assert.equal(t('Hello {name}', { name: 'Noa' }), 'Hello Noa');
  assert.equal(tk('x'), 'x');
});

test('plural forms: English uses one/other, Hebrew uses its dictionary forms', () => {
  setLang('en');
  assert.equal(tn(1, '{count} run', '{count} runs'), '1 run');
  assert.equal(tn(4, '{count} run', '{count} runs'), '4 runs');
  heDictionary['{count} runs'] = { one: 'ריצה אחת', two: 'שתי ריצות', other: '{count} ריצות' };
  setLang('he');
  assert.equal(tn(1, '{count} run', '{count} runs'), 'ריצה אחת');
  assert.equal(tn(2, '{count} run', '{count} runs'), 'שתי ריצות');
  assert.equal(tn(5, '{count} run', '{count} runs'), '5 ריצות');
  delete heDictionary['{count} runs'];
  setLang('en');
});

test('setLang persists, notifies, and survives a storage that throws', () => {
  const store = new Map<string, string>();
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  setLang('he');
  assert.equal(store.get(LANG_STORAGE_KEY), 'he');
  g.localStorage = {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('blocked'); },
  };
  assert.doesNotThrow(() => setLang('en'));
  assert.equal(getLang(), 'en');
  delete g.localStorage;
});

test('a ?lang= link or a direct legal page load picks the language for that load, ahead of the saved choice, without saving it', async () => {
  const store = new Map<string, string>([[LANG_STORAGE_KEY, 'he']]);
  const h = globalThis as unknown as { location?: unknown };
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  h.location = { search: '?lang=en' };
  try {
    const fresh = await import('./i18n.ts?url-lang');
    assert.equal(fresh.getLang(), 'en');
    assert.equal(store.get(LANG_STORAGE_KEY), 'he');
    h.location = { search: '?lang=xx' };
    const ignored = await import('./i18n.ts?url-lang-invalid');
    assert.equal(ignored.getLang(), 'he');
    h.location = { search: '', pathname: '/privacy' };
    const legal = await import('./i18n.ts?legal-direct');
    assert.equal(legal.getLang(), 'en');
    h.location = { search: '?lang=he', pathname: '/terms/' };
    const legalHebrew = await import('./i18n.ts?legal-hebrew');
    assert.equal(legalHebrew.getLang(), 'he');
    h.location = { search: '', pathname: '/home' };
    const app = await import('./i18n.ts?app-page');
    assert.equal(app.getLang(), 'he');
    assert.equal(store.get(LANG_STORAGE_KEY), 'he');
  } finally {
    delete h.location;
    delete g.localStorage;
  }
});

test('ltr isolates tokens in Hebrew only', () => {
  setLang('en');
  assert.equal(ltr('4:10–4:20'), '4:10–4:20');
  setLang('he');
  assert.equal(ltr('+0:02'), '⁦+0:02⁩');
  assert.equal(ltr(''), '');
  setLang('en');
});

test('gendered entries follow the viewer gender and fall back to the neutral form', async () => {
  const { getViewerGender, setViewerGender, subscribeViewerGender } = await import('./i18n.ts');
  heDictionary['__test athlete'] = { male: 'ספורטאי', female: 'ספורטאית', other: 'ספורטאי/ת' };
  heDictionary['__test {name} added'] = { male: '{name} נוסף', female: '{name} נוספה', other: '{name} נוסף/ה' };
  setLang('he');
  let notified = 0;
  const unsubscribe = subscribeViewerGender(() => { notified += 1; });
  try {
    assert.equal(getViewerGender(), '');
    assert.equal(t('__test athlete'), 'ספורטאי/ת');
    setViewerGender('female');
    assert.equal(t('__test athlete'), 'ספורטאית');
    assert.equal(t('__test {name} added', { name: 'דנה' }), 'דנה נוספה');
    setViewerGender('male');
    assert.equal(t('__test athlete'), 'ספורטאי');
    setViewerGender('male');
    assert.equal(notified, 2, 'an unchanged gender does not notify');
    setViewerGender('unexpected');
    assert.equal(getViewerGender(), '');
    assert.equal(t('__test athlete'), 'ספורטאי/ת');
    setLang('en');
    setViewerGender('female');
    assert.equal(t('__test athlete'), '__test athlete', 'English mode still returns the key');
  } finally {
    unsubscribe();
    setViewerGender('');
    delete heDictionary['__test athlete'];
    delete heDictionary['__test {name} added'];
    setLang('en');
  }
});

test('plural forms keep working next to gendered entries', () => {
  heDictionary['{count} runs'] = { one: 'ריצה אחת', two: 'שתי ריצות', other: '{count} ריצות' };
  setLang('he');
  try {
    assert.equal(tn(1, '{count} run', '{count} runs'), 'ריצה אחת');
    assert.equal(tn(5, '{count} run', '{count} runs'), '5 ריצות');
  } finally {
    delete heDictionary['{count} runs'];
    setLang('en');
  }
});
