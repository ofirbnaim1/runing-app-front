// S10-02: health declaration endpoints (athlete signs, coaches read status and documents).
// v2: a medical questionnaire (part A), a declaration (part B), a national id and, after any "yes", a medical
// certificate that the coach approves or sends back.
import { repairBase64Blob } from '../utils/binaryBlob.ts';
import { apiClient } from './client';

export type HealthDeclarationStatus = 'valid' | 'pending_review' | 'rejected' | 'expired' | 'missing';

export interface HealthDeclarationQuestionDto {
  id: string;
  textHe: string;
  /** A small note under the question ("answer no if it does not apply to you"). */
  hintHe?: string | null;
}

export interface HealthDeclarationTextDto {
  version: string;
  /** True until a lawyer-approved text replaces the draft. */
  draft: boolean;
  isMinor: boolean;
  validMonths: number;
  /** The whole of part B as one string (kept for the text hash and older clients). */
  textHe: string;
  questions: HealthDeclarationQuestionDto[];
  questionsTitleHe?: string | null;
  /** The paragraphs above the questions. */
  questionsIntroHe?: string[] | null;
  declarationTitleHe?: string | null;
  declarationLeadHe?: string | null;
  /** The numbered clauses of part B. */
  clausesHe?: string[] | null;
  guardianTextHe?: string | null;
}

export interface HealthDeclarationGuardianDto {
  name: string;
  phone: string;
  relation: string;
  /** Base64 PNG without the data: prefix. */
  signaturePng: string;
}

export type MedicalCertificateContentType = 'image/jpeg' | 'image/png' | 'application/pdf';

export interface MedicalCertificateUploadDto {
  /** Base64 without the data: prefix. */
  contentBase64: string;
  contentType: MedicalCertificateContentType;
  fileName: string;
  /** yyyy-MM-dd */
  issuedOn: string;
}

export interface SignHealthDeclarationRequestDto {
  version: string;
  answers: Array<{ id: string; answer: boolean }>;
  fullName: string;
  /** Digits only; the server pads to 9 and checks the check digit. */
  nationalId: string;
  signatureKind: 'drawn' | 'typed';
  signaturePng?: string;
  guardian?: HealthDeclarationGuardianDto;
  /** Required when any answer is "yes", left out otherwise. */
  medicalCertificate?: MedicalCertificateUploadDto;
  deviceId: string;
  clientRequestId: string;
  clientTimeIso: string;
}

export interface SignHealthDeclarationResponseDto {
  declarationId: string;
  signedAtUtc: string;
  validUntil: string;
  textVersion: string;
  /** pending_review when a "yes" answer waits for the coach. */
  status?: HealthDeclarationStatus | null;
}

export interface MyHealthDeclarationDto {
  declarationId: string;
  textVersion: string;
  signedAtUtc: string;
  validUntil: string;
  status: HealthDeclarationStatus;
}

export interface CoachHealthDeclarationStatusDto {
  athleteId: string;
  status: HealthDeclarationStatus;
  signedAtUtc?: string | null;
  validUntil?: string | null;
}

export interface HealthDeclarationAnswerDto {
  id: string;
  textHe?: string;
  answer: boolean;
}

export interface HealthDeclarationReviewDto {
  decision: 'approved' | 'rejected';
  reviewedAtUtc: string;
  reviewedBy?: string | null;
  note?: string | null;
}

export interface HealthDeclarationCertificateInfoDto {
  issuedOn: string;
  fileName?: string | null;
  contentType?: string | null;
}

export interface CoachHealthDeclarationDetailDto extends MyHealthDeclarationDto {
  athleteId?: string;
  fullName?: string;
  isMinor?: boolean;
  signatureKind?: 'drawn' | 'typed' | null;
  nationalIdLast4?: string | null;
  answers?: HealthDeclarationAnswerDto[];
  medicalCertificate?: HealthDeclarationCertificateInfoDto | null;
  review?: HealthDeclarationReviewDto | null;
}

/** One athlete of the club in the coach list. The fields after `canViewDetails` arrive only when it is true. */
export interface CoachHealthDeclarationRowDto {
  athleteId: string;
  athleteName: string;
  athleteEmail?: string | null;
  status: HealthDeclarationStatus;
  signedAtUtc?: string | null;
  validUntil?: string | null;
  yesCount?: number | null;
  hasMedicalCertificate?: boolean;
  medicalCertificateIssuedOn?: string | null;
  review?: HealthDeclarationReviewDto | null;
  canViewDetails: boolean;
  /** Not in the contract's list rows; used when the backend sends it, otherwise the detail endpoint gives it. */
  declarationId?: string | null;
  answers?: HealthDeclarationAnswerDto[];
  nationalIdLast4?: string | null;
  fullName?: string | null;
  signatureKind?: 'drawn' | 'typed' | null;
  isMinor?: boolean;
}

export interface CoachHealthDeclarationListDto {
  items: CoachHealthDeclarationRowDto[];
  textVersion?: string;
  validMonths?: number;
}

export interface ReviewHealthDeclarationRequestDto {
  declarationId: string;
  decision: 'approved' | 'rejected';
  note?: string;
}

export interface ReviewHealthDeclarationResponseDto {
  status: HealthDeclarationStatus;
  reviewedAtUtc: string;
}

function statusOf(error: unknown): number | undefined {
  return (error as { response?: { status?: number } } | null)?.response?.status;
}

export async function fetchHealthDeclarationText() {
  const response = await apiClient.get<HealthDeclarationTextDto>('/api/me/health-declaration/text');
  return response.data;
}

export async function signHealthDeclaration(payload: SignHealthDeclarationRequestDto) {
  const response = await apiClient.post<SignHealthDeclarationResponseDto>('/api/me/health-declaration', payload);
  return response.data;
}

/** The latest declaration of the signed-in athlete, or null when there is none (404). */
export async function fetchMyHealthDeclaration() {
  try {
    const response = await apiClient.get<MyHealthDeclarationDto>('/api/me/health-declaration');
    return response.data;
  } catch (error) {
    if (statusOf(error) === 404) return null;
    throw error;
  }
}

// API Gateway returns a binary body as base64 text unless the request's first Accept type is a binary media type.
const BINARY_ACCEPT = 'application/pdf, image/png, image/jpeg, */*';

async function fetchFile(url: string) {
  const response = await apiClient.get<Blob>(url, { responseType: 'blob', headers: { Accept: BINARY_ACCEPT } });
  return repairBase64Blob(response.data);
}

/** The athlete's own signed document (PDF, or the printable HTML snapshot). */
export async function fetchMyHealthDeclarationDocument() {
  return fetchFile('/api/me/health-declaration/document');
}

export async function fetchHealthDeclarationStatuses() {
  const response = await apiClient.get<CoachHealthDeclarationStatusDto[]>('/api/coach/health-declarations/status');
  return response.data;
}

/** Every active athlete of the club with the status; details only for the athletes this coach may open. */
export async function fetchCoachHealthDeclarations() {
  const response = await apiClient.get<CoachHealthDeclarationListDto>('/api/coach/health-declarations');
  return response.data;
}

/** null when the athlete never signed (404). A 403 means this coach may only see the status. */
export async function fetchAthleteHealthDeclaration(athleteId: string) {
  try {
    const response = await apiClient.get<CoachHealthDeclarationDetailDto>(`/api/coach/athletes/${encodeURIComponent(athleteId)}/health-declaration`);
    return response.data;
  } catch (error) {
    if (statusOf(error) === 404) return null;
    throw error;
  }
}

/** The signed document: a PDF, or a printable HTML snapshot (the Content-Type tells which). */
export async function fetchAthleteHealthDeclarationDocument(athleteId: string) {
  return fetchFile(`/api/coach/athletes/${encodeURIComponent(athleteId)}/health-declaration/document`);
}

/** The medical certificate file the athlete attached (image or PDF). */
export async function fetchAthleteMedicalCertificate(athleteId: string) {
  return fetchFile(`/api/coach/athletes/${encodeURIComponent(athleteId)}/health-declaration/medical-certificate`);
}

/** The coach approves the certificate, or asks for another one. Idempotent for the same decision. */
export async function reviewHealthDeclaration(athleteId: string, payload: ReviewHealthDeclarationRequestDto) {
  const response = await apiClient.post<ReviewHealthDeclarationResponseDto>(`/api/coach/athletes/${encodeURIComponent(athleteId)}/health-declaration/review`, payload);
  return response.data;
}
