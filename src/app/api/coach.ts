import { apiClient } from './client';
import type {
  AthleteProfileDto,
  AthleteProfileImageUploadUrlResponseDto,
  AthleteProfileListResponseDto,
  CreateAthleteProfileImageUploadUrlRequestDto,
  CreateAthleteProfileRequestDto,
  UpdateAthleteProfileRequestDto,
} from './planning-contracts';

export async function fetchCoachAthletes(coachEmail: string) {
  const response = await apiClient.get<AthleteProfileListResponseDto>('/api/coach/athletes', {
    params: { coachEmail },
  });

  return response.data;
}

export async function fetchCoachAthlete(coachEmail: string, athleteId: string) {
  const response = await apiClient.get<AthleteProfileDto>(`/api/coach/athletes/${athleteId}`, {
    params: { coachEmail },
  });

  return response.data;
}

export async function createCoachAthlete(payload: CreateAthleteProfileRequestDto) {
  const response = await apiClient.post<AthleteProfileDto>('/api/coach/athletes', payload);
  return response.data;
}

export async function requestCoachAthleteProfileImageUploadUrl(
  payload: CreateAthleteProfileImageUploadUrlRequestDto,
) {
  const response = await apiClient.post<AthleteProfileImageUploadUrlResponseDto>(
    '/api/coach/athlete-profile-images/upload-url',
    payload,
  );

  return response.data;
}

export async function updateCoachAthlete(athleteId: string, payload: UpdateAthleteProfileRequestDto) {
  const response = await apiClient.put<AthleteProfileDto>(`/api/coach/athletes/${athleteId}`, payload);
  return response.data;
}

export async function deleteCoachAthlete(coachEmail: string, athleteId: string) {
  const response = await apiClient.delete<AthleteProfileDto>(`/api/coach/athletes/${athleteId}`, {
    params: { coachEmail },
  });

  return response.data;
}
