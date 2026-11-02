import { FolderPlus, Pencil, Trash2 } from 'lucide-react';
import type { WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { BottomSheet } from '../ui/bottom-sheet';
import { customFolderOptions } from './library-folders';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  /** Workouts per folder id. */
  counts: Readonly<Record<string, number>>;
  onCreate: () => void;
  onRename: (folder: WorkoutTemplateFolder) => void;
  onDelete: (folder: WorkoutTemplateFolder) => void;
};

/** The Library's folders in one sheet (phone) or dialog (computer): create, rename, delete. */
export function LibraryFoldersSheet({ open, onOpenChange, folders, counts, onCreate, onRename, onDelete }: Props) {
  const options = customFolderOptions(folders);
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('Library folders')}
      description={t('Folders help you find workouts fast. Name them any way you like; you can rename them at any time.')}
      size="md"
      data-testid="library-folders-sheet"
      footer={(
        <button type="button" className="g-btn g-btn-accent" onClick={onCreate} data-testid="library-folder-new">
          <FolderPlus aria-hidden="true" />
          {t('New folder')}
        </button>
      )}
    >
      {options.length === 0 ? (
        <p className="g-small g-muted m-0">{t('No folders yet. "New folder" starts one.')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {options.map((option) => {
            const folder = folders.find((one) => one.folderId === option.id);
            if (!folder) return null;
            return (
              <li key={option.id} className="g-glass flex min-w-0 items-center gap-2 rounded-g-md px-3 py-2" data-testid="library-folder-row">
                <span className="min-w-0 flex-1 break-words font-medium">{folder.name}</span>
                <span className="g-small g-muted g-num"><bdi>{counts[option.id] ?? 0}</bdi></span>
                <button type="button" className="g-icon-btn" aria-label={t('Rename folder')} title={t('Rename folder')} onClick={() => onRename(folder)}>
                  <Pencil aria-hidden="true" />
                </button>
                <button type="button" className="g-icon-btn text-missed" aria-label={t('Delete folder')} title={t('Delete folder')} onClick={() => onDelete(folder)}>
                  <Trash2 aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </BottomSheet>
  );
}
