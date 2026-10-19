import { Fragment, createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { applyDocumentLang, dirFor, getLang, getLocale, getViewerGender, setLang, subscribeLang, subscribeViewerGender, t, tn } from './i18n.ts';
import type { Lang } from './i18n.ts';

type I18nValue = {
  lang: Lang;
  dir: 'rtl' | 'ltr';
  locale: string;
  isRtl: boolean;
  setLang: (lang: Lang) => void;
  t: typeof t;
  tn: typeof tn;
};

const I18nContext = createContext<I18nValue | null>(null);

function buildValue(lang: Lang): I18nValue {
  return { lang, dir: dirFor(lang), locale: getLocale(), isRtl: lang === 'he', setLang, t, tn };
}

/**
 * The tree is re-keyed on a language or viewer-gender change, so plain t() calls anywhere (including
 * non-hook helpers) re-render in the new language.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const lang = useSyncExternalStore(subscribeLang, getLang, getLang);
  const gender = useSyncExternalStore(subscribeViewerGender, getViewerGender, getViewerGender);
  useEffect(() => applyDocumentLang(lang), [lang]);
  const value = useMemo(() => buildValue(lang), [lang]);
  return (
    <I18nContext.Provider value={value}>
      <Fragment key={`${lang}:${gender}`}>{children}</Fragment>
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nValue {
  return useContext(I18nContext) ?? buildValue(getLang());
}

export function useT() {
  return useI18n().t;
}
