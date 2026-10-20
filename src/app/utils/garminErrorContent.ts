import { appName } from '../brand.ts';
import { t, tk } from '../i18n/i18n.ts';
import { GARMIN_CONNECT_TIMEOUT_CODE } from './garminConnectWait.ts';

// Codes the server puts in the Garmin callback redirect (/garmin-error?errorCode=...).
export const GARMIN_ACCOUNT_ALREADY_CONNECTED = 'GARMIN_ACCOUNT_ALREADY_CONNECTED';
export const GARMIN_CALLBACK_FAILED = 'GARMIN_CALLBACK_FAILED';

const CONNECT_PATH = '/connect-garmin';

/** One title, one reason, one fix and one primary action per error. */
export type GarminErrorContent = {
  title: string;
  reason: string;
  fix: string;
  actionLabel: string;
  actionPath: string;
  tone: 'missed' | 'partial';
};

// Arguments are English keys (wrap them in tk()); the getters translate on every read so the
// content follows the active language while keeping one stable object per error.
function content(title: string, reason: string, fix: string, actionLabel: string, tone: GarminErrorContent['tone'] = 'missed'): GarminErrorContent {
  const params = { app: appName() };
  return {
    get title() { return t(title, params); },
    get reason() { return t(reason, params); },
    get fix() { return t(fix, params); },
    get actionLabel() { return t(actionLabel, params); },
    actionPath: CONNECT_PATH,
    tone,
  };
}

const BY_CODE: Record<string, GarminErrorContent> = {
  [GARMIN_ACCOUNT_ALREADY_CONNECTED]: content(
    tk('This Garmin account is already in use'),
    tk('It is linked to another {app} account.'),
    tk('Sign out of Garmin in this browser, then connect again with your own Garmin account.'),
    tk('Try again'),
  ),
  [GARMIN_CALLBACK_FAILED]: content(
    tk("Garmin didn't finish connecting"),
    tk('Something went wrong after you signed in to Garmin, so the connection was not saved.'),
    tk('Connect again and approve access on the Garmin page. A second try usually works.'),
    tk('Connect again'),
  ),
  [GARMIN_CONNECT_TIMEOUT_CODE]: content(
    tk('Garmin is taking too long'),
    tk('We waited a minute but could not confirm your Garmin connection.'),
    tk('Check your internet connection, then connect again.'),
    tk('Try again'),
  ),
};

const BY_STATUS: Record<string, GarminErrorContent> = {
  reconnect_required: content(
    tk('Reconnect Garmin'),
    tk('Your Garmin sign-in has expired. Runs that already synced are safe.'),
    tk('Reconnect with the same Garmin account you used before.'),
    tk('Reconnect Garmin'),
    'partial',
  ),
  disconnected: content(
    tk('Garmin is not connected'),
    tk('The Garmin sign-in was not finished, so nothing was linked.'),
    tk('Connect again, approve access on the Garmin page, and stay signed in to {app} until it finishes.'),
    tk('Connect Garmin'),
  ),
  error: content(
    tk('Something went wrong with your Garmin connection'),
    tk('We could not finish setting up your Garmin connection.'),
    tk('Connect again. If it keeps failing, tell your coach and share the reference code below.'),
    tk('Try again'),
  ),
};
BY_STATUS.never_connected = BY_STATUS.disconnected;

const CHECK_FAILED = content(
  tk('Could not check your Garmin connection'),
  tk('We could not reach {app}.'),
  tk('Check your internet connection and try again in a moment.'),
  tk('Try again'),
);

export const GARMIN_ERROR_FALLBACK = content(
  tk('Garmin connection failed'),
  tk('We could not confirm your Garmin connection.'),
  tk('Connect again and approve access on the Garmin page.'),
  tk('Try again'),
);

function normalizeCode(code: string | null | undefined) {
  return (code ?? '').trim().toUpperCase();
}

/**
 * A code from the callback explains the failure best, then a failed status check, then the
 * connection status. Anything unknown gets the generic message.
 */
export function resolveGarminErrorContent({
  errorCode,
  checkFailed = false,
  status,
}: {
  errorCode?: string | null;
  checkFailed?: boolean;
  status?: string | null;
}): GarminErrorContent {
  const code = normalizeCode(errorCode);
  if (code) {
    return BY_CODE[code] ?? GARMIN_ERROR_FALLBACK;
  }

  if (checkFailed) {
    return CHECK_FAILED;
  }

  return BY_STATUS[(status ?? '').trim().toLowerCase()] ?? GARMIN_ERROR_FALLBACK;
}

/**
 * A failed Garmin sign-in (any code except the wait timeout) is shown as is. After a timeout the
 * connection may have finished meanwhile, so a connected status opens the success screen.
 */
export function shouldOpenSuccessWhenConnected(errorCode: string | null | undefined): boolean {
  const code = normalizeCode(errorCode);
  return !code || code === GARMIN_CONNECT_TIMEOUT_CODE;
}

const REFERENCE_CODE_PATTERN = /^[A-Z0-9_-]{1,64}$/;

/** The code to quote to a coach. Only code-shaped values are shown, never free text from the URL. */
export function resolveGarminReferenceCode(callbackCode: string | null | undefined, statusCode: string | null | undefined): string {
  for (const candidate of [callbackCode, statusCode]) {
    const code = normalizeCode(candidate);
    if (REFERENCE_CODE_PATTERN.test(code)) {
      return code;
    }
  }

  return '';
}

export const REFERENCE_CODE_COPIED = tk('Copied.');
export const REFERENCE_CODE_COPY_FAILED = tk('Copy failed. Select the code and copy it by hand.');

export async function copyReferenceCode(code: string, writeText: (value: string) => Promise<void>): Promise<string> {
  try {
    await writeText(code);
    return t(REFERENCE_CODE_COPIED);
  } catch {
    return t(REFERENCE_CODE_COPY_FAILED);
  }
}
