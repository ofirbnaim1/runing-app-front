// Duplicate-name check for library workouts: two workouts with the same name (ignoring case and spacing)
// are easy to confuse when scheduling, so the coach is asked before saving a second one. Pure, no React.

type NamedTemplate = { templateId: string; name: string };

/** Lowercase with every run of whitespace collapsed, so " Track  Tuesday" equals "track tuesday". */
export function normalizeTemplateName(name: string | null | undefined): string {
  return (name ?? '').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
}

/** Another workout of the club that already has this name; `ownId` is the workout being edited (it may keep its name). */
export function findDuplicateTemplateName<T extends NamedTemplate>(
  name: string,
  templates: ReadonlyArray<T>,
  ownId?: string | null,
): T | null {
  const wanted = normalizeTemplateName(name);
  if (!wanted) return null;
  return templates.find((template) => template.templateId !== ownId && normalizeTemplateName(template.name) === wanted) ?? null;
}
