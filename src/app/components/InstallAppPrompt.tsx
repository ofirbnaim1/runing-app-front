import { useEffect, useMemo, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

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
      <div className="pointer-events-auto mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/95 p-4 text-white shadow-2xl backdrop-blur">
        <div className="mt-0.5 rounded-full bg-blue-500/15 p-2 text-blue-400">
          {showIosPrompt ? <Share className="h-4 w-4" /> : <Download className="h-4 w-4" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Install RunCompare</p>
          <p className="mt-1 text-xs leading-5 text-zinc-300">
            {showIosPrompt
              ? 'Open this app in Safari, tap Share, then choose Add to Home Screen.'
              : 'Install RunCompare for a faster full-screen experience from your home screen.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {!showIosPrompt ? (
              <button
                type="button"
                onClick={() => void handleInstall()}
                className="rounded-lg bg-blue-500 px-3 py-2 text-xs font-semibold text-black transition hover:bg-blue-400"
              >
                Install
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleDismiss}
              className="rounded-lg border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="rounded-md p-1 text-zinc-500 transition hover:bg-zinc-800 hover:text-white"
          aria-label="Dismiss install prompt"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
