export type AthleteProfileStatus = 'active' | 'archived' | string;

export interface PersonalBestsDto {
  fiveKm: number | null;
  tenKm: number | null;
  halfMarathon: number | null;
  marathon: number | null;
}

export interface AthleteProfileDto {
  athleteId: string;
  coachEmail: string;
  firstName: string;
  lastName: string;
  displayName: string;
  email: string;
  phone: string;
  address: string;
  workplaceName: string;
  profileImageUrl: string;
  personalBests: PersonalBestsDto;
  base10kPaceSeconds: number | null;
  maxHr: number | null;
  status: AthleteProfileStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AthleteProfileListResponseDto {
  items: AthleteProfileDto[];
}

export interface AthleteProfileUpsertRequestDto {
  coachEmail: string;
  firstName: string;
  lastName: string;
  displayName: string;
  email: string;
  phone: string;
  address: string;
  workplaceName: string;
  profileImageUrl: string;
  personalBests: PersonalBestsDto;
  base10kPaceSeconds: number | null;
  maxHr: number | null;
}

export type CreateAthleteProfileRequestDto = AthleteProfileUpsertRequestDto;
export type UpdateAthleteProfileRequestDto = AthleteProfileUpsertRequestDto;

export interface CreateAthleteProfileImageUploadUrlRequestDto {
  coachEmail: string;
  fileName: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  fileSizeBytes: number;
}

export interface AthleteProfileImageUploadUrlResponseDto {
  uploadUrl: string;
  objectKey: string;
  profileImageUrl: string;
}
