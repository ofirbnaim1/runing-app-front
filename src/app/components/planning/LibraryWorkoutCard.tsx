import { CalendarPlus, MoreHorizontal } from 'lucide-react';
import { GlassCard } from '../glass';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { StepsStructureBar, formatWorkoutMeta } from './WorkoutStructureBar';
import { WorkoutCodeChip } from './WorkoutCodeChip';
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
 * A compact library card (C6): code and name, a type tag, the structure profile (hover or tap on a block
 * shows its time / distance and target), distance and approximate time, one main action ("Schedule") and a menu.
 */
export function LibraryWorkoutCard({ template, typeLabel, actionsEnabled, onSchedule, onEdit, onMove, onDuplicate, onDelete }: LibraryWorkoutCardProps) {
  const meta = formatWorkoutMeta(template.steps, { withSteps: false });
  const summary = (template.description || template.notes || '').trim();
  return (
    <GlassCard as="li" padding="md" className="flex min-w-0 flex-col gap-2.5" data-testid="library-card">
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          {template.code || typeLabel ? (
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <WorkoutCodeChip code={template.code} />
              {typeLabel ? <span className="g-badge g-badge-plain" data-testid="library-card-type">{typeLabel}</span> : null}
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
        </div>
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
            <DropdownMenuItem disabled={!actionsEnabled} onSelect={() => { if (actionsEnabled) onDuplicate(template); }}>
              {t('Duplicate')}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!actionsEnabled} variant="destructive" onSelect={() => { if (actionsEnabled) onDelete(template); }}>
              {t('Delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <StepsStructureBar steps={template.steps} height={36} profile />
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
    </GlassCard>
  );
}
