// Every catalog form, by type: the shapes the library browser offers (at least 20 per type).

import type { CatalogForm } from './workout-catalog.ts';
import { ENDURANCE_FORMS } from './workout-catalog-endurance.ts';
import { QUALITY_FORMS } from './workout-catalog-quality.ts';
import type { OfferedWorkoutType } from './workout-code.ts';

export const CATALOG_FORMS: ReadonlyArray<CatalogForm> = [...QUALITY_FORMS, ...ENDURANCE_FORMS];

const BY_ID = new Map(CATALOG_FORMS.map((form) => [form.id, form]));

export function catalogForm(id: string): CatalogForm | null {
  return BY_ID.get(id) ?? null;
}

export function formsOfType(type: OfferedWorkoutType): CatalogForm[] {
  return CATALOG_FORMS.filter((form) => form.type === type);
}
