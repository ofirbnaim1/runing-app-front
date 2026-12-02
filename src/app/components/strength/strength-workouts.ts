import { exerciseById, type StrengthExercise } from './strength-exercises.ts';

export type StrengthLevel = 'base' | 'strength' | 'power';

export type StrengthWorkout = {
  id: string;
  level: StrengthLevel;
  name: string;
  /** Where it is done and what it needs, one short line. */
  gear: string;
  minutes: number;
  /** Why a runner does it, one short line in the coach's voice. */
  why: string;
  exercises: string[];
};

export const LEVELS: ReadonlyArray<{ id: StrengthLevel; name: string; note: string }> = [
  { id: 'base', name: 'בסיס', note: 'בבית, בלי ציוד כבד. מכאן מתחילים' },
  { id: 'strength', name: 'כוח', note: 'משקולות וחדר כושר, אחרי כמה שבועות של בסיס' },
  { id: 'power', name: 'כוח מתפרץ', note: 'קפיצות, כשהבסיס והכוח כבר יושבים' },
];

/**
 * All 65 exercises, each one exactly once, in 9 workouts (7 × 7 and 2 × 8). Inside a workout: loosen up first,
 * then the jumps or the heavy lift while fresh, then the lighter work, and the trunk last.
 */
export const STRENGTH_WORKOUTS: StrengthWorkout[] = [
  { id: 's1', level: 'base', name: 'יציבות ברך וקרסול', gear: 'בבית · מדרגה וכיסא', minutes: 30, why: 'בכל צעד בריצה הגוף נוחת על רגל אחת, וכאן הברך והקרסול לומדים להחזיק אותו יציב', exercises: ['ankle', 'sdown', 'sitbox', 'calf', 'tib', 'bridge', 'bug'] },
  { id: 's2', level: 'base', name: 'ישבן ויציבות אגן', gear: 'בבית · גומייה', minutes: 35, why: 'ישבן חזק ואגן יציב, כדי שהברכיים לא יקרסו פנימה', exercises: ['mob9090', 'gbridge', 'hydrant', 'band', 'wall', 'bird', 'hollow', 'fplank'] },
  { id: 's3', level: 'base', name: 'כוח רגליים בסיסי', gear: 'בבית או בחדר כושר · משקולות יד וקטלבל', minutes: 40, why: 'בלי מוט, צעד אחר צעד: הבסיס שעליו נבנה אחר כך הכוח בחדר הכושר', exercises: ['wgs', 'goblet', 'split', 'rlunge', 'latl', 'slrdl', 'march'] },
  { id: 's4', level: 'strength', name: 'סקוואט וכוח רגליים', gear: 'חדר כושר · מוט ומכשירים', minutes: 50, why: 'כוח לירך הקדמית ולישבן, לעליות ולסוף המירוץ', exercises: ['rollquad', 'bsq', 'rdl', 'bulg', 'lpress', 'bsplit', 'scalf', 'pallof'] },
  { id: 's5', level: 'strength', name: 'ירך אחורית וישבן', gear: 'חדר כושר · מוט', minutes: 45, why: 'ירך אחורית חזקה נפצעת פחות בריצות מהירות', exercises: ['catcow', 'dl', 'thrust', 'nordic', 'hambr', 'slcurl', 'plank'] },
  { id: 's6', level: 'strength', name: 'כוח על רגל אחת', gear: 'חדר כושר · קופסה וקטלבל', minutes: 45, why: 'דחיפה חזקה מרגל אחת ואגן שנשאר ישר, כמו בכל צעד בריצה', exercises: ['rollcalf', 'stepup', 'rlsu', 'pistol', 'rgbr', 'swing', 'mtn'] },
  { id: 's7', level: 'power', name: 'פליומטרי · קרסול ושוק', gear: 'בכל מקום · בלי ציוד', minutes: 30, why: 'קרסול קפיצי שמחזיר אנרגיה בכל צעד', exercises: ['pogo', 'lathop', 'dbover', 'hop', 'hopfb', 'skate', 'push'] },
  { id: 's8', level: 'power', name: 'פליומטרי · גובה ומרחק', gear: 'בכל מקום · מוט מתח לסיום', minutes: 35, why: 'כוח מתפרץ לזינוק, לעליות ולספרינט בסוף המירוץ', exercises: ['cmj', 'tuck', 'broad', 'ljump', 'dbjump', 'pull', 'row'] },
  { id: 's9', level: 'power', name: 'פליומטרי · בלימה', gear: 'חדר כושר · קופסה 30–40 ס"מ', minutes: 30, why: 'נחיתה רכה קודם, ורק אחר כך קפיצה גבוהה', exercises: ['drop', 'sldrop', 'boxj', 'latbox', 'slbox', 'dbbox', 'depth'] },
];

export const workoutById = (id: string | undefined) => STRENGTH_WORKOUTS.find((workout) => workout.id === id);
export const exercisesOf = (workout: StrengthWorkout): StrengthExercise[] => workout.exercises.map((id) => exerciseById.get(id)!);
export const levelName = (level: StrengthLevel) => LEVELS.find((item) => item.id === level)!.name;
export const TOTAL_EXERCISES = STRENGTH_WORKOUTS.reduce((sum, workout) => sum + workout.exercises.length, 0);
