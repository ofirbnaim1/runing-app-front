import { useI18n } from './I18nProvider.tsx';

/** Single 44px button that flips the language. Always labelled in both languages. */
export function LanguageToggle({ className = '' }: { className?: string }) {
  const { lang, setLang } = useI18n();
  return (
    <button
      type="button"
      className={`g-btn ${className}`.trim()}
      style={{ minHeight: 44 }}
      onClick={() => setLang(lang === 'he' ? 'en' : 'he')}
      aria-label="עברית / English"
      lang="he"
    >
      <bdi>עברית / English</bdi>
    </button>
  );
}
