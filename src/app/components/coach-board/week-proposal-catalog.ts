import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { catalogCell, formMatrix, withDefaults, type CatalogCell } from '../planning/workout-catalog.ts';
import { formsOfType } from '../planning/workout-catalog-forms.ts';
import { normalizeWorkoutType, type OfferedWorkoutType } from '../planning/workout-code.ts';
import { toProposalTemplates, type ProposalTemplate } from './week-proposal.ts';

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
    formsOfType(type).forEach((form) => {
      const params = withDefaults(form);
      [catalogCell(form, params), ...formMatrix(form, params).flat()].forEach((cell) => {
        if (cell.cap || cell.mainKm <= 0 || cell.km <= 0) return;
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
  return withCatalog(toProposalTemplates(library, pace), toProposalTemplates(catalogCandidates(), pace));
}
