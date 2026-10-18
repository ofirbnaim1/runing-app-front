import type { WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { BottomSheet } from '../ui/bottom-sheet';
import { LibraryBrowser } from './LibraryBrowser';

// S7-07: choosing a Library workout while scheduling or replacing. One BottomSheet: a sheet on a phone (search,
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
  /** Makes the day a rest day for this week (week autofill skips it). */
  onRestDay?: () => void;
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
  onRestDay,
}: WorkoutPickerSheetProps) {
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={title} description={description} size="lg" data-testid="workout-picker-sheet">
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
      {onMoreOptions || onRestDay ? (
        <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
          {onMoreOptions ? <button type="button" className="g-btn justify-self-start" onClick={onMoreOptions}>{t('More scheduling options…')}</button> : null}
          {onRestDay ? <button type="button" className="g-btn" onClick={onRestDay} data-testid="picker-rest-day">{t('Rest day this week')}</button> : null}
        </div>
      ) : null}
    </BottomSheet>
  );
}
