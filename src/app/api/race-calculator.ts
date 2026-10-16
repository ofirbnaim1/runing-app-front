import { apiClient } from './client';
import type { VdotPaceRowDto } from './contracts';

// POST /api/coach/tools/race-calculator (coach / admin / owner only). Own file so it does not
// collide with the large planning contracts; it mirrors RaceCalculatorResponse in the backend.

export type RaceCalculatorRequestDto =
  | { distanceMeters: number; timeSeconds: number }
  | { vdot: number };

export interface RaceEquivalentDto {
  key: string;
  distanceMeters: number;
  timeSeconds: number;
  paceSecondsPerKm: number;
  /** table | interpolated | formula */
  basis: string;
}

export interface RaceCalculatorResponseDto {
  vdot: number;
  tableVdot: number;
  /** result | vdot */
  source: string;
  outOfRange: boolean;
  method: string;
  equivalents: RaceEquivalentDto[];
  paceTable: VdotPaceRowDto[];
}

export async function calculateRace(request: RaceCalculatorRequestDto) {
  const response = await apiClient.post<RaceCalculatorResponseDto>('/api/coach/tools/race-calculator', request);
  return response.data;
}
