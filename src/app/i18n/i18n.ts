// Tiny in-house i18n. Dictionary keys are the ENGLISH source strings, so
// t('Scheduled workouts') returns the Hebrew in Hebrew mode and the key itself in
// English mode. A missing key falls back to the English key.
//
// Do not call t() at module scope: the value would be frozen in the language that was
// active at import time. Call it while rendering or inside functions.
import { heDictionary } from './he/index.ts';

export type Lang = 'he' | 'en';
export type PluralForms = { one: string; two?: string; other: string };
/** Wording that depends on the gender of the person reading it; `other` is the neutral (slash) form. */
export type GenderForms = { male: string; female: string; other: string };
export type DictionaryValue = string | PluralForms | GenderForms;
export type ViewerGender = 'male' | 'female' | '';
export type Dictionary = Record<string, DictionaryValue>;
export type TParams = Record<string, string | number>;

export const DEFAULT_LANG: Lang = 'he';
export const LANG_STORAGE_KEY = 'runningapp.lang';

const dictionaries: Record<Lang, Dictionary> = { he: heDictionary, en: {} };

export function isLang(value: unknown): value is Lang {
  return value === 'he' || value === 'en';
}

function readStoredLang(): Lang | null {
  try {
    const value = globalThis.localStorage?.getItem(LANG_STORAGE_KEY);
    return isLang(value) ? value : null;
  } catch {
    return null;
  }
}

const LEGAL_PATHS = new Set(['/privacy', '/terms']);

// The page load's own language, never saved as the visitor's choice. A ?lang=en / ?lang=he link picks
// it. The public legal pages, opened directly (e.g. by a Garmin reviewer), open in English; reached
// from inside the app they keep the app language, since in-app navigation does not reload.
function readPageLoadLang(): Lang | null {
  try {
    const location = (globalThis as { location?: { search?: string; pathname?: string } }).location;
    const value = new URLSearchParams(location?.search ?? '').get('lang');
    if (isLang(value)) return value;
    const path = (location?.pathname ?? '').replace(/\/+$/, '');
    return LEGAL_PATHS.has(path) ? 'en' : null;
  } catch {
    return null;
  }
}

function initialLang(): Lang {
  const override = (globalThis as { __RC_DEFAULT_LANG__?: unknown }).__RC_DEFAULT_LANG__;
  return readPageLoadLang() ?? readStoredLang() ?? (isLang(override) ? override : DEFAULT_LANG);
}

let currentLang: Lang = initialLang();
const listeners = new Set<() => void>();

export function dirFor(lang: Lang): 'rtl' | 'ltr' {
  return lang === 'he' ? 'rtl' : 'ltr';
}

export function applyDocumentLang(lang: Lang = currentLang): void {
  const root = (globalThis as { document?: Document }).document?.documentElement;
  if (!root) return;
  root.lang = lang;
  root.dir = dirFor(lang);
}

export function getLang(): Lang {
  return currentLang;
}

export function setLang(lang: Lang): void {
  if (!isLang(lang)) return;
  try {
    globalThis.localStorage?.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Storage can be blocked (private mode); the choice then lasts for this session only.
  }
  if (lang === currentLang) {
    applyDocumentLang(lang);
    return;
  }
  currentLang = lang;
  applyDocumentLang(lang);
  listeners.forEach((listener) => listener());
}

// The viewer gender: set only for athlete sessions (from the athlete's own profile), so every text the
// athlete reads about themselves can use the matching Hebrew form. Coach and owner sessions stay ''.
let viewerGender: ViewerGender = '';
const genderListeners = new Set<() => void>();

export function normalizeViewerGender(value: unknown): ViewerGender {
  return value === 'male' || value === 'female' ? value : '';
}

export function getViewerGender(): ViewerGender {
  return viewerGender;
}

export function setViewerGender(value: unknown): void {
  const next = normalizeViewerGender(value);
  if (next === viewerGender) return;
  viewerGender = next;
  genderListeners.forEach((listener) => listener());
}

export function subscribeViewerGender(listener: () => void): () => void {
  genderListeners.add(listener);
  return () => genderListeners.delete(listener);
}

function isGenderForms(value: DictionaryValue | undefined): value is GenderForms {
  return typeof value === 'object' && value !== null && 'male' in value && 'female' in value;
}

function resolveGender(value: GenderForms): string {
  if (viewerGender === 'male') return value.male;
  if (viewerGender === 'female') return value.female;
  return value.other;
}

export function subscribeLang(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The BCP 47 locale to hand to Intl. Weeks still start on Sunday in both. */
export function getLocale(): string {
  return currentLang === 'he' ? 'he-IL' : 'en-US';
}

export function interpolate(template: string, params?: TParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}

function lookup(key: string): DictionaryValue | undefined {
  const dictionary = dictionaries[currentLang];
  return Object.prototype.hasOwnProperty.call(dictionary, key) ? dictionary[key] : undefined;
}

/** Translate an English source string, with optional {name} interpolation. */
export function t(key: string, params?: TParams): string {
  const value = lookup(key);
  if (isGenderForms(value)) return interpolate(resolveGender(value), params);
  return interpolate(typeof value === 'string' ? value : key, params);
}

/**
 * Translate for a named person instead of the viewer: a gendered entry takes that person's form
 * (the coach writing to a new athlete). No gender = the neutral form.
 */
export function tFor(gender: ViewerGender | null | undefined, key: string, params?: TParams): string {
  const value = lookup(key);
  if (isGenderForms(value)) {
    const form = gender === 'male' ? value.male : gender === 'female' ? value.female : value.other;
    return interpolate(form, params);
  }
  return interpolate(typeof value === 'string' ? value : key, params);
}

/**
 * Plural-aware translation. `other` is the English plural source and the dictionary key;
 * `one` is the English singular. {count} is always available for interpolation.
 */
export function tn(count: number, one: string, other: string, params?: TParams): string {
  const all = { count, ...params };
  const value = lookup(other);
  if (isGenderForms(value)) return interpolate(resolveGender(value), all);
  if (value && typeof value === 'object') {
    const form = count === 1 ? value.one : count === 2 && value.two ? value.two : value.other;
    return interpolate(form, all);
  }
  if (typeof value === 'string') return interpolate(value, all);
  return interpolate(count === 1 ? one : other, all);
}

/**
 * Marks an English string for translation without translating it yet (module-level
 * constants, data tables). Render it with t(value) later. Identity at runtime.
 */
export function tk<T extends string>(key: T): T {
  return key;
}

/** 24-hour clock locale for time-of-day text. */
export function getTimeLocale(): string {
  return currentLang === 'he' ? 'he-IL' : 'en-GB';
}

const LRI = '⁦';
const PDI = '⁩';

/**
 * Isolates a left-to-right token (a range, a signed number, a clock) so right-to-left text cannot
 * reorder or flip it: "4:10–4:20" stays in that order and "+0:02" keeps its sign on the left.
 * Hebrew only; English output is returned unchanged.
 */
export function ltr(text: string): string {
  return currentLang === 'he' && text ? `${LRI}${text}${PDI}` : text;
}
