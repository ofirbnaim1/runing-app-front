// S10-02: health declaration endpoints (athlete signs, coaches read status and documents).
import { apiClient } from './client';

export type HealthDeclarationStatus = 'valid' | 'expired' | 'missing';

export interface HealthDeclarationQuestionDto {
  id: string;
  textHe: string;
}

export interface HealthDeclarationTextDto {
  version: string;
  /** True until a lawyer-approved text replaces the draft. */
  draft: boolean;
  isMinor: boolean;
  validMonths: number;
  textHe: string;
  questions: HealthDeclarationQuestionDto[];
}

export interface HealthDeclarationGuardianDto {
  name: string;
  phone: string;
  relation: string;
  /** Base64 PNG without the data: prefix. */
  signaturePng: string;
}

export interface SignHealthDeclarationRequestDto {
  version: string;
  answers: Array<{ id: string; answer: boolean }>;
  fullName: string;
  signatureKind: 'drawn' | 'typed';
  signaturePng?: string;
  guardian?: HealthDeclarationGuardianDto;
  deviceId: string;
  clientRequestId: string;
  clientTimeIso: string;
}

export interface SignHealthDeclarationResponseDto {
  declarationId: string;
  signedAtUtc: string;
  validUntil: string;
  textVersion: string;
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

export interface CoachHealthDeclarationDetailDto extends MyHealthDeclarationDto {
  athleteId?: string;
  fullName?: string;
  isMinor?: boolean;
  answers?: Array<{ id: string; textHe?: string; answer: boolean }>;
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

export async function fetchHealthDeclarationStatuses() {
  const response = await apiClient.get<CoachHealthDeclarationStatusDto[]>('/api/coach/health-declarations/status');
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
  const response = await apiClient.get<Blob>(`/api/coach/athletes/${encodeURIComponent(athleteId)}/health-declaration/document`, { responseType: 'blob' });
  return response.data;
}
