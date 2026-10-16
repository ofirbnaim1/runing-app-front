import { useState } from 'react';
import { FolderPlus, Pencil, Trash2 } from 'lucide-react';
import {
  ALL_FOLDERS_ID,
  SYSTEM_FOLDERS,
  UNFILED_FOLDER_ID,
  customFolderOptions,
} from './library-folders';
import type { WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';

type LibraryFolderRailProps = {
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  counts: Readonly<Record<string, number>>;
  selected: string;
  onSelect: (folderId: string) => void;
  onCreate: () => void;
  onRename: (folder: WorkoutTemplateFolder) => void;
  onDelete: (folder: WorkoutTemplateFolder) => void;
};

/**
 * Folder chips with counts: All, the coach's own folders (first, so they are not buried), the system folders (one per workout type) that
 * hold workouts, "No folder" when something is unfiled, and a toggle that reveals the empty type folders. Scrolls sideways on a phone and wraps on desktop. A custom folder offers rename / delete.
 */
export function LibraryFolderRail({ folders, counts, selected, onSelect, onCreate, onRename, onDelete }: LibraryFolderRailProps) {
  const custom = customFolderOptions(folders);
  const selectedCustom = folders.find((folder) => folder.folderId === selected) ?? null;
  const [showEmpty, setShowEmpty] = useState(false);
  // Type folders with workouts come first, fullest first (stable in type order); empty ones wait behind a toggle.
  const hasItems = (id: string) => (counts[id] ?? 0) > 0 || selected === id;
  const filled = SYSTEM_FOLDERS.filter((folder) => hasItems(folder.id))
    .map((folder, index) => ({ folder, index }))
    .sort((a, b) => (counts[b.folder.id] ?? 0) - (counts[a.folder.id] ?? 0) || a.index - b.index)
    .map(({ folder }) => folder);
  const empty = SYSTEM_FOLDERS.filter((folder) => !hasItems(folder.id));
  const chip = (id: string, label: string) => (
    <button
      key={id}
      type="button"
      className="g-chip h-11 shrink-0"
      aria-pressed={selected === id}
      data-folder-id={id}
      onClick={() => onSelect(id)}
    >
      <span className="max-w-[12rem] truncate">{label}</span>
      <span className="g-num opacity-70"><bdi>{counts[id] ?? 0}</bdi></span>
    </button>
  );

  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="library-folder-rail">
      <div className="g-chips g-glass lg:flex-wrap lg:rounded-[var(--g-r-lg)]" role="group" aria-label={t('Library folders')}>
        {chip(ALL_FOLDERS_ID, t('All workouts'))}
        {custom.map((folder) => chip(folder.id, folder.label))}
        {filled.map((folder) => chip(folder.id, t(folder.label)))}
        {(counts[UNFILED_FOLDER_ID] ?? 0) > 0 || selected === UNFILED_FOLDER_ID ? chip(UNFILED_FOLDER_ID, t('No folder')) : null}
        {showEmpty ? empty.map((folder) => chip(folder.id, t(folder.label))) : null}
        {empty.length > 0 ? (
          <button
            type="button"
            className="g-chip h-11 shrink-0 opacity-80"
            aria-expanded={showEmpty}
            data-testid="library-empty-types-toggle"
            onClick={() => setShowEmpty((value) => !value)}
          >
            {showEmpty ? t('Hide empty types') : t('+{count} empty types', { count: empty.length })}
          </button>
        ) : null}
        <button type="button" className="g-chip h-11 shrink-0" onClick={onCreate}>
          <FolderPlus className="h-4 w-4" aria-hidden="true" />
          {t('New folder')}
        </button>
      </div>
      {selectedCustom ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="g-small g-muted min-w-0 truncate">{t('Folder: {name}', { name: selectedCustom.name })}</span>
          <button type="button" className="g-btn g-btn-sm" onClick={() => onRename(selectedCustom)}>
            <Pencil aria-hidden="true" className="h-4 w-4" />
            {t('Rename folder')}
          </button>
          <button type="button" className="g-btn g-btn-sm border-missed/45 text-missed" onClick={() => onDelete(selectedCustom)}>
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            {t('Delete folder')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
