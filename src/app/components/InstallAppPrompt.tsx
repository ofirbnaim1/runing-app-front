import { useEffect, useMemo, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { t } from '../i18n/i18n.ts';

const DISMISS_KEY = 'runcompare.installPrompt.dismissed.v1';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

function detectIos() {
  if (typeof window === 'undefined') {
    return false;
  }

  const userAgent = window.navigator.userAgent.toLowerCase();
  return /iphone|ipad|ipod/.test(userAgent);
}

function isStandaloneMode() {
  if (typeof window === 'undefined') {
    return false;
  }

  return window.matchMedia('(display-mode: standalone)').matches || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function InstallAppPrompt() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(true);
  const [installed, setInstalled] = useState(false);

  const isIos = useMemo(detectIos, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    setDismissed(window.localStorage.getItem(DISMISS_KEY) === '1');
    setInstalled(isStandaloneMode());

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleDismiss = () => {
    window.localStorage.setItem(DISMISS_KEY, '1');
    setDismissed(true);
  };

  const handleInstall = async () => {
    if (!installEvent) {
      return;
    }

    await installEvent.prompt();
    const result = await installEvent.userChoice;
    if (result.outcome === 'accepted') {
      setInstalled(true);
      setInstallEvent(null);
    }
  };

  const showIosPrompt = isIos && !installed;
  const showDefaultPrompt = !isIos && !installed && !!installEvent;

  if (dismissed || installed || (!showIosPrompt && !showDefaultPrompt)) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 px-4 sm:bottom-24">
      <div className="g-glass pointer-events-auto mx-auto flex max-w-md items-start gap-3 rounded-g-lg p-4 text-g-text">
        <div className="g-state-icon mt-0.5 h-9 w-9 shrink-0 [&_svg]:h-4 [&_svg]:w-4" aria-hidden="true">
          {showIosPrompt ? <Share /> : <Download />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="g-h3 m-0">{t('Install the app')}</p>
          <p className="g-small g-sub mt-1 mb-0">
            {showIosPrompt
              ? t('Open this app in Safari, tap Share, then choose Add to Home Screen.')
              : t('Install the app for a faster full-screen experience from your home screen.')}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {!showIosPrompt ? (
              <button
                type="button"
                onClick={() => void handleInstall()}
                className="g-btn g-btn-accent g-btn-sm"
              >
                {t('Install')}
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleDismiss}
              className="g-btn g-btn-sm"
            >
              {t('Dismiss')}
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="g-icon-btn h-9 w-9 shrink-0"
          aria-label={t('Dismiss install prompt')}
        >
          <X aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
