// S10-02: pure helpers for the health-declaration gate: who must sign, the device id, the 428 check,
// the route gate and the form rules. No React imports, so they run under `node --test`.
import { t, tk } from '../i18n/i18n.ts';
import type { AuthMeDto } from '../api/contracts';
import { isOnboardingRequired, ONBOARDING_PATH } from './onboarding.ts';
import type { HealthDeclarationStatus, HealthDeclarationTextDto, MedicalCertificateContentType, SignHealthDeclarationRequestDto } from '../api/health-declaration';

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

export type GateRedirect = '/change-password' | typeof HEALTH_DECLARATION_PATH | typeof ONBOARDING_PATH | null;

/** Which forced screen (if any) a signed-in person must be sent to before anything else. */
export function resolveGateRedirect(auth: AuthMeDto | null | undefined, pathname: string): GateRedirect {
  if (auth?.mustChangePassword) return pathname === '/change-password' ? null : '/change-password';
  if (isHealthDeclarationRequired(auth)) return pathname === HEALTH_DECLARATION_PATH ? null : HEALTH_DECLARATION_PATH;
  // A new athlete's first run (Garmin, latest result, notifications); the Garmin screens are outside the gate.
  if (isOnboardingRequired(auth) && pathname !== ONBOARDING_PATH) return ONBOARDING_PATH;
  return null;
}

/** True while the person is stuck on a forced screen: no bottom nav, no side rail, no top bar. */
export function isOnForcedScreen(auth: AuthMeDto | null | undefined, pathname: string): boolean {
  if (pathname === '/change-password' && auth?.mustChangePassword) return true;
  if (pathname === ONBOARDING_PATH && isOnboardingRequired(auth)) return true;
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
  valid: tk('Valid'),
  pending_review: tk('Medical certificate to review'),
  rejected: tk('Another certificate requested'),
  expired: tk('Expired'),
  missing: tk('Not filled in'),
};

/** What the athlete sees about their own declaration. */
export const ATHLETE_STATUS_LABELS: Record<HealthDeclarationStatus, string> = {
  valid: tk('Valid'),
  pending_review: tk('Waiting for your coach to approve'),
  rejected: tk('Another certificate requested'),
  expired: tk('Expired'),
  missing: tk('Not signed yet'),
};

const KNOWN_STATUSES = Object.keys(STATUS_LABELS) as HealthDeclarationStatus[];

/** An unknown status counts as missing: the safest reading for a coach. */
export function normalizeStatus(status: string | null | undefined): HealthDeclarationStatus {
  return KNOWN_STATUSES.includes(status as HealthDeclarationStatus) ? (status as HealthDeclarationStatus) : 'missing';
}

export function statusLabel(status: string | null | undefined): string {
  return t(STATUS_LABELS[normalizeStatus(status)]);
}

export function athleteStatusLabel(status: string | null | undefined): string {
  return t(ATHLETE_STATUS_LABELS[normalizeStatus(status)]);
}

// ---------------------------------------------------------------------------------------------
// Coach screen: filters, counts and order

export const HEALTH_FILTERS = ['all', 'valid', 'review', 'missing', 'expired'] as const;
export type HealthFilter = (typeof HEALTH_FILTERS)[number];

/**
 * The chip a status belongs to. "Sent back" (rejected) waits for the athlete to submit again, so it sits with
 * the ones who have not filled in a valid declaration; its own status badge on the row says why.
 */
export function healthFilterOf(status: string | null | undefined): Exclude<HealthFilter, 'all'> {
  switch (normalizeStatus(status)) {
    case 'valid': return 'valid';
    case 'pending_review': return 'review';
    case 'expired': return 'expired';
    default: return 'missing';
  }
}

export function matchesHealthFilter(status: string | null | undefined, filter: HealthFilter): boolean {
  return filter === 'all' || healthFilterOf(status) === filter;
}

export function countByHealthFilter(rows: ReadonlyArray<{ status: string | null | undefined }>): Record<HealthFilter, number> {
  const counts: Record<HealthFilter, number> = { all: rows.length, valid: 0, review: 0, missing: 0, expired: 0 };
  rows.forEach((row) => { counts[healthFilterOf(row.status)] += 1; });
  return counts;
}

/** Rows that need the coach first: a certificate to check, then who has not filled in, then who expired, then the valid ones. */
const STATUS_PRIORITY: Record<HealthDeclarationStatus, number> = { pending_review: 0, rejected: 1, missing: 2, expired: 3, valid: 4 };

export function sortHealthRows<T extends { status: string | null | undefined; athleteName?: string | null }>(rows: ReadonlyArray<T>): T[] {
  return [...rows].sort((a, b) =>
    STATUS_PRIORITY[normalizeStatus(a.status)] - STATUS_PRIORITY[normalizeStatus(b.status)]
    || (a.athleteName ?? '').localeCompare(b.athleteName ?? '', 'he'));
}

/** "••••1234": the id is never shown in full on the coach screen. */
export function maskNationalId(last4: string | null | undefined): string {
  const digits = (last4 ?? '').replace(/\D/g, '').slice(-4);
  return digits ? `••••${digits}` : '';
}

/** Where the coach screen lives. */
export const COACH_HEALTH_DECLARATIONS_PATH = '/planning/health-declarations';

/** The coach screen, with one athlete's row open when an id is given. */
export function coachHealthDeclarationLink(athleteId?: string | null): string {
  return athleteId ? `${COACH_HEALTH_DECLARATIONS_PATH}?athleteId=${encodeURIComponent(athleteId)}` : COACH_HEALTH_DECLARATIONS_PATH;
}

// ---------------------------------------------------------------------------------------------
// Dates

export function localIsoDay(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoDay(iso: string): { year: number; month: number; day: number } | null {
  const match = ISO_DAY.exec((iso ?? '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return { year, month, day };
}

/** yyyy-MM-dd plus whole calendar months; the day is clamped to the end of a shorter month. */
export function addMonthsToIsoDay(iso: string, months: number): string | null {
  const parts = parseIsoDay(iso);
  if (!parts) return null;
  const index = parts.year * 12 + (parts.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = index - year * 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${year}-${pad(month + 1)}-${pad(Math.min(parts.day, lastDay))}`;
}

/** The medical certificate may be at most this many calendar months old. */
export const CERTIFICATE_MAX_AGE_MONTHS = 3;

export type CertificateDateError = 'required' | 'invalid' | 'future' | 'too_old';

/** The oldest date a certificate may carry today (inclusive). */
export function oldestCertificateDate(today: string = localIsoDay()): string | null {
  return addMonthsToIsoDay(today, -CERTIFICATE_MAX_AGE_MONTHS);
}

export function certificateDateError(issuedOn: string, today: string = localIsoDay()): CertificateDateError | null {
  const value = (issuedOn ?? '').trim();
  if (!value) return 'required';
  if (!parseIsoDay(value)) return 'invalid';
  if (value > today) return 'future';
  const oldest = oldestCertificateDate(today);
  if (oldest && value < oldest) return 'too_old';
  return null;
}

/** Whole days from `today` to `validUntil` (negative once it passed); null when the date is unreadable. */
export function daysUntilIsoDay(validUntil: string | null | undefined, today: string = localIsoDay()): number | null {
  const end = parseIsoDay((validUntil ?? '').slice(0, 10));
  const start = parseIsoDay(today);
  if (!end || !start) return null;
  return Math.round((Date.UTC(end.year, end.month - 1, end.day) - Date.UTC(start.year, start.month - 1, start.day)) / 86_400_000);
}

export const RENEWAL_REMINDER_DAYS = 30;

/** The quiet reminder on the athlete's home: the declaration still holds but ends within 30 days. */
export function isRenewalDue(
  gate: { status?: string | null; validUntil?: string | null } | null | undefined,
  today: string = localIsoDay(),
): boolean {
  if (!gate?.validUntil) return false;
  const status = normalizeStatus(gate.status);
  if (status !== 'valid' && status !== 'pending_review') return false;
  const days = daysUntilIsoDay(gate.validUntil, today);
  return days !== null && days >= 0 && days <= RENEWAL_REMINDER_DAYS;
}

// ---------------------------------------------------------------------------------------------
// National id

/** Digits only: spaces and dashes people type are dropped. */
export function normalizeNationalId(raw: string): string {
  return (raw ?? '').replace(/\D/g, '');
}

/** 5 to 9 digits, padded with zeros to 9, and the Israeli check digit (weights 1,2,1,2..., digit sums, total divisible by 10). */
export function isValidNationalId(raw: string): boolean {
  const digits = normalizeNationalId(raw);
  if (!/^\d{5,9}$/.test(digits)) return false;
  const id = digits.padStart(9, '0');
  let sum = 0;
  for (let index = 0; index < 9; index += 1) {
    let product = Number(id[index]) * ((index % 2) + 1);
    if (product > 9) product -= 9;
    sum += product;
  }
  return sum % 10 === 0;
}

export type NationalIdError = 'required' | 'invalid';

export function nationalIdError(raw: string): NationalIdError | null {
  if (!normalizeNationalId(raw)) return 'required';
  return isValidNationalId(raw) ? null : 'invalid';
}

// ---------------------------------------------------------------------------------------------
// Medical certificate file

export const CERTIFICATE_MAX_BYTES = 4 * 1024 * 1024;
export const CERTIFICATE_TYPES: readonly MedicalCertificateContentType[] = ['image/jpeg', 'image/png', 'application/pdf'];

export type CertificateFile = {
  /** Base64 without the data: prefix. */
  contentBase64: string;
  contentType: MedicalCertificateContentType;
  fileName: string;
  /** Decoded size in bytes. */
  sizeBytes: number;
};

export type CertificateFileError = 'type' | 'size';

export function decodedBase64Size(base64: string): number {
  const clean = base64.replace(/\s/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

export function certificateFileError(file: { contentType: string; sizeBytes: number }): CertificateFileError | null {
  if (!(CERTIFICATE_TYPES as readonly string[]).includes(file.contentType)) return 'type';
  return file.sizeBytes > CERTIFICATE_MAX_BYTES ? 'size' : null;
}

// ---------------------------------------------------------------------------------------------
// Error codes

const ERROR_MESSAGES: Record<string, () => string> = {
  national_id_required: () => t('Type your ID number.'),
  invalid_national_id: () => t('The ID number is not valid. Check the digits.'),
  medical_certificate_required: () => t('Attach the medical certificate to continue.'),
  invalid_medical_certificate: () => t('The certificate file could not be read. Attach a photo or a PDF of up to 4 MB.'),
  medical_certificate_too_old: () => t('The certificate must be from the last 3 months.'),
  answers_incomplete: () => t('Answer every question.'),
  unsupported_version: () => t('The declaration was updated. Reload the page and fill it in again.'),
  full_name_required: () => t('Type your full name.'),
  invalid_signature: () => t('The signature could not be saved. Sign again.'),
  guardian_required: () => t('Fill in the parent or guardian details and signature.'),
  declaration_not_latest: () => t('The athlete signed again in the meantime. Reload the list.'),
  already_reviewed: () => t('This declaration was already reviewed. Reload the list.'),
  review_not_needed: () => t('This declaration has no "yes" answers, so there is nothing to approve.'),
  note_too_long: () => t('The note is too long. Up to 500 characters.'),
};

/** The backend error code of a failed call (`{ error: { code } }` or a flat `code`), lower-cased. */
export function readHealthDeclarationErrorCode(error: unknown): string {
  const data = (error as { response?: { data?: unknown } } | null)?.response?.data;
  if (!data || typeof data !== 'object') return '';
  const body = data as { code?: unknown; error?: { code?: unknown } };
  const code = body.error?.code ?? body.code;
  return typeof code === 'string' ? code.trim().toLowerCase() : '';
}

/** The Hebrew sentence of a known error code, or null for anything else (the caller shows its generic message). */
export function healthDeclarationErrorMessage(error: unknown): string | null {
  const message = ERROR_MESSAGES[readHealthDeclarationErrorCode(error)];
  return message ? message() : null;
}

// ---------------------------------------------------------------------------------------------
// The form

export type DeclarationForm = {
  answers: Record<string, boolean | undefined>;
  fullName: string;
  /** What the person typed; the digits are checked and sent. */
  nationalId: string;
  signatureKind: 'drawn' | 'typed';
  /** Base64 PNG without the data: prefix, or '' while nothing is drawn. */
  signaturePng: string;
  /** Part B: "I read the declaration and I confirm all of its clauses". */
  consent: boolean;
  /** Needed only after a "yes" answer. */
  certificate: { file: CertificateFile | null; issuedOn: string };
  guardian: { name: string; phone: string; relation: string; signaturePng: string };
};

export function emptyDeclarationForm(): DeclarationForm {
  return {
    answers: {},
    fullName: '',
    nationalId: '',
    signatureKind: 'drawn',
    signaturePng: '',
    consent: false,
    certificate: { file: null, issuedOn: '' },
    guardian: { name: '', phone: '', relation: '', signaturePng: '' },
  };
}

/** The data: prefix is not part of the contract. */
export function stripDataUrlPrefix(dataUrl: string): string {
  return dataUrl.replace(/^data:[^;,]+;base64,/, '');
}

/** The questions answered "yes", in the order they are asked. */
export function yesQuestions<Q extends { id: string }>(questions: readonly Q[], answers: DeclarationForm['answers']): Q[] {
  return questions.filter((question) => answers[question.id] === true);
}

export type DeclarationProblem = 'answers' | 'certificate' | 'certificateDate' | 'consent' | 'name' | 'nationalId' | 'signature' | 'guardian';

/** Everything that still blocks "Sign and continue". Empty means the form can be sent. */
export function declarationProblems(
  text: Pick<HealthDeclarationTextDto, 'questions' | 'isMinor'>,
  form: DeclarationForm,
  today: string = localIsoDay(),
): DeclarationProblem[] {
  const problems: DeclarationProblem[] = [];
  if (text.questions.some((question) => form.answers[question.id] === undefined)) problems.push('answers');
  if (yesQuestions(text.questions, form.answers).length > 0) {
    if (!form.certificate.file) problems.push('certificate');
    if (certificateDateError(form.certificate.issuedOn, today)) problems.push('certificateDate');
  }
  if (!form.consent) problems.push('consent');
  if (form.fullName.trim().length < 2) problems.push('name');
  if (nationalIdError(form.nationalId)) problems.push('nationalId');
  if (form.signatureKind === 'drawn' && !form.signaturePng) problems.push('signature');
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
    nationalId: normalizeNationalId(form.nationalId),
    signatureKind: form.signatureKind,
    deviceId: meta.deviceId,
    clientRequestId: meta.clientRequestId,
    clientTimeIso: (meta.now ?? new Date()).toISOString(),
  };
  if (form.signatureKind === 'drawn') request.signaturePng = form.signaturePng;
  const file = form.certificate.file;
  if (file && yesQuestions(text.questions, form.answers).length > 0) {
    request.medicalCertificate = {
      contentBase64: file.contentBase64,
      contentType: file.contentType,
      fileName: file.fileName,
      issuedOn: form.certificate.issuedOn.trim(),
    };
  }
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
