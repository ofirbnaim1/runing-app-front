import { isRouteErrorResponse, useRouteError } from 'react-router';
import { t } from '../i18n/i18n.ts';
import { GlassErrorState } from './glass';

/**
 * A screen that failed to render or to download. Without it the router shows its own bare English page with no way
 * back, which in the installed app reads as being thrown out. Both buttons load the app afresh.
 */
export function ScreenError() {
  const error = useRouteError();
  const detail = isRouteErrorResponse(error) ? String(error.status) : error instanceof Error ? error.message : '';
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
        onRetry={() => window.location.reload()}
        action={<a className="g-btn g-btn-accent" href="/">{t('Home')}</a>}
      />
    </div>
  );
}
