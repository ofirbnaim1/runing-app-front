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

export const GLOSSARY = {
  today: 'Today',
  library: 'Library',
  schedule: 'Schedule',
  scheduledWorkouts: 'Scheduled workouts',
  athlete: 'Athlete',
  athletes: 'Athletes',
  groups: 'Groups',
  step: 'Step',
  steps: 'Steps',
  lap: 'Lap',
  laps: 'Laps',
  split: 'Split',
  splits: 'Splits',
  duration: 'Duration',
  signOut: 'Sign out',
  signIn: 'Sign in',
} as const;

export type GlossaryTerm = keyof typeof GLOSSARY;

/** Words the glossary replaced. A screen should not show these as a concept name. */
export const RETIRED_TERMS: Readonly<Record<string, string>> = {
  'Coach Planning Hub': GLOSSARY.today,
  'Workout Library': GLOSSARY.library,
  'Athletes Management': GLOSSARY.athletes,
  'Planning Athletes': GLOSSARY.athletes,
  'Coach Athletes': GLOSSARY.athletes,
  'Athlete Planned View': GLOSSARY.athlete,
  'Athlete Workouts Overview': GLOSSARY.athlete,
  'Athlete Workouts': GLOSSARY.athlete,
  'Scheduled Workouts': GLOSSARY.scheduledWorkouts,
  'Log out': GLOSSARY.signOut,
};

/** Retired terms found in a piece of source or copy, for tests and audits. */
export function findRetiredTerms(text: string): string[] {
  return Object.keys(RETIRED_TERMS).filter((term) => text.includes(term));
}
