import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { a, catalogCell, d, formMatrix, n, tokenNumber, withDefaults, type CatalogAnchor, type CatalogCell } from '../planning/workout-catalog.ts';
import { catalogForm, formsOfType } from '../planning/workout-catalog-forms.ts';
import { SHARPENER_FORM_ID, shortestRunSeconds } from '../planning/workout-catalog-quality.ts';
import { normalizeWorkoutType, type OfferedWorkoutType } from '../planning/workout-code.ts';
import { toProposalTemplates, type ProposalTemplate } from './week-proposal.ts';
import { isFeelCode } from './feel-code.ts';
import { builtLongShapes } from './season-long-shapes.ts';

// ה7: the week proposal climbs the whole catalog, not only what the coach saved. A catalog workout fills a ladder
// step the Library has no workout for; it is saved to the Library (in its type folder) only when the coach approves.

export const CATALOG_PICK_PREFIX = 'catalog:';

export const isCatalogPick = (templateId: string | null | undefined) => (templateId ?? '').startsWith(CATALOG_PICK_PREFIX);

/** A catalog workout shaped like a Library template, for toProposalTemplates. */
export type CatalogCandidate = { templateId: string; name: string; code: string; workoutType: string; steps: WorkoutStep[] };

const TYPES: OfferedWorkoutType[] = ['tempo', 'intervals', 'repetitions', 'fartlek', 'progression', 'hills'];
/** Ladder steps about 10% apart by main-part size. */
const STEP_RATIO = 1.1;

const band = (volume: number) => Math.round(Math.log(Math.max(1, volume)) / Math.log(STEP_RATIO));

/**
 * Coach decision 2026-12-11 (proposal debrief s2): a proposed fartlek, and the over / under tempo, has no fast
 * segment under 2m (TMPO·3×(90s@10K+2m@HM) and a 1m/1m fartlek were rejected). Free fartlek and easy-run surges
 * are left as they are; the Library and the builder still offer every form.
 */
export const MIN_SEGMENT_SECONDS = 120;
const SEGMENT_FORMS = new Set(['tmp-over-under']);
const hasSegments = (form: CatalogCell['form']) => SEGMENT_FORMS.has(form.id) || (form.type === 'fartlek' && form.group !== 'free');
export const segmentTooShort = (cell: CatalogCell) =>
  hasSegments(cell.form) && shortestRunSeconds(cell.form.main(cell.params)) < MIN_SEGMENT_SECONDS - 1;

let candidates: CatalogCandidate[] | null = null;

/**
 * One catalog workout per ladder step of each quality type: within Daniels' caps, the form's own default cell
 * first. Built once (a few hundred forms).
 */
export function catalogCandidates(): CatalogCandidate[] {
  if (candidates) return candidates;
  const list: CatalogCandidate[] = [];
  TYPES.forEach((type) => {
    const steps = new Map<number, CatalogCell>();
    formsOfType(type).filter((form) => form.id !== SHARPENER_FORM_ID).forEach((form) => {
      const params = withDefaults(form);
      [catalogCell(form, params), ...formMatrix(form, params).flat()].forEach((cell) => {
        if (cell.cap || cell.mainKm <= 0 || cell.km <= 0 || segmentTooShort(cell)) return;
        const key = band(cell.mainKm * 1000);
        if (!steps.has(key)) steps.set(key, cell);
      });
    });
    [...steps.values()].forEach((cell) => list.push({
      templateId: `${CATALOG_PICK_PREFIX}${cell.key}`,
      name: cell.code,
      code: cell.code,
      workoutType: type,
      steps: cell.steps,
    }));
  });
  candidates = list;
  return list;
}

const FEEL_TYPES: OfferedWorkoutType[] = ['fartlek', 'hills'];
let feel: CatalogCandidate[] | null = null;

/**
 * The by-feel ladder (coach decision 2026-12-12, proposal debrief s4): a fartlek and a hills workout by feel on
 * every ladder step, for an athlete the coach marked "by feel". The regular ladders hold only a few of them, the
 * steps there are taken by the same workout at a pace.
 */
export function feelCandidates(): CatalogCandidate[] {
  if (feel) return feel;
  const list: CatalogCandidate[] = [];
  FEEL_TYPES.forEach((type) => {
    const steps = new Map<number, CatalogCell>();
    formsOfType(type).forEach((form) => {
      const params = withDefaults(form);
      const byFeel = { ...params, pace: a('feel') };
      [catalogCell(form, byFeel), ...formMatrix(form, byFeel).flat(), catalogCell(form, params)].forEach((cell) => {
        if (!isFeelCode(cell.code) || cell.cap || cell.mainKm <= 0 || cell.km <= 0 || segmentTooShort(cell)) return;
        const key = band(cell.mainKm * 1000);
        if (!steps.has(key)) steps.set(key, cell);
      });
    });
    [...steps.values()].forEach((cell) => list.push({ templateId: `${CATALOG_PICK_PREFIX}${cell.key}`, name: cell.code, code: cell.code, workoutType: type, steps: cell.steps }));
  });
  feel = list;
  return list;
}

/** The race-week sharpener at each race pace (ח2): 3×1K, rest 90s. */
const SHARPENER_PACES: CatalogAnchor[] = ['5K', '10K', 'HM', 'M'];

let sharpeners: Array<CatalogCandidate & { sharpener: CatalogAnchor }> | null = null;

export function sharpenerCandidates(): Array<CatalogCandidate & { sharpener: CatalogAnchor }> {
  if (sharpeners) return sharpeners;
  const form = catalogForm(SHARPENER_FORM_ID);
  sharpeners = form
    ? SHARPENER_PACES.map((anchor) => {
      const cell = catalogCell(form, { pace: a(anchor) });
      return { templateId: `${CATALOG_PICK_PREFIX}${cell.key}`, name: cell.code, code: cell.code, workoutType: form.type, steps: cell.steps, sharpener: anchor };
    })
    : [];
  return sharpeners;
}

/**
 * The beginners-ladder steps past the last ratio (10m / 1m walk), up to non-stop running: 2 × 12m, 16m, 22m, 30m,
 * then 40m. Without them an athlete already running 20 minutes had no step above 10 minutes.
 */
const LADDER_TOP_FORMS = ['lad-9', 'lad-10', 'lad-11', 'lad-12', 'lad-c-nonstop'];

/**
 * The longest running without a walk or rest, in seconds: run steps one after another add up (a pickup at the end),
 * warm-up and cool-down are left out. Steps by distance count at 6:00/km.
 */
export function longestRunSeconds(steps: readonly WorkoutStep[] | null | undefined): number {
  let best = 0;
  let current = 0;
  const close = () => { best = Math.max(best, current); current = 0; };
  const walk = (nodes: readonly WorkoutStep[]) => {
    for (const step of nodes) {
      if (step.stepType === 'repeat') {
        for (let i = 0; i < Math.max(1, step.repeatCount ?? 1); i++) walk(step.children ?? []);
        continue;
      }
      if (step.stepType !== 'run') { close(); continue; }
      const value = Number(step.durationValue) || 0;
      current += step.durationUnit === 'minutes' ? value * 60
        : step.durationUnit === 'seconds' ? value
          : step.durationUnit === 'km' ? value * 360
            : step.durationUnit === 'meters' ? value * 0.36 : 0;
    }
  };
  walk(steps ?? []);
  close();
  return Math.round(best);
}

/** ח4: the run/walk ladder, 30 minutes each: from the most walking up, a longer run at the same share next. */
let runwalk: Array<CatalogCandidate & { runwalkStep: number; longestRunSeconds: number }> | null = null;

export function runwalkCandidates(): Array<CatalogCandidate & { runwalkStep: number; longestRunSeconds: number }> {
  if (runwalk) return runwalk;
  const share = (cell: CatalogCell) => {
    const on = tokenNumber(cell.params.on ?? 's0');
    const off = tokenNumber((cell.params.off ?? 'w0').replace(/^w/, 's'));
    return on + off > 0 ? on / (on + off) : 0;
  };
  const cells = formsOfType('runwalk')
    .filter((form) => form.group === 'ratio')
    .map((form) => catalogCell(form, withDefaults(form)))
    .filter((cell) => !cell.cap && cell.km > 0)
    .sort((x, y) => share(x) - share(y) || tokenNumber(x.params.on ?? 's0') - tokenNumber(y.params.on ?? 's0'));
  const top = LADDER_TOP_FORMS
    .map((id) => catalogForm(id))
    .filter((form): form is NonNullable<typeof form> => form != null)
    .map((form) => catalogCell(form, withDefaults(form)))
    .filter((cell) => !cell.cap && cell.km > 0);
  runwalk = [...cells, ...top].map((cell, index) => ({
    templateId: `${CATALOG_PICK_PREFIX}${cell.key}`, name: cell.code, code: cell.code, workoutType: 'runwalk', steps: cell.steps, runwalkStep: index,
    longestRunSeconds: longestRunSeconds(cell.steps),
  }));
  return runwalk;
}

/** The long run with a faster finish (decision 4): its share at M (marathon or no race) or at HM (half and shorter). */
const LONG_FINISH_SHARE: Record<'M' | 'HM', number> = { M: 0.25, HM: 0.15 };
const LONG_FINISH_KM = { min: 8, max: 32 };

type LongFinishCandidate = CatalogCandidate & { longFinish: 'M' | 'HM'; km: number; finishKm: number };
let longFinishes: LongFinishCandidate[] | null = null;

/** One long run with a faster finish per whole km and pace, the finish in whole km (2 at least). */
export function longFinishCandidates(): LongFinishCandidate[] {
  if (longFinishes) return longFinishes;
  const list: LongFinishCandidate[] = [];
  (['M', 'HM'] as const).forEach((anchor) => {
    const form = catalogForm(`lng-finish-${anchor.toLowerCase()}`);
    if (!form) return;
    for (let km = LONG_FINISH_KM.min; km <= LONG_FINISH_KM.max; km += 1) {
      const finishKm = Math.max(2, Math.round(km * LONG_FINISH_SHARE[anchor]));
      const cell = catalogCell(form, { distance: d(km * 1000), finish: d(finishKm * 1000) });
      if (cell.cap) continue;
      list.push({ templateId: `${CATALOG_PICK_PREFIX}${cell.key}`, name: cell.code, code: cell.code, workoutType: 'long', steps: cell.steps, longFinish: anchor, km, finishKm });
    }
  });
  longFinishes = list;
  return list;
}

type LongEasyCandidate = CatalogCandidate & { km: number };
let longEasies: LongEasyCandidate[] | null = null;

/**
 * The plain long run ("Easy long run by distance", no Strides) per whole km: the long run is a key session of the
 * week and is always proposed as a Library workout with its tag, code and paces, never as one of the easy runs
 * (coach decision 2026-10-31). It stands in when the faster finish does not apply (a lighter week, the taper, the
 * race week) or no finish form fits.
 */
export function longEasyCandidates(): LongEasyCandidate[] {
  if (longEasies) return longEasies;
  const form = catalogForm('lng-dist');
  const list: LongEasyCandidate[] = [];
  if (form) {
    for (let km = LONG_FINISH_KM.min; km <= LONG_FINISH_KM.max; km += 1) {
      const cell = catalogCell(form, { distance: d(km * 1000), strides: n(0) });
      if (cell.cap) continue;
      list.push({ templateId: `${CATALOG_PICK_PREFIX}${cell.key}`, name: cell.code, code: cell.code, workoutType: 'long', steps: cell.steps, km });
    }
  }
  longEasies = list;
  return list;
}

/** Every catalog form the proposal can pick: what a catalog templateId resolves to. */
export function allCatalogCandidates(): CatalogCandidate[] {
  return [...catalogCandidates(), ...feelCandidates(), ...sharpenerCandidates(), ...runwalkCandidates(), ...longFinishCandidates(), ...longEasyCandidates(), ...builtLongShapes()];
}

/** The plain long runs as the proposal reads them (a Library workout with the same code stands in). */
export function proposalLongEasies(library: ReadonlyArray<{ templateId: string; code?: string | null; workoutType?: string | null }> = []): ProposalTemplate[] {
  const byCode = libraryLongByCode(library);
  return longEasyCandidates().map((item) => ({
    templateId: byCode.get(item.code.trim()) ?? item.templateId,
    name: item.name,
    code: item.code,
    workoutType: 'long',
    km: item.km,
    mainVolume: item.km * 1000,
    longEasy: true,
  }));
}

function libraryLongByCode(library: ReadonlyArray<{ templateId: string; code?: string | null; workoutType?: string | null }>): Map<string, string> {
  return new Map(library
    .filter((item) => normalizeWorkoutType(item.workoutType ?? '') === 'long' && (item.code ?? '').trim())
    .map((item) => [item.code!.trim(), item.templateId]));
}

/** The long runs with a faster finish as the proposal reads them (a Library workout with the same code stands in). */
export function proposalLongFinishes(library: ReadonlyArray<{ templateId: string; code?: string | null; workoutType?: string | null }> = []): ProposalTemplate[] {
  const byCode = libraryLongByCode(library);
  return longFinishCandidates().map((item) => ({
    templateId: byCode.get(item.code.trim()) ?? item.templateId,
    name: item.name,
    code: item.code,
    workoutType: 'long',
    km: item.km,
    mainVolume: item.finishKm * 1000,
    longFinish: item.longFinish,
  }));
}

/**
 * The race-week sharpeners for the pool: a Library workout with the same code stands in for the catalog one, so
 * approving it again does not save a copy. Marked, so the regular ladders never climb them.
 */
export function withSharpeners(library: readonly ProposalTemplate[], catalog: readonly ProposalTemplate[], anchors: ReadonlyMap<string, string>): ProposalTemplate[] {
  return [...library, ...standIns(library, catalog, (item) => {
    const anchor = anchors.get(item.templateId);
    return anchor ? { sharpener: anchor } : null;
  })];
}

/** The run/walk ladder for the pool, a Library workout with the same code standing in (ח4). */
export function withRunwalk(library: readonly ProposalTemplate[], catalog: readonly ProposalTemplate[], steps: ReadonlyMap<string, number>, longest?: ReadonlyMap<string, number>): ProposalTemplate[] {
  const marked = standIns(library, catalog, (item) => {
    const step = steps.get(item.templateId);
    const run = longest?.get(item.templateId);
    return step == null ? null : { runwalkStep: step, ...(run != null ? { longestRunSeconds: run } : {}) };
  });
  // A Library workout on the ladder is there once, as its step.
  const onLadder = new Set(marked.map((item) => item.templateId));
  return [...library.filter((item) => !onLadder.has(item.templateId)), ...marked];
}

function standIns(library: readonly ProposalTemplate[], catalog: readonly ProposalTemplate[], mark: (item: ProposalTemplate) => Partial<ProposalTemplate> | null): ProposalTemplate[] {
  const byCode = new Map(library.map((item) => [item.code.trim(), item]));
  return catalog.flatMap((item) => {
    const extra = mark(item);
    if (!extra) return [];
    return [{ ...(byCode.get(item.code.trim()) ?? item), ...extra }];
  });
}

/**
 * The athlete's ladder pool: the Library first, then the catalog workouts on steps the Library leaves empty
 * (and whose code is not saved already).
 */
export function withCatalog(library: readonly ProposalTemplate[], catalog: readonly ProposalTemplate[]): ProposalTemplate[] {
  const codes = new Set(library.map((item) => item.code.trim()).filter(Boolean));
  const taken = new Map<string, number[]>();
  const take = (item: ProposalTemplate) => {
    const type = normalizeWorkoutType(item.workoutType);
    taken.set(type, [...(taken.get(type) ?? []), Math.max(1, item.mainVolume)]);
  };
  // A step is taken by any workout of the type less than 10% apart in main-part size.
  const near = (item: ProposalTemplate) => (taken.get(normalizeWorkoutType(item.workoutType)) ?? [])
    .some((volume) => Math.max(volume, item.mainVolume) / Math.max(1, Math.min(volume, item.mainVolume)) < STEP_RATIO);
  library.forEach(take);
  const extra = catalog.filter((item) => {
    if (codes.has(item.code.trim()) || near(item)) return false;
    take(item);
    return true;
  });
  return [...library, ...extra];
}

/** The proposal's pool for one athlete: their Library sized for their paces, plus the catalog on the empty steps. */
export function proposalPool(
  library: Parameters<typeof toProposalTemplates>[0],
  pace: Parameters<typeof toProposalTemplates>[1],
): ProposalTemplate[] {
  const own = toProposalTemplates(library, pace);
  const race = sharpenerCandidates();
  const anchors = new Map(race.map((item) => [item.templateId, item.sharpener]));
  const ladder = runwalkCandidates();
  const steps = new Map(ladder.map((item) => [item.templateId, item.runwalkStep]));
  const pool = withSharpeners(withCatalog(own, toProposalTemplates(catalogCandidates(), pace)), toProposalTemplates(race, pace), anchors);
  const longest = new Map(ladder.map((item) => [item.templateId, item.longestRunSeconds]));
  // The by-feel ladder: only what the pool does not hold already, marked so the regular ladders never climb it.
  const held = new Set(pool.map((item) => item.code.trim()));
  const byFeel = toProposalTemplates(feelCandidates(), pace).filter((item) => !held.has(item.code.trim())).map((item) => ({ ...item, feelOnly: true }));
  return [...withRunwalk(pool, toProposalTemplates(ladder, pace), steps, longest), ...byFeel, ...proposalLongFinishes(library), ...proposalLongEasies(library)];
}

/** The steps of a proposed quality workout: a Library one, or a catalog / sharpener / run-walk / long-run form. */
export function proposalWorkoutSteps(library: ReadonlyArray<{ templateId: string; steps?: WorkoutStep[] | null }>, templateId: string | null | undefined): WorkoutStep[] {
  if (!templateId) return [];
  const saved = library.find((template) => template.templateId === templateId);
  if (saved) return saved.steps ?? [];
  return allCatalogCandidates().find((item) => item.templateId === templateId)?.steps ?? [];
}
