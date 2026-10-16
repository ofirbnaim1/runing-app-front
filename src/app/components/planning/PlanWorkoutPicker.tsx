import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { WorkoutCodeChip } from './WorkoutCodeChip';
import { formatWorkoutMeta } from './WorkoutStructureBar';
import { filterAndSortLibrary } from './library-filters';
import { ALL_FOLDERS_ID, SYSTEM_FOLDERS, UNFILED_FOLDER_ID, customFolderOptions } from './library-folders';

type PlanWorkoutPickerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  /** "Week 3 · Tue" style description of where the workout goes. */
  destination: string;
  onPick: (template: WorkoutTemplate) => void;
};

/** Pick a Library workout for a plan day: search plus a folder filter, one tap to add. */
export function PlanWorkoutPicker({ open, onOpenChange, templates, folders, destination, onPick }: PlanWorkoutPickerProps) {
  const [query, setQuery] = useState('');
  const [folderId, setFolderId] = useState(ALL_FOLDERS_ID);
  const customFolderIds = useMemo(() => new Set(folders.map((folder) => folder.folderId)), [folders]);
  const active = useMemo(() => templates.filter((template) => template.status !== 'archived'), [templates]);
  const visible = useMemo(
    () => filterAndSortLibrary(active, query, 'recent', { folderId, customFolderIds }),
    [active, customFolderIds, folderId, query],
  );
  const customOptions = customFolderOptions(folders);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-g-hair text-g-text sm:max-w-lg" data-testid="plan-workout-picker">
        <DialogHeader>
          <DialogTitle>{t('Add a workout')}</DialogTitle>
          <DialogDescription className="text-g-muted break-words">{destination}</DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-3">
          <label className="g-search min-w-0">
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">{t('Search library workouts')}</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('Search name, code or description')}
              className="text-base md:text-[13.5px]"
            />
          </label>
          <label className="g-field">
            <span className="g-field-label">{t('Folder')}</span>
            <select
              value={folderId}
              onChange={(event) => setFolderId(event.target.value)}
              className="g-input h-11 text-base md:text-[13.5px]"
            >
              <option value={ALL_FOLDERS_ID}>{t('All workouts')}</option>
              {customOptions.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
              {SYSTEM_FOLDERS.map((option) => (
                <option key={option.id} value={option.id}>{t(option.label)}</option>
              ))}
              <option value={UNFILED_FOLDER_ID}>{t('No folder')}</option>
            </select>
          </label>
          {active.length === 0 ? (
            <p className="g-small g-muted m-0">{t('Your Library is empty. Create a workout in the Workouts tab first.')}</p>
          ) : visible.length === 0 ? (
            <p className="g-small g-muted m-0">{t('No workouts match your search.')}</p>
          ) : (
            <ul className="m-0 flex max-h-[50vh] min-w-0 list-none flex-col gap-1.5 overflow-y-auto p-0" data-testid="plan-picker-list">
              {visible.map((template) => (
                <li key={template.templateId} className="min-w-0">
                  <button
                    type="button"
                    className="flex min-h-12 w-full min-w-0 flex-col items-start gap-0.5 rounded-g-md border border-g-hair bg-white/[0.03] px-3.5 py-2 text-start hover:bg-white/5"
                    onClick={() => onPick(template)}
                  >
                    <span className="flex min-w-0 max-w-full items-center gap-2">
                      <span className="min-w-0 truncate text-sm font-medium text-g-text">{template.name}</span>
                      <WorkoutCodeChip code={template.code} />
                    </span>
                    <span className="g-small g-muted g-num min-w-0 max-w-full truncate">{formatWorkoutMeta(template.steps)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
