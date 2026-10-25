// Every catalog form, by type: the shapes the library browser offers (at least 20 per type).

import type { CatalogForm } from './workout-catalog.ts';
import { ENDURANCE_FORMS } from './workout-catalog-endurance.ts';
import { QUALITY_FORMS } from './workout-catalog-quality.ts';
import type { OfferedWorkoutType } from './workout-code.ts';

export const CATALOG_FORMS: ReadonlyArray<CatalogForm> = [...QUALITY_FORMS, ...ENDURANCE_FORMS];

const BY_ID = new Map(CATALOG_FORMS.map((form) => [form.id, form]));

// The club's own forms (its fartlek shapes), set once they load; listed before the catalog's.
let clubForms: ReadonlyArray<CatalogForm> = [];
let clubById = new Map<string, CatalogForm>();
let version = 0;

export function setClubForms(forms: ReadonlyArray<CatalogForm>): void {
  clubForms = forms;
  clubById = new Map(forms.map((form) => [form.id, form]));
  version += 1;
}

/** Changes whenever the club's forms do: caches keyed by form id start over. */
export const clubFormsVersion = () => version;

/** The club's forms, then the catalog's. */
export function allForms(): ReadonlyArray<CatalogForm> {
  return clubForms.length ? [...clubForms, ...CATALOG_FORMS] : CATALOG_FORMS;
}

export function catalogForm(id: string): CatalogForm | null {
  return clubById.get(id) ?? BY_ID.get(id) ?? null;
}

export function formsOfType(type: OfferedWorkoutType): CatalogForm[] {
  return allForms().filter((form) => form.type === type);
}
