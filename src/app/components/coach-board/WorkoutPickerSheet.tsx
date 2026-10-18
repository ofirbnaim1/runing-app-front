import type { WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { LibraryBrowser } from './LibraryBrowser';

// S7-07: choosing a Library workout while scheduling or replacing. A bottom sheet on a phone (search,
// favorites, recent, folders), a centred dialog on desktop. One tap on a workout picks it.

export type WorkoutPickerSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Where the workout goes: "Dana · Tue, Oct 20". */
  description: string;
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  favorites: ReadonlyArray<string>;
  recent: ReadonlyArray<string>;
  onToggleFavorite: (templateId: string) => void;
  onPick: (template: WorkoutTemplate) => void;
  /** Opens the full schedule dialog (several athletes, a group, a key session). */
  onMoreOptions?: () => void;
};

export function WorkoutPickerSheet({
  open,
  onOpenChange,
  title,
  description,
  templates,
  folders,
  favorites,
  recent,
  onToggleFavorite,
  onPick,
  onMoreOptions,
}: WorkoutPickerSheetProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        data-testid="workout-picker-sheet"
        className="max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)_auto] border-g-hair text-g-text max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:w-full max-sm:max-w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))] sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle className="break-words">{title}</DialogTitle>
          <DialogDescription className="break-words text-g-muted">{description}</DialogDescription>
        </DialogHeader>
        <LibraryBrowser
          mode="pick"
          templates={templates}
          folders={folders}
          favorites={favorites}
          recent={recent}
          onToggleFavorite={onToggleFavorite}
          onPick={onPick}
          className="min-h-0"
          listClassName="max-h-[calc(85dvh-12rem)] sm:max-h-[50vh]"
        />
        {onMoreOptions ? (
          <button type="button" className="g-btn justify-self-start" onClick={onMoreOptions}>{t('More scheduling options…')}</button>
        ) : <span />}
      </DialogContent>
    </Dialog>
  );
}
