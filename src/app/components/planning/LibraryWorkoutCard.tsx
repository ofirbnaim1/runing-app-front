import { useState, type MouseEvent } from 'react';
import { CalendarPlus, MoreHorizontal } from 'lucide-react';
import { CardFooter, CardHeaderAction, GlassCard } from '../glass';
import { useIsDesktopDialog } from '../ui/bottom-sheet';
import { TemplateHoverPreview, TemplatePreviewSheet } from './TemplatePreview';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { StepsStructureBar, formatWorkoutMeta } from './WorkoutStructureBar';
import { CodeReadingLine, RaceTag, WorkoutCodeChip } from './WorkoutCodeChip';
import { liveWorkoutCode } from './workout-code';
import { isBlockWorkout } from './workout-blocks';
import type { WorkoutTemplate } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';

type LibraryWorkoutCardProps = {
  template: WorkoutTemplate;
  /** Hebrew type label, e.g. "אינטרוולים"; '' hides the tag. */
  typeLabel: string;
  /** False for a row the server has not saved yet: its actions stay disabled. */
  actionsEnabled: boolean;
  onSchedule: (template: WorkoutTemplate) => void;
  onEdit: (template: WorkoutTemplate) => void;
  onMove: (template: WorkoutTemplate) => void;
  onDuplicate: (template: WorkoutTemplate) => void;
  onDelete: (template: WorkoutTemplate) => void;
};

/**
 * A compact library card (C6): code and name, a type tag, a race tag when the code aims at a race, the code
 * read as a Hebrew line, the structure profile (hover or tap on a block
 * shows its time / distance and target), distance and approximate time, the card action "Workout details"
 * in the top-left corner, a small "Schedule" button and a menu. Hovering the card shows the workout preview
 * (desktop); on a touch screen a tap on the card body opens the same preview in a bottom sheet.
 */
export function LibraryWorkoutCard({ template, typeLabel, actionsEnabled, onSchedule, onEdit, onMove, onDuplicate, onDelete }: LibraryWorkoutCardProps) {
  const meta = formatWorkoutMeta(template.steps, { withSteps: false });
  const code = liveWorkoutCode(template);
  const summary = (template.description || template.notes || '').trim();
  const isDesktop = useIsDesktopDialog();
  const [sheetOpen, setSheetOpen] = useState(false);
  // On touch a tap on the card body (not on a button or link) opens the preview.
  const onCardClick = (event: MouseEvent<HTMLElement>) => {
    if (isDesktop) return;
    if ((event.target as HTMLElement).closest('button, a, [role="menuitem"]')) return;
    setSheetOpen(true);
  };
  return (
    <li className="min-w-0 list-none">
      <TemplateHoverPreview template={template} enabled={isDesktop} side="bottom" align="center" data-testid="library-card-preview">
        <div className="h-full min-w-0">
          <GlassCard padding="md" className="flex h-full min-w-0 flex-col gap-2.5" data-testid="library-card" onClick={onCardClick}>
            <div className="flex min-w-0 items-start justify-between gap-2">
              <div className="flex min-w-0 flex-col gap-1.5">
                {template.code || typeLabel ? (
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <WorkoutCodeChip code={code} />
                    {typeLabel ? <span className="g-badge g-badge-plain" data-testid="library-card-type">{typeLabel}</span> : null}
                    <RaceTag code={code} />
                  </div>
                ) : null}
                <h2 className="g-h3 m-0 min-w-0 break-words">
                  <button
                    type="button"
                    className="m-0 min-h-11 w-full min-w-0 cursor-pointer border-0 bg-transparent p-0 text-start font-[inherit] text-inherit [overflow-wrap:anywhere]"
                    onClick={() => onEdit(template)}
                    aria-label={t('Edit {name}', { name: template.name })}
                  >
                    {template.name}
                  </button>
                </h2>
                <CodeReadingLine code={code} workoutType={template.workoutType} />
              </div>
              <div className="-my-1 flex shrink-0 items-center gap-1">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="g-icon-btn shrink-0"
                      title={t('More actions')}
                      aria-label={t('More actions for {name}', { name: template.name })}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <MoreHorizontal aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" sideOffset={8} className="z-[60] w-44">
                    <DropdownMenuItem onSelect={() => onEdit(template)}>{t('Edit')}</DropdownMenuItem>
                    <DropdownMenuItem disabled={!actionsEnabled} onSelect={() => { if (actionsEnabled) onMove(template); }}>
                      {t('Move to folder')}
                    </DropdownMenuItem>
                    {isBlockWorkout(template.steps) ? (
                      <DropdownMenuItem disabled={!actionsEnabled} onSelect={() => { if (actionsEnabled) onDuplicate(template); }}>
                        {t('Duplicate')}
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem disabled={!actionsEnabled} variant="destructive" onSelect={() => { if (actionsEnabled) onDelete(template); }}>
                      {t('Delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
            <StepsStructureBar steps={template.steps} height={36} />
            {summary ? <p className="g-small g-muted m-0 line-clamp-1 break-words">{summary}</p> : null}
            <div className="mt-auto flex min-w-0 items-center justify-between gap-2 pt-0.5">
              <span className="g-small g-sub g-num min-w-0 break-words">{meta}</span>
              <button
                type="button"
                className="g-btn g-btn-sm g-btn-accent shrink-0"
                disabled={!actionsEnabled}
                aria-label={t('Schedule {name}', { name: template.name })}
                onClick={() => { if (actionsEnabled) onSchedule(template); }}
              >
                <CalendarPlus aria-hidden="true" />
                {t('Schedule')}
              </button>
            </div>
            <CardFooter>
              <CardHeaderAction onClick={() => onEdit(template)} aria-label={t('Workout details of {name}', { name: template.name })} data-testid="library-card-details">
                {t('Workout details')}
              </CardHeaderAction>
            </CardFooter>
          </GlassCard>
        </div>
      </TemplateHoverPreview>
      <TemplatePreviewSheet
        template={template}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        footer={(
          <>
            <button
              type="button"
              className="g-btn"
              onClick={() => {
                setSheetOpen(false);
                onEdit(template);
              }}
            >
              {t('Workout details')}
            </button>
            <button
              type="button"
              className="g-btn g-btn-accent"
              disabled={!actionsEnabled}
              onClick={() => {
                setSheetOpen(false);
                if (actionsEnabled) onSchedule(template);
              }}
            >
              {t('Schedule')}
            </button>
          </>
        )}
      />
    </li>
  );
}
