import { t } from '../i18n/i18n.ts';
import { Athlete, AthleteStats } from '../data/athletes';

export interface AthleteMatch {
  athlete: Athlete;
  matchScore: number; // 0-100
  matchReasons: string[];
}

export interface SuggestedGroup {
  id: string;
  name: string;
  athletes: Athlete[];
  avgMatchScore: number;
  characteristics: string[];
}

// Calculate similarity score between two athletes
export function calculateMatchScore(athlete1: Athlete, athlete2: Athlete, workoutType?: string): number {
  const stats1 = athlete1.stats;
  const stats2 = athlete2.stats;

  // Weight factors for different metrics
  const weights = {
    pace: 0.35,
    consistency: 0.25,
    heartRate: 0.15,
    volume: 0.15,
    workoutType: 0.10,
  };

  // Pace similarity (normalized to 0-100)
  const paceDiff = Math.abs(stats1.avgPace - stats2.avgPace);
  const paceScore = Math.max(0, 100 - (paceDiff / 2) * 100); // 2 min/km difference = 0 score

  // Consistency similarity
  const consistencyDiff = Math.abs(stats1.paceConsistency - stats2.paceConsistency);
  const consistencyScore = Math.max(0, 100 - consistencyDiff);

  // Heart rate similarity
  const hrDiff = Math.abs(stats1.avgHeartRate - stats2.avgHeartRate);
  const hrScore = Math.max(0, 100 - (hrDiff / 30) * 100); // 30 bpm difference = 0 score

  // Weekly volume similarity
  const volumeDiff = Math.abs(stats1.weeklyVolume - stats2.weeklyVolume);
  const volumeScore = Math.max(0, 100 - (volumeDiff / 40) * 100); // 40 km difference = 0 score

  // Workout type preference similarity
  let workoutTypeScore = 0;
  if (workoutType) {
    const athlete1Prefers = stats1.preferredTypes.includes(workoutType as any);
    const athlete2Prefers = stats2.preferredTypes.includes(workoutType as any);
    workoutTypeScore = athlete1Prefers && athlete2Prefers ? 100 : 0;
  } else {
    // Calculate overlap in preferred workout types
    const commonTypes = stats1.preferredTypes.filter(type => stats2.preferredTypes.includes(type));
    workoutTypeScore = (commonTypes.length / Math.max(stats1.preferredTypes.length, stats2.preferredTypes.length)) * 100;
  }

  // Calculate weighted average
  const totalScore =
    paceScore * weights.pace +
    consistencyScore * weights.consistency +
    hrScore * weights.heartRate +
    volumeScore * weights.volume +
    workoutTypeScore * weights.workoutType;

  return Math.round(totalScore);
}

// Find similar athletes
export function findSimilarAthletes(
  targetAthlete: Athlete,
  allAthletes: Athlete[],
  workoutType?: string,
  limit: number = 3
): AthleteMatch[] {
  const matches: AthleteMatch[] = [];

  for (const athlete of allAthletes) {
    if (athlete.id === targetAthlete.id) continue;

    const matchScore = calculateMatchScore(targetAthlete, athlete, workoutType);
    const matchReasons = generateMatchReasons(targetAthlete, athlete, workoutType);

    matches.push({
      athlete,
      matchScore,
      matchReasons,
    });
  }

  // Sort by match score descending and take top N
  return matches.sort((a, b) => b.matchScore - a.matchScore).slice(0, limit);
}

// Generate reasons for match
function generateMatchReasons(athlete1: Athlete, athlete2: Athlete, workoutType?: string): string[] {
  const reasons: string[] = [];
  const stats1 = athlete1.stats;
  const stats2 = athlete2.stats;

  // Pace similarity
  const paceDiff = Math.abs(stats1.avgPace - stats2.avgPace);
  if (paceDiff < 0.3) {
    reasons.push(t('Very similar pace'));
  } else if (paceDiff < 0.6) {
    reasons.push(t('Similar pace'));
  }

  // Consistency
  const consistencyDiff = Math.abs(stats1.paceConsistency - stats2.paceConsistency);
  if (consistencyDiff < 5) {
    reasons.push(t('Similar consistency'));
  }

  // Heart rate
  const hrDiff = Math.abs(stats1.avgHeartRate - stats2.avgHeartRate);
  if (hrDiff < 10) {
    reasons.push(t('Similar HR zones'));
  }

  // Volume
  const volumeDiff = Math.abs(stats1.weeklyVolume - stats2.weeklyVolume);
  if (volumeDiff < 10) {
    reasons.push(t('Similar weekly volume'));
  }

  // Workout type preference
  if (workoutType) {
    const bothPrefer = stats1.preferredTypes.includes(workoutType as any) &&
                       stats2.preferredTypes.includes(workoutType as any);
    if (bothPrefer) {
      reasons.push(t('Both prefer {type}', { type: t(workoutType) }));
    }
  }

  return reasons;
}

// Auto-group athletes based on similarity
export function suggestGroups(
  athletes: Athlete[],
  workoutType?: string,
  minGroupSize: number = 3,
  maxGroupSize: number = 5
): SuggestedGroup[] {
  const groups: SuggestedGroup[] = [];
  const assigned = new Set<string>();

  // Sort athletes by pace (fastest to slowest)
  const sortedAthletes = [...athletes].sort((a, b) => a.stats.avgPace - b.stats.avgPace);

  let groupIndex = 1;

  for (const athlete of sortedAthletes) {
    if (assigned.has(athlete.id)) continue;

    // Start a new group with this athlete
    const groupMembers: Athlete[] = [athlete];
    assigned.add(athlete.id);

    // Find similar athletes to add to this group
    const candidates = sortedAthletes.filter(a => !assigned.has(a.id));

    for (const candidate of candidates) {
      if (groupMembers.length >= maxGroupSize) break;

      // Check if candidate is similar to all current group members
      const matchScores = groupMembers.map(member =>
        calculateMatchScore(member, candidate, workoutType)
      );
      const avgMatchScore = matchScores.reduce((sum, score) => sum + score, 0) / matchScores.length;

      // If average match score is above threshold, add to group
      if (avgMatchScore >= 60) {
        groupMembers.push(candidate);
        assigned.add(candidate.id);
      }
    }

    // Only create group if minimum size is met
    if (groupMembers.length >= minGroupSize) {
      const paces = groupMembers.map(m => m.stats.avgPace);
      const avgPace = paces.reduce((sum, p) => sum + p, 0) / paces.length;

      const volumes = groupMembers.map(m => m.stats.weeklyVolume);
      const avgVolume = volumes.reduce((sum, v) => sum + v, 0) / volumes.length;

      const characteristics: string[] = [];

      // Determine pace level
      if (avgPace < 4.5) {
        characteristics.push(t('Elite pace'));
      } else if (avgPace < 5.0) {
        characteristics.push(t('Advanced pace'));
      } else if (avgPace < 5.5) {
        characteristics.push(t('Intermediate pace'));
      } else {
        characteristics.push(t('Developing pace'));
      }

      // Volume level
      if (avgVolume > 55) {
        characteristics.push(t('High volume'));
      } else if (avgVolume > 45) {
        characteristics.push(t('Moderate volume'));
      } else {
        characteristics.push(t('Lower volume'));
      }

      // Calculate average match score within group
      let totalMatchScore = 0;
      let comparisons = 0;
      for (let i = 0; i < groupMembers.length; i++) {
        for (let j = i + 1; j < groupMembers.length; j++) {
          totalMatchScore += calculateMatchScore(groupMembers[i], groupMembers[j], workoutType);
          comparisons++;
        }
      }
      const avgMatchScore = comparisons > 0 ? Math.round(totalMatchScore / comparisons) : 0;

      groups.push({
        id: `group-${groupIndex}`,
        name: t('Group {letter}', { letter: String.fromCharCode(64 + groupIndex) }), // A, B, C...
        athletes: groupMembers,
        avgMatchScore,
        characteristics,
      });

      groupIndex++;
    }
  }

  return groups;
}
