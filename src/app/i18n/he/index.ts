import type { Dictionary } from '../i18n.ts';
import { commonHe } from './common.ts';
import { athleteTrendsHe } from './athleteTrends.ts';
import { dynamicWarmupHe } from './dynamic-warmup.ts';
import { shellHe } from './shell.ts';
import { workoutsHe } from './workouts.ts';
import { coachHe } from './coach.ts';
import { planningHe } from './planning.ts';
import { builderHe } from './builder.ts';
import { analysisHe } from './analysis.ts';
import { accuracyHe } from './accuracy.ts';
import { dayHe } from './day.ts';
import { racecalcHe } from './racecalc.ts';
import { weekHe } from './week.ts';
import { notificationsHe } from './notifications.ts';
import { shareHe } from './share.ts';
import { workoutReviewHe } from './workoutReview.ts';
import { commentsHe } from './comments.ts';
import { plansHe } from './plans.ts';
import { rangeEventsHe } from './rangeEvents.ts';
import { selectHe } from './select.ts';
import { metricsHe } from './metrics.ts';
import { bodymapHe } from './bodymap.ts';
import { healthHe } from './health.ts';
import { paymentsHe } from './payments.ts';
import { compareHe } from './compare.ts';
import { goalsHe } from './goals.ts';
import { schedulingHe } from './scheduling.ts';
import { foundationHe } from './foundation.ts';
import { homeHe } from './home.ts';
import { activityDetailsHe } from './activityDetails.ts';
import { meHe } from './me.ts';
import { todayHe } from './today.ts';
import { workoutDescriptionHe } from './workout-description.ts';
import { athleteViewHe } from './athleteView.ts';
import { athletesScreenHe } from './athletesScreen.ts';
import { weekAutofillHe } from './week-autofill.ts';
import { libraryGuideHe } from './library-guide.ts';
import { progressHe } from './progress.ts';
import { garminHistoryHe } from './garminHistory.ts';
import { historyImportHe } from './historyImport.ts';
import { onboardingHe } from './onboarding.ts';
import { intakeHe } from './intake.ts';
import { boardStudioHe } from './board-studio.ts';
import { assignFlowHe } from './assign-flow.ts';
import { libraryFamiliesHe } from './library-families.ts';
import { libraryRailHe } from './library-rail.ts';
import { mobileBoardHe } from './mobile-board.ts';
import { raceForecastHe } from './raceForecast.ts';
import { weekProposalHe } from './week-proposal.ts';
import { seasonHe } from './season.ts';
import { birthdayHe } from './birthday.ts';
import { proposalReviewHe } from './proposalReview.ts';
import { treadmillHe } from './treadmill.ts';
import { usageHe } from './usage.ts';
import { durabilityHe } from './durability.ts';
import { moveTodayHe } from './move-today.ts';

// One file per area so parallel work never collides. A key may appear in several files
// only with the identical translation (dictionary-coverage.test.ts enforces that).
export const dictionaryParts: Record<string, Dictionary> = {
  common: commonHe,
  shell: shellHe,
  workouts: workoutsHe,
  coach: coachHe,
  planning: planningHe,
  builder: builderHe,
  analysis: analysisHe,
  accuracy: accuracyHe,
  day: dayHe,
  racecalc: racecalcHe,
  week: weekHe,
  notifications: notificationsHe,
  share: shareHe,
  workoutReview: workoutReviewHe,
  comments: commentsHe,
  plans: plansHe,
  rangeEvents: rangeEventsHe,
  select: selectHe,
  metrics: metricsHe,
  bodymap: bodymapHe,
  health: healthHe,
  payments: paymentsHe,
  goals: goalsHe,
  scheduling: schedulingHe,
  foundation: foundationHe,
  home: homeHe,
  activityDetails: activityDetailsHe,
  me: meHe,
  today: todayHe,
  athleteView: athleteViewHe,
  athletesScreen: athletesScreenHe,
  weekAutofill: weekAutofillHe,
  libraryGuide: libraryGuideHe,
  progress: progressHe,
  garminHistory: garminHistoryHe,
  historyImport: historyImportHe,
  onboarding: onboardingHe,
  intake: intakeHe,
  boardStudio: boardStudioHe,
  assignFlow: assignFlowHe,
  libraryFamilies: libraryFamiliesHe,
  libraryRail: libraryRailHe,
  mobileBoard: mobileBoardHe,
  workoutDescription: workoutDescriptionHe,
  raceForecast: raceForecastHe,
  weekProposal: weekProposalHe,
  season: seasonHe,
  birthday: birthdayHe,
  proposalReview: proposalReviewHe,
  compare: compareHe,
  athleteTrends: athleteTrendsHe,
  dynamicWarmup: dynamicWarmupHe,
  treadmill: treadmillHe,
  usage: usageHe,
  durability: durabilityHe,
  moveToday: moveTodayHe,
};

export const heDictionary: Dictionary = Object.assign({}, ...Object.values(dictionaryParts));
