// One name per concept. Screens use these words for navigation, titles, Back labels and
// table headers, so the same thing is never called two names in two places.
// Each value is a whole, translatable phrase: do not build sentences by joining them.
//
//   Coach home ........ "Today"           (not Coach / Coach Planning Hub / Planning)
//   Templates ......... "Library"         (not Workout Library / Templates)
//   Scheduling ........ "Schedule", "Scheduled workouts" (not Assign / Assigned / Assignments)
//   One athlete page .. "Athlete"         (its title is the athlete's name)
//   Roster ............ "Athletes"        (not Planning Athletes / Athletes Management)
//   Workout parts ..... "Step" (structure), "Lap" (watch), "Split" (per km), never Section / Segment
//   Time .............. "Duration"
//   Signing out ....... "Sign out"        (not Log out)

import { t, tk } from '../i18n/i18n.ts';

const ENGLISH = {
  today: tk('Today'),
  library: tk('Library'),
  schedule: tk('Schedule'),
  scheduledWorkouts: tk('Scheduled workouts'),
  athlete: tk('Athlete'),
  athletes: tk('Athletes'),
  groups: tk('Groups'),
  step: tk('Step'),
  steps: tk('Steps'),
  lap: tk('Lap'),
  laps: tk('Laps'),
  split: tk('Split'),
  splits: tk('Splits'),
  duration: tk('Duration'),
  signOut: tk('Sign out'),
  signIn: tk('Sign in'),
} as const;

// Getters translate on every read, so the words follow the active language.
export const GLOSSARY = {
  get today() { return t(ENGLISH.today); },
  get library() { return t(ENGLISH.library); },
  get schedule() { return t(ENGLISH.schedule); },
  get scheduledWorkouts() { return t(ENGLISH.scheduledWorkouts); },
  get athlete() { return t(ENGLISH.athlete); },
  get athletes() { return t(ENGLISH.athletes); },
  get groups() { return t(ENGLISH.groups); },
  get step() { return t(ENGLISH.step); },
  get steps() { return t(ENGLISH.steps); },
  get lap() { return t(ENGLISH.lap); },
  get laps() { return t(ENGLISH.laps); },
  get split() { return t(ENGLISH.split); },
  get splits() { return t(ENGLISH.splits); },
  get duration() { return t(ENGLISH.duration); },
  get signOut() { return t(ENGLISH.signOut); },
  get signIn() { return t(ENGLISH.signIn); },
};

export type GlossaryTerm = keyof typeof GLOSSARY;

/** Words the glossary replaced. A screen should not show these as a concept name. */
export const RETIRED_TERMS: Readonly<Record<string, string>> = {
  'Coach Planning Hub': ENGLISH.today,
  'Workout Library': ENGLISH.library,
  'Athletes Management': ENGLISH.athletes,
  'Planning Athletes': ENGLISH.athletes,
  'Coach Athletes': ENGLISH.athletes,
  'Athlete Planned View': ENGLISH.athlete,
  'Athlete Workouts Overview': ENGLISH.athlete,
  'Athlete Workouts': ENGLISH.athlete,
  'Scheduled Workouts': ENGLISH.scheduledWorkouts,
  'Log out': ENGLISH.signOut,
};

/** Retired terms found in a piece of source or copy, for tests and audits. */
export function findRetiredTerms(text: string): string[] {
  return Object.keys(RETIRED_TERMS).filter((term) => text.includes(term));
}
