// Reads a `library-export` backup and writes the ids of the old-structure workouts (not built from a catalog cell)
// for `library-archive --ids`. Also prints a per-type summary with names, to review before the archive runs.
// Usage: node --experimental-strip-types --import ./src/app/i18n/test-setup.ts scripts/library-legacy-ids.ts <export.json> <ids.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { legacyTemplateIds, type LibraryTemplate } from '../src/app/components/planning/library-families.ts';
import { libraryItemType } from '../src/app/components/coach-board/library-search.ts';

const [exportFile, idsFile] = process.argv.slice(2);
if (!exportFile || !idsFile) throw new Error('Usage: library-legacy-ids.ts <export.json> <ids.json>');

const backup = JSON.parse(readFileSync(exportFile, 'utf8')) as {
  templates: LibraryTemplate[];
  folders: { folderId: string; name: string; parentFolderId?: string }[];
};
const ids = legacyTemplateIds(backup.templates, backup.folders);
writeFileSync(idsFile, JSON.stringify(ids, null, 2));

const legacy = new Set(ids);
const active = backup.templates.filter((template) => template.status !== 'archived');
const byType = new Map<string, { kept: string[]; archived: string[] }>();
active.forEach((template) => {
  const type = libraryItemType(template);
  const entry = byType.get(type) ?? { kept: [], archived: [] };
  (legacy.has(template.templateId) ? entry.archived : entry.kept).push(template.code || template.name);
  byType.set(type, entry);
});
console.log(JSON.stringify({
  templates: backup.templates.length,
  active: active.length,
  toArchive: ids.length,
  kept: active.length - ids.length,
  byType: Object.fromEntries([...byType].map(([type, entry]) => [type, { kept: entry.kept.length, archived: entry.archived.length, keptNames: entry.kept, archivedNames: entry.archived }])),
}, null, 2));
