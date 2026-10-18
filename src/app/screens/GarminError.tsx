import { XCircle, RefreshCw, HelpCircle, ArrowLeft, Copy } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { GarminScreenFrame, GarminStateIcon } from '../components/auth/GarminScreenFrame';
import { useEffect, useState } from 'react';
import type { GarminConnectionStatusDto } from '../api/contracts';
import { fetchGarminConnectionStatus } from '../api/runcompare';
import { toApiError } from '../api/client';
import { LoadingState } from '../components/LoadingState';
import { GlassCard } from '../components/glass';
import { useSession } from '../session-provider';
import { classifyGarminConnectionStatus } from '../utils/garminConnectWait';
import { t } from '../i18n/i18n.ts';
import {
  copyReferenceCode,
  resolveGarminErrorContent,
  resolveGarminReferenceCode,
  shouldOpenSuccessWhenConnected,
} from '../utils/garminErrorContent';

export function GarminError() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { athleteEmail, updateGarminStatus, loading: sessionLoading } = useSession();
  // The callback "message" parameter is not shown: it is technical and could carry arbitrary text.
  const callbackErrorCode = searchParams.get('errorCode')?.trim() || '';
  const openSuccessWhenConnected = shouldOpenSuccessWhenConnected(callbackErrorCode);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<GarminConnectionStatusDto | null>(null);
  const [transportError, setTransportError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (sessionLoading) {
        return;
      }

      // A failed Garmin sign-in explains itself; a status check could only hide that message.
      if (!athleteEmail || !openSuccessWhenConnected) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const next = await fetchGarminConnectionStatus(athleteEmail);
        if (cancelled) {
          return;
        }

        if (classifyGarminConnectionStatus(next.status) === 'connected') {
          updateGarminStatus(next);
          navigate('/garmin-success', { replace: true });
          return;
        }

        setStatus(next);
        updateGarminStatus(next);
        setTransportError('');
      } catch (err) {
        if (!cancelled) {
          setStatus(null);
          setTransportError(toApiError(err).message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [athleteEmail, navigate, openSuccessWhenConnected, sessionLoading, updateGarminStatus]);

  // With a code in the address the message is already known, so it shows without waiting for the check.
  if (sessionLoading || (loading && !callbackErrorCode)) {
    return <LoadingState />;
  }

  const content = resolveGarminErrorContent({
    errorCode: callbackErrorCode,
    checkFailed: Boolean(transportError),
    status: status?.status,
  });
  const referenceCode = resolveGarminReferenceCode(callbackErrorCode, status?.errorCode);

  const handleCopy = async () => {
    setCopyStatus(await copyReferenceCode(referenceCode, (value) => navigator.clipboard.writeText(value)));
  };

  return (
    <GarminScreenFrame>
      <GlassCard as="section" padding="lg" className="flex min-w-0 flex-col gap-6" aria-labelledby="garmin-error-title">
        <div className="flex min-w-0 flex-col items-center gap-4 text-center" role="alert">
          <GarminStateIcon tone={content.tone} size={80}>
            {content.tone === 'partial' ? <RefreshCw /> : <XCircle />}
          </GarminStateIcon>
          <div className="flex flex-col gap-2">
            <h1 id="garmin-error-title" className="g-h1">{content.title}</h1>
            <p className="g-sub m-0 leading-relaxed">{content.reason}</p>
          </div>
        </div>

        <div className="g-tile flex min-w-0 items-start gap-3 p-4">
          <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-planned" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="g-h3 m-0 mb-1">{t('How to fix it')}</h2>
            <p className="g-small g-sub m-0 leading-relaxed">{content.fix}</p>
          </div>
        </div>

        {referenceCode ? (
          <div className="flex min-w-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
            <p className="g-small g-muted m-0">
              {t('Reference code:')} <span dir="ltr" className="g-num select-all break-all text-g-text-2">{referenceCode}</span>
            </p>
            <button type="button" onClick={() => void handleCopy()} className="g-btn shrink-0" aria-label={t('Copy reference code')}>
              <Copy aria-hidden="true" />
              {t('Copy')}
            </button>
            <p className="g-small g-muted m-0 w-full" aria-live="polite">{copyStatus}</p>
          </div>
        ) : null}

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <button type="button" onClick={() => navigate(content.actionPath)} className="g-btn g-btn-accent h-[52px] flex-1 text-[15px]">
            <RefreshCw aria-hidden="true" />
            {content.actionLabel}
          </button>

          {/* Home's route guard sends a signed-out visitor to sign in first. */}
          <button type="button" onClick={() => navigate('/')} className="g-btn h-[52px] flex-1">
            <ArrowLeft className="rtl:rotate-180" aria-hidden="true" />
            {t('Back to Home')}
          </button>
        </div>

        {/* A "Contact support" action is intentionally not shown until a real support channel exists. */}
      </GlassCard>
    </GarminScreenFrame>
  );
}
