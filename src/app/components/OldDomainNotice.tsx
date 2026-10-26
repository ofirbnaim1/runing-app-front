import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { GlassCard } from './glass';
import { t } from '../i18n/i18n.ts';
import { isInstalledApp, NEW_APP_URL, OLD_DOMAIN_NOTICE_KEY, readFlag, shouldShowOldDomainNotice, writeFlag } from '../utils/appMove';

/** Home notice in the installed app on the old address: the app moved to coachofir.com. */
export function OldDomainNotice() {
  const [dismissed, setDismissed] = useState(() => readFlag(OLD_DOMAIN_NOTICE_KEY));
  const show = typeof window !== 'undefined'
    && shouldShowOldDomainNotice({ hostname: window.location.hostname, installed: isInstalledApp(), dismissed });
  if (!show) return null;

  return (
    <GlassCard padding="sm" className="flex flex-col gap-3 border-[rgba(95,212,154,0.3)] bg-[rgba(95,212,154,0.06)]" role="region" aria-label={t('We moved to a new address: coachofir.com')} data-testid="old-domain-notice">
      <div className="flex min-w-0 items-start gap-3">
        <ExternalLink className="mt-1 h-5 w-5 shrink-0 text-[var(--g-good)]" aria-hidden="true" />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="g-h3 m-0">{t('We moved to a new address: coachofir.com')}</h2>
          <p className="g-small g-sub m-0">{t('To keep getting notifications, open coachofir.com in Safari, add it to your home screen and turn on notifications. Then you can delete the old app.')}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="g-btn g-btn-sm g-btn-accent" onClick={() => window.open(NEW_APP_URL, '_blank', 'noopener')}>{t('Open coachofir.com')}</button>
        <button
          type="button"
          className="g-btn g-btn-sm"
          onClick={() => {
            writeFlag(OLD_DOMAIN_NOTICE_KEY);
            setDismissed(true);
          }}
        >
          {t("Don't show again")}
        </button>
      </div>
    </GlassCard>
  );
}
