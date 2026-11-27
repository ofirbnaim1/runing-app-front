import { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { t } from '../i18n/i18n.ts';
import { GlassErrorState } from './glass';

import { isStaleChunkError } from '../navigation/staleChunk.ts';

type HealWindow = Window & { __rcHealChunk?: () => boolean; __rcHealNow?: () => boolean };

/**
 * A screen that failed to render or to download. Without it the router shows its own bare English page with no way
 * back, which in the installed app reads as being thrown out. Both buttons load the app afresh. Code left behind by a
 * deploy heals by itself (owner 2026-11-27: the installed app stayed on this screen after the day's second deploy),
 * and "Try again" always clears the saved app first, so a plain reload never brings the same old code back.
 */
export function ScreenError() {
  const error = useRouteError();
  const detail = isRouteErrorResponse(error) ? String(error.status) : error instanceof Error ? error.message : '';
  const stale = isStaleChunkError(detail);
  useEffect(() => {
    if (stale) (window as HealWindow).__rcHealChunk?.();
  }, [stale]);
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10" data-testid="screen-error">
      <GlassErrorState
        className="w-full max-w-md"
        title={t('This screen did not open')}
        description={(
          <>
            <span className="block">{t('Nothing you saved was lost.')}</span>
            {detail ? <span dir="ltr" className="g-small g-muted mt-2 block break-words">{detail.slice(0, 160)}</span> : null}
          </>
        )}
        onRetry={() => { if (!(window as HealWindow).__rcHealNow?.()) window.location.reload(); }}
        action={<a className="g-btn g-btn-accent" href="/">{t('Home')}</a>}
      />
    </div>
  );
}
