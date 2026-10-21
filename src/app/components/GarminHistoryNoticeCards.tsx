import { AlertTriangle, Watch } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { GarminConnectionStatusDto, GarminHistoryNotice } from '../api/contracts';
import { dismissGarminHistoryNotice } from '../api/runcompare';
import { GlassCard } from './glass';
import { t } from '../i18n/i18n.ts';
import { navigateToGarminReconnect } from '../utils/garminConnectionUi';
import { readHistorySnoozeUntil, resolveHistoryNotice, snoozeHistoryNotice } from '../utils/garminHistoryNotice';

function DontShowAgain({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="t-small g-sub flex min-h-11 cursor-pointer items-center gap-2.5">
      <input type="checkbox" className="h-4 w-4 shrink-0" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {t("Don't show again")}
    </label>
  );
}

/**
 * Home notices about the Garmin history, above the Today card. "missing": connected without the 90 days
 * (offers a reconnect). "syncing": the 90 days are being pulled. The server picks the notice and never
 * returns one that was dismissed for good; "Not now" only hides the missing card here for 7 days.
 */
export function GarminHistoryNoticeCards({ garmin }: { garmin: Pick<GarminConnectionStatusDto, 'historyNotice'> | null | undefined }) {
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState<GarminHistoryNotice[]>([]);
  const [snoozedUntil, setSnoozedUntil] = useState(() => readHistorySnoozeUntil());
  const [never, setNever] = useState(false);
  const notice = resolveHistoryNotice(garmin, { snoozedUntil, dismissed, now: Date.now() });

  const dismissForGood = (which: GarminHistoryNotice) => {
    setDismissed((current) => [...current, which]);
    // Optimistic: if the call fails the notice simply returns on the next load.
    void dismissGarminHistoryNotice(which).catch(() => {});
  };

  if (notice === 'missing') {
    return (
      <GlassCard padding="sm" className="flex flex-col gap-3 border-[rgba(245,199,107,0.35)] bg-[rgba(245,199,107,0.07)]" role="region" aria-label={t('Garmin history not shared')} data-testid="garmin-history-missing">
        <div className="flex min-w-0 items-start gap-3">
          <AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-[var(--g-warning)]" aria-hidden="true" />
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="g-h3 m-0">{t('Garmin history not shared')}</h2>
            <p className="g-small g-sub m-0">{t('Only runs from the day you connected are visible. Reconnect to pull 90 days back, so the comparison and your training values are accurate.')}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="g-btn g-btn-sm g-btn-accent" onClick={() => navigateToGarminReconnect(navigate)}>{t('Reconnect Garmin')}</button>
          <button
            type="button"
            className="g-btn g-btn-sm"
            onClick={() => {
              if (never) {
                dismissForGood('missing');
              } else {
                setSnoozedUntil(snoozeHistoryNotice());
              }
            }}
          >
            {t('Not now')}
          </button>
        </div>
        <DontShowAgain checked={never} onChange={setNever} />
      </GlassCard>
    );
  }

  if (notice === 'syncing') {
    return (
      <GlassCard padding="sm" className="flex flex-col gap-3 border-[rgba(95,212,154,0.3)] bg-[rgba(95,212,154,0.06)]" role="status" aria-label={t('Pulling 90 days from Garmin')} data-testid="garmin-history-syncing">
        <div className="flex min-w-0 items-start gap-3">
          <Watch className="mt-1 h-5 w-5 shrink-0 text-[var(--g-good)]" aria-hidden="true" />
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="g-h3 m-0">{t('Pulling 90 days from Garmin')}</h2>
            <p className="g-small g-sub m-0">{t('This can take a few hours. You can close the app, and the runs will appear on their own.')}</p>
          </div>
        </div>
        <div className="g-progress g-progress-indeterminate" role="progressbar" aria-label={t('Importing history from Garmin')}><span /></div>
        <DontShowAgain checked={false} onChange={(checked) => { if (checked) dismissForGood('syncing'); }} />
      </GlassCard>
    );
  }

  return null;
}
