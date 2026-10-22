import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { estimateWorkoutForAthlete } from './athlete-estimate.ts';
import type { CoachBoardAthlete } from './board-grid.ts';
import { weekEffect, type WeekEffect } from './library-focus.ts';

type WeekTotals = Parameters<typeof weekEffect>[0];

export type CompareRow = {
  athleteId: string;
  name: string;
  meters: number | null;
  seconds: number | null;
  mainPace: number | null;
  week: WeekEffect | null;
  /** The week would end more than 10% above the athlete's weekly target. */
  over: boolean;
};

/** H3: one Library workout computed for every athlete on the board, with what it does to each one's week. */
export function compareWorkoutForAthletes(
  steps: ReadonlyArray<WorkoutStep>,
  athletes: ReadonlyArray<CoachBoardAthlete>,
  weekOf: (athleteId: string) => WeekTotals,
): CompareRow[] {
  return athletes.map((athlete) => {
    const estimate = athlete.pace ? estimateWorkoutForAthlete(steps, athlete.pace) : null;
    const complete = estimate?.status === 'complete';
    const meters = complete ? estimate.meters : null;
    const week = weekEffect(weekOf(athlete.athleteId), meters);
    return {
      athleteId: athlete.athleteId,
      name: athlete.name,
      meters,
      seconds: complete ? estimate.seconds : null,
      mainPace: estimate?.parts.main?.avgPace ?? null,
      week,
      over: week?.targetKm != null && week.afterKm > week.targetKm * 1.1,
    };
  });
}
