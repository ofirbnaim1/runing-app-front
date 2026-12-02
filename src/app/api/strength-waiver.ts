// The one-time declaration an athlete signs before the strength workouts (backend: api/me/strength-waiver).
import { apiClient } from './client';

export interface StrengthWaiverDto {
  version: string;
  titleHe: string;
  /** The coach's own words above the clauses. */
  introHe: string[];
  leadHe: string;
  clausesHe: string[];
  /** True once the current version is signed. */
  signed: boolean;
  signedAtUtc?: string | null;
}

export interface SignStrengthWaiverRequestDto {
  version: string;
  fullName: string;
  /** Digits only; the server pads to 9 and checks the check digit. */
  nationalId: string;
  /** Base64 PNG without the data: prefix. */
  signaturePng: string;
  clientRequestId: string;
  deviceId: string;
  clientTimeIso: string;
}

export async function fetchStrengthWaiver() {
  const response = await apiClient.get<StrengthWaiverDto>('/api/me/strength-waiver');
  return response.data;
}

export async function signStrengthWaiver(payload: SignStrengthWaiverRequestDto) {
  const response = await apiClient.post<StrengthWaiverDto>('/api/me/strength-waiver', payload);
  return response.data;
}
