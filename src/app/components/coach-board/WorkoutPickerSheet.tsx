import { useState, type ReactNode } from 'react';
import type { WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { BottomSheet } from '../ui/bottom-sheet';
import { LibraryBrowser } from './LibraryBrowser';

// S7-07: choosing a Library workout while scheduling or replacing. One BottomSheet: a sheet on a phone (search,
// favorites, recent, folders), a centred dialog on desktop. One tap on a workout picks it. Board studio 6: with
// targets (athletes picked on a day), a tap opens the row with the fit lens and the sticky button assigns it.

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
  /** Targets first: the open workout is assigned to them all. */
  targets?: { count: number; renderLens: (template: WorkoutTemplate) => ReactNode; onAssign: (template: WorkoutTemplate) => void };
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
  targets,
}: WorkoutPickerSheetProps) {
  const [chosen, setChosen] = useState<WorkoutTemplate | null>(null);
  const footer = targets ? (
    <button
      type="button"
      className="g-btn g-btn-accent w-full"
      disabled={!chosen}
      onClick={() => { if (chosen) targets.onAssign(chosen); }}
      data-testid="picker-assign"
    >
      {chosen ? t('Assign to {count}', { count: targets.count }) : t('Choose a workout for all')}
    </button>
  ) : undefined;
  return (
    <BottomSheet open={open} onOpenChange={(next) => { if (!next) setChosen(null); onOpenChange(next); }} title={title} description={description} size="lg" footer={footer} data-testid="workout-picker-sheet">
      <LibraryBrowser
        mode="pick"
        templates={templates}
        folders={folders}
        favorites={favorites}
        recent={recent}
        onToggleFavorite={onToggleFavorite}
        onPick={onPick}
        renderOpen={targets?.renderLens}
        onOpenTemplate={targets ? setChosen : undefined}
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
