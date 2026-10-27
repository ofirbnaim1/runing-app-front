import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { inferWorkoutTypeFromName, normalizeCodeText, resolveCodeType, type WorkoutTypeValue } from '../planning/workout-code.ts';
import { estimateWorkoutForAthlete, type AthletePaceContext } from './athlete-estimate.ts';

// The board Library's search: a coach types what the workout is ("5x1500", "סף", "long 18k", "40 דק",
// "intrval") rather than its exact name. Every term has to match something; matches are ranked so the
// workout whose structure or name fits best comes first.

export type SearchableTemplate = {
  name: string;
  code?: string | null;
  description?: string | null;
  notes?: string | null;
  workoutType?: string | null;
  steps?: ReadonlyArray<WorkoutStep> | null;
};

type Structure = { count: number | null; meters: number | null; seconds: number | null };

type Term =
  | { kind: 'structure'; raw: string; structure: Structure }
  | { kind: 'distance'; raw: string; meters: number }
  | { kind: 'duration'; raw: string; seconds: number }
  | { kind: 'text'; raw: string; types: WorkoutTypeValue[]; races: string[] };

// Words a coach uses for a type that the name keywords (workout-code.ts) do not cover, in both languages.
const TYPE_SYNONYMS: ReadonlyArray<readonly [WorkoutTypeValue, readonly string[]]> = [
  ['intervals', ['intervals', 'interval', 'אינטרוולים', 'אינטרוול', 'חזרות', 'מקטעים', 'int']],
  ['repetitions', ['repetitions', 'repetition', 'reps', 'רפטישן', 'חזרות קצרות']],
  ['tempo', ['tempo', 'טמפו', 'threshold', 'סף', 'קצב סף', 'thr', 'cruise']],
  ['easy', ['easy', 'קלה', 'קל', 'אירובי', 'aerobic']],
  ['recovery', ['recovery', 'התאוששות', 'שחרור', 'shakeout']],
  ['long', ['long', 'ארוכה', 'ארוך', 'lsd']],
  ['progression', ['progression', 'פרוגרשיין', 'פרוגרסיה', 'prog']],
  ['fartlek', ['fartlek', 'פרטלק', 'פארטלק']],
  ['hills', ['hills', 'hill', 'עליות', 'עלייה', 'גבעות']],
  ['strides', ['strides', 'stride', 'סטריידס', 'סטרייד']],
  ['race', ['race', 'מירוץ', 'תחרות']],
  ['test', ['test', 'מבחן', 'בוחן']],
  ['runwalk', ['runwalk', 'ריצה-הליכה', 'הליכה']],
];

// Race words find the workouts aimed at that race by their pace anchor (@M, @HM): marathon pace is not a type.
const RACE_SYNONYMS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['m', ['marathon', 'מרתון', 'mp']],
  ['hm', ['half', 'חצי', 'hmp']],
];

function racesForTerm(term: string): string[] {
  return RACE_SYNONYMS.filter(([, words]) => words.some((word) => word === term || (term.length >= 3 && word.startsWith(term)))).map(([anchor]) => anchor);
}

/** Levenshtein distance, stopping early once it passes `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      rowMin = Math.min(rowMin, current[j]);
    }
    if (rowMin > max) return max + 1;
    previous = current;
  }
  return previous[b.length];
}

/** Typos allowed for a term: none below 4 letters, one up to 7, two from 8. */
function allowedTypos(term: string): number {
  if (term.length < 4) return 0;
  return term.length < 8 ? 1 : 2;
}

function isClose(term: string, word: string): boolean {
  const max = allowedTypos(term);
  return max > 0 && editDistance(term, word, max) <= max;
}

function typesForTerm(term: string): WorkoutTypeValue[] {
  const found = new Set<WorkoutTypeValue>();
  const inferred = inferWorkoutTypeFromName(term);
  if (inferred) found.add(inferred);
  TYPE_SYNONYMS.forEach(([type, words]) => {
    if (words.some((word) => word === term || (word.length >= 4 && ((term.length >= 3 && word.startsWith(term)) || isClose(term, word))))) found.add(type);
  });
  return [...found];
}

function lengthToMeters(value: number, unit: string | undefined): number {
  if (unit === 'k' || unit === 'km' || unit === 'ק"מ' || unit === 'ק״מ') return Math.round(value * 1000);
  if (unit === 'm' || unit === 'מ') return Math.round(value);
  // No unit: "5x1500" is meters, "5x1" or "5x1.5" kilometers.
  return value < 50 ? Math.round(value * 1000) : Math.round(value);
}

const STRUCTURE = /^(\d{1,2})x(\d+(?:\.\d+)?)(k|km|m|'|min|דק|s|"|sec)?$/;
const DISTANCE = /^(\d+(?:\.\d+)?)(k|km|ק"מ|ק״מ|קמ)$/;
const DURATION = /^(\d+(?:\.\d+)?)(min|m|דק|דקות|'|h|שעה)$/;

/** Split a query into structure, distance, duration and text terms. */
export function parseLibraryQuery(query: string): Term[] {
  const text = normalizeCodeText(query)
    .replace(/(\d)\s*[x*]\s*(\d)/g, '$1x$2')
    .replace(/(\d)\s+(k|km|ק"מ|ק״מ|קמ|min|דק|דקות|שעה)(?=\s|$)/g, '$1$2');
  return text.split(/\s+/).filter(Boolean).map((raw): Term => {
    const structure = raw.match(STRUCTURE);
    if (structure) {
      const value = Number(structure[2]);
      const unit = structure[3];
      if (unit === "'" || unit === 'min' || unit === 'דק' || (unit === 'm' && value <= 30)) return { kind: 'structure', raw, structure: { count: Number(structure[1]), meters: null, seconds: value * 60 } };
      if (unit === 's' || unit === '"' || unit === 'sec') return { kind: 'structure', raw, structure: { count: Number(structure[1]), meters: null, seconds: value } };
      return { kind: 'structure', raw, structure: { count: Number(structure[1]), meters: lengthToMeters(value, unit), seconds: null } };
    }
    const distance = raw.match(DISTANCE);
    if (distance) return { kind: 'distance', raw, meters: lengthToMeters(Number(distance[1]), 'km') };
    const duration = raw.match(DURATION);
    if (duration) {
      const hours = duration[2] === 'h' || duration[2] === 'שעה';
      return { kind: 'duration', raw, seconds: Number(duration[1]) * (hours ? 3600 : 60) };
    }
    return { kind: 'text', raw, types: typesForTerm(raw), races: racesForTerm(raw) };
  });
}

function stepMeters(step: WorkoutStep): number | null {
  const value = Number(step.durationValue);
  if (step.durationKind !== 'distance' || !(value > 0)) return null;
  return step.durationUnit === 'km' ? Math.round(value * 1000) : Math.round(value);
}

function stepSeconds(step: WorkoutStep): number | null {
  const value = Number(step.durationValue);
  if (step.durationKind !== 'time' || !(value > 0)) return null;
  if (['minutes', 'minute', 'min'].includes(step.durationUnit)) return Math.round(value * 60);
  if (['hours', 'hour'].includes(step.durationUnit)) return Math.round(value * 3600);
  return Math.round(value);
}

const near = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= Math.max(1, b * tolerance);

/** A repeat block of `count` whose work step is the asked length (or time). */
function hasStructure(steps: ReadonlyArray<WorkoutStep>, structure: Structure): boolean {
  return steps.some((step) => {
    if ((step.stepType || '').toLowerCase() !== 'repeat') return false;
    const children = step.children ?? [];
    const countMatches = structure.count == null || Math.round(Number(step.repeatCount) || 0) === structure.count;
    const work = children.filter((child) => !['recover', 'recovery', 'rest'].includes((child.stepType || '').toLowerCase()));
    const lengthMatches = work.some((child) => {
      if (structure.meters != null) return stepMeters(child) != null && near(stepMeters(child)!, structure.meters, 0.01);
      if (structure.seconds != null) return stepSeconds(child) != null && near(stepSeconds(child)!, structure.seconds, 0.01);
      return false;
    });
    return (countMatches && lengthMatches) || hasStructure(children, structure);
  });
}

function words(value: string): string[] {
  return value.split(/[\s·,;:()/+\-–]+/).filter(Boolean);
}

type Prepared = {
  name: string;
  code: string;
  other: string;
  allWords: string[];
  type: WorkoutTypeValue;
  steps: ReadonlyArray<WorkoutStep>;
  totals: { meters: number | null; seconds: number | null } | null;
};

function prepare(item: SearchableTemplate): Prepared {
  const name = normalizeCodeText(item.name);
  const code = normalizeCodeText(item.code);
  const other = [item.description, item.notes].map(normalizeCodeText).join(' ');
  return {
    name, code, other,
    allWords: words(`${name} ${code} ${other}`),
    type: resolveCodeType(item.workoutType, item.name, item.steps),
    steps: item.steps ?? [],
    totals: null,
  };
}

function totals(prepared: Prepared, context: AthletePaceContext) {
  if (!prepared.totals) {
    const estimate = estimateWorkoutForAthlete(prepared.steps, context);
    prepared.totals = { meters: estimate.meters || null, seconds: estimate.seconds || null };
  }
  return prepared.totals;
}

/** How well one term fits; 0 means it does not match. */
function scoreTerm(term: Term, item: Prepared, context: AthletePaceContext): number {
  switch (term.kind) {
    case 'structure': {
      if (hasStructure(item.steps, term.structure)) return 60;
      return item.code.includes(term.raw) || item.name.includes(term.raw) ? 40 : 0;
    }
    case 'distance': {
      const meters = totals(item, context).meters;
      if (meters != null && near(meters, term.meters, 0.1)) return 25;
      return item.name.includes(term.raw) || item.code.includes(term.raw) ? 20 : 0;
    }
    case 'duration': {
      const seconds = totals(item, context).seconds;
      if (seconds != null && near(seconds, term.seconds, 0.1)) return 25;
      return item.name.includes(term.raw) ? 15 : 0;
    }
    case 'text': {
      const raw = term.raw;
      if (item.name.startsWith(raw)) return 50;
      if (words(item.name).some((word) => word.startsWith(raw))) return 40;
      if (item.name.includes(raw)) return 30;
      if (term.types.includes(item.type)) return 28;
      if (term.races.some((anchor) => new RegExp(`@${anchor}(\\s|$)`).test(item.code))) return 28;
      if (item.code.includes(raw)) return 20;
      if (item.other.includes(raw)) return 10;
      if (item.allWords.some((word) => isClose(raw, word))) return 8;
      return 0;
    }
  }
}

/** The match score of one workout, or null when some term does not match. An empty query scores 0. */
export function scoreLibraryItem(item: SearchableTemplate, query: string, context: AthletePaceContext = { anchors: null }): number | null {
  const terms = parseLibraryQuery(query);
  const prepared = prepare(item);
  let score = 0;
  for (const term of terms) {
    const termScore = scoreTerm(term, prepared, context);
    if (termScore === 0) return null;
    score += termScore;
  }
  return score;
}

export function matchesLibrarySearch(item: SearchableTemplate, query: string, context?: AthletePaceContext): boolean {
  return scoreLibraryItem(item, query, context) != null;
}

/** The matching workouts, best first (ties by name). An empty query keeps the given order. */
export function searchLibrary<T extends SearchableTemplate>(items: readonly T[], query: string, context?: AthletePaceContext): T[] {
  if (!query.trim()) return [...items];
  return items
    .map((item) => ({ item, score: scoreLibraryItem(item, query, context) }))
    .filter((entry): entry is { item: T; score: number } => entry.score != null)
    .sort((a, b) => b.score - a.score || normalizeCodeText(a.item.name).localeCompare(normalizeCodeText(b.item.name)))
    .map((entry) => entry.item);
}

/** How many workouts each type has (types with none are left out). */
export function libraryTypeCounts(items: readonly SearchableTemplate[]): Map<WorkoutTypeValue, number> {
  const counts = new Map<WorkoutTypeValue, number>();
  items.forEach((item) => {
    const type = resolveCodeType(item.workoutType, item.name, item.steps);
    counts.set(type, (counts.get(type) ?? 0) + 1);
  });
  return counts;
}

export function libraryItemType(item: SearchableTemplate): WorkoutTypeValue {
  return resolveCodeType(item.workoutType, item.name, item.steps);
}
