// S10-02: pure helpers for the health-declaration gate: who must sign, the device id, the 428 check,
// the route gate and the form rules. No React imports, so they run under `node --test`.
import { t, tk } from '../i18n/i18n.ts';
import type { AuthMeDto } from '../api/contracts';
import type { HealthDeclarationStatus, HealthDeclarationTextDto, SignHealthDeclarationRequestDto } from '../api/health-declaration';

export const HEALTH_DECLARATION_PATH = '/health-declaration';
export const DEVICE_ID_STORAGE_KEY = 'runningapp.deviceId';
export const HEALTH_DECLARATION_REQUIRED_CODE = 'health_declaration_required';

/** Athletes only: the server says so in auth/me (it is always false while enforcement is off). */
export function isHealthDeclarationRequired(auth: Pick<AuthMeDto, 'healthDeclaration'> | null | undefined): boolean {
  return Boolean(auth?.healthDeclaration?.required);
}

type HttpErrorLike = { response?: { status?: number; data?: unknown } };

/** HTTP 428 with the contract code: the server blocked a call because the athlete has not signed. */
export function isHealthDeclarationRequiredError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as HttpErrorLike;
  if (candidate.response?.status !== 428) return false;
  const data = candidate.response.data;
  // The backend sends a flat `code` and also the usual envelope { error: { code } }; accept either.
  const body = data && typeof data === 'object' ? (data as { code?: unknown; error?: { code?: unknown } }) : {};
  const code = body.code ?? body.error?.code;
  return typeof code === 'string' && code.toLowerCase() === HEALTH_DECLARATION_REQUIRED_CODE;
}

/** The auth context after a 428: the gate is closed again until the athlete signs. */
export function withHealthDeclarationRequired(auth: AuthMeDto): AuthMeDto {
  const current = auth.healthDeclaration;
  if (current?.required) return auth;
  return {
    ...auth,
    healthDeclaration: current
      ? { ...current, required: true, reason: current.reason ?? 'missing' }
      : { required: true, reason: 'missing', currentVersion: '', status: 'missing' },
  };
}

export type GateRedirect = '/change-password' | typeof HEALTH_DECLARATION_PATH | null;

/** Which forced screen (if any) a signed-in person must be sent to before anything else. */
export function resolveGateRedirect(auth: AuthMeDto | null | undefined, pathname: string): GateRedirect {
  if (auth?.mustChangePassword) return pathname === '/change-password' ? null : '/change-password';
  if (isHealthDeclarationRequired(auth) && pathname !== HEALTH_DECLARATION_PATH) return HEALTH_DECLARATION_PATH;
  return null;
}

/** True while the person is stuck on a forced screen: no bottom nav, no side rail, no top bar. */
export function isOnForcedScreen(auth: AuthMeDto | null | undefined, pathname: string): boolean {
  if (pathname === '/change-password' && auth?.mustChangePassword) return true;
  return pathname === HEALTH_DECLARATION_PATH && isHealthDeclarationRequired(auth);
}

function randomId(): string {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (array: Uint8Array) => Uint8Array } }).crypto;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  const bytes = new Uint8Array(16);
  if (cryptoApi?.getRandomValues) cryptoApi.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function newClientRequestId(): string {
  return randomId();
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

let sessionDeviceId = '';

/**
 * A random id that stays on this device (localStorage). Storage can throw or be unavailable:
 * the id then lasts for this session only.
 */
export function getDeviceId(storage?: StorageLike | null): string {
  let store: StorageLike | null = null;
  try {
    store = storage === undefined ? (globalThis.localStorage ?? null) : storage;
  } catch {
    store = null;
  }
  try {
    const existing = store?.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.trim()) return existing.trim();
  } catch {
    // fall through and create one
  }
  const created = sessionDeviceId || randomId();
  sessionDeviceId = created;
  try {
    store?.setItem(DEVICE_ID_STORAGE_KEY, created);
  } catch {
    // Blocked storage: the id then lasts for this session only.
  }
  return created;
}

export const STATUS_LABELS: Record<HealthDeclarationStatus, string> = {
  valid: tk('Signed'),
  expired: tk('Expired'),
  missing: tk('Missing'),
};

export function statusLabel(status: string | null | undefined): string {
  return status === 'valid' || status === 'expired' || status === 'missing' ? t(STATUS_LABELS[status]) : t('Missing');
}

export type DeclarationForm = {
  answers: Record<string, boolean | undefined>;
  fullName: string;
  signatureKind: 'drawn' | 'typed';
  /** Base64 PNG without the data: prefix, or '' while nothing is drawn. */
  signaturePng: string;
  consent: boolean;
  guardian: { name: string; phone: string; relation: string; signaturePng: string };
};

export function emptyDeclarationForm(): DeclarationForm {
  return {
    answers: {},
    fullName: '',
    signatureKind: 'drawn',
    signaturePng: '',
    consent: false,
    guardian: { name: '', phone: '', relation: '', signaturePng: '' },
  };
}

/** The data: prefix is not part of the contract. */
export function stripDataUrlPrefix(dataUrl: string): string {
  return dataUrl.replace(/^data:image\/png;base64,/, '');
}

export type DeclarationProblem = 'answers' | 'name' | 'signature' | 'consent' | 'guardian';

/** Everything that still blocks "Sign and continue". Empty means the form can be sent. */
export function declarationProblems(text: Pick<HealthDeclarationTextDto, 'questions' | 'isMinor'>, form: DeclarationForm): DeclarationProblem[] {
  const problems: DeclarationProblem[] = [];
  if (text.questions.some((question) => form.answers[question.id] === undefined)) problems.push('answers');
  if (form.fullName.trim().length < 2) problems.push('name');
  if (form.signatureKind === 'drawn' && !form.signaturePng) problems.push('signature');
  if (!form.consent) problems.push('consent');
  if (text.isMinor) {
    const guardian = form.guardian;
    if (!guardian.name.trim() || !guardian.phone.trim() || !guardian.relation.trim() || !guardian.signaturePng) problems.push('guardian');
  }
  return problems;
}

export function buildDeclarationRequest(
  text: Pick<HealthDeclarationTextDto, 'version' | 'questions' | 'isMinor'>,
  form: DeclarationForm,
  meta: { deviceId: string; clientRequestId: string; now?: Date },
): SignHealthDeclarationRequestDto {
  const request: SignHealthDeclarationRequestDto = {
    version: text.version,
    answers: text.questions.map((question) => ({ id: question.id, answer: form.answers[question.id] === true })),
    fullName: form.fullName.trim(),
    signatureKind: form.signatureKind,
    deviceId: meta.deviceId,
    clientRequestId: meta.clientRequestId,
    clientTimeIso: (meta.now ?? new Date()).toISOString(),
  };
  if (form.signatureKind === 'drawn') request.signaturePng = form.signaturePng;
  if (text.isMinor) {
    request.guardian = {
      name: form.guardian.name.trim(),
      phone: form.guardian.phone.trim(),
      relation: form.guardian.relation.trim(),
      signaturePng: form.guardian.signaturePng,
    };
  }
  return request;
}
