import type { GenderForms } from '../i18n.ts';

/** A Hebrew entry whose wording depends on the reader's gender; `other` is the neutral slash form. */
export function gendered(male: string, female: string, other: string): GenderForms {
  return { male, female, other };
}
