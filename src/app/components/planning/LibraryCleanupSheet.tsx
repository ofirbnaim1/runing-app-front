import { Pencil, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import type { WorkoutTemplate } from '../../api/planning-contracts';
import { BottomSheet } from '../ui/bottom-sheet';
import { t, tn } from '../../i18n/i18n.ts';
import { formatAppDate } from '../../utils/formatters';
import { WorkoutCodeChip } from './WorkoutCodeChip';
import { liveWorkoutCode } from './workout-code';
import { findFixedPaceTemplates, findNearDuplicates } from './library-cleanup';

type LibraryCleanupSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: ReadonlyArray<WorkoutTemplate>;
  onEdit: (template: WorkoutTemplate) => void;
  onDelete: (template: WorkoutTemplate) => void;
};

/** E8: near-identical workouts to merge and fixed-pace workouts to convert, each one action away. */
export function LibraryCleanupSheet({ open, onOpenChange, templates, onEdit, onDelete }: LibraryCleanupSheetProps) {
  const duplicates = useMemo(() => findNearDuplicates(templates), [templates]);
  const fixed = useMemo(() => findFixedPaceTemplates(templates), [templates]);

  const row = (template: WorkoutTemplate, note: string) => (
    <li key={template.templateId} className="g-solid flex min-w-0 items-center gap-2 rounded-g-md px-3 py-2" data-template-id={template.templateId}>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="min-w-0 truncate font-medium text-g-text">{template.name}</span>
        <span className="flex min-w-0 items-center gap-2">
          <WorkoutCodeChip code={liveWorkoutCode(template)} className="max-w-[60%]" />
          <span className="g-small g-muted min-w-0 truncate">{note}</span>
        </span>
      </span>
      <button type="button" className="g-icon-btn shrink-0" aria-label={t('Edit {name}', { name: template.name })} title={t('Edit')} onClick={() => onEdit(template)}>
        <Pencil aria-hidden="true" />
      </button>
      <button type="button" className="g-icon-btn shrink-0" aria-label={t('Delete {name}', { name: template.name })} title={t('Delete')} onClick={() => onDelete(template)}>
        <Trash2 aria-hidden="true" />
      </button>
    </li>
  );

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('Clean up the Library')}
      description={t('Workouts with the same steps, and workouts with a fixed pace that does not adapt to each athlete.')}
      data-testid="library-cleanup"
    >
      <div className="flex min-w-0 flex-col gap-5">
        <section className="flex min-w-0 flex-col gap-2" aria-label={t('Near-identical workouts')}>
          <h3 className="g-label m-0">{t('Near-identical workouts')}</h3>
          {duplicates.length === 0 ? (
            <p className="g-small g-muted m-0">{t('No two workouts have the same steps.')}</p>
          ) : duplicates.map((group) => (
            <div key={group[0].templateId} className="flex min-w-0 flex-col gap-1.5" data-testid="library-cleanup-group">
              <span className="g-small g-sub">{tn(group.length, '{count} workout with the same steps. Keep one and delete the rest.', '{count} workouts with the same steps. Keep one and delete the rest.')}</span>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {group.map((template, index) => row(template, index === 0
                  ? t('Edited last, {date}', { date: formatAppDate(template.updatedAt) || '' })
                  : t('Edited {date}', { date: formatAppDate(template.updatedAt) || '' })))}
              </ul>
            </div>
          ))}
        </section>
        <section className="flex min-w-0 flex-col gap-2" aria-label={t('Fixed pace')}>
          <h3 className="g-label m-0">{t('Fixed pace')}</h3>
          {fixed.length === 0 ? (
            <p className="g-small g-muted m-0">{t('Every workout uses paces that adapt to each athlete.')}</p>
          ) : (
            <>
              <span className="g-small g-sub">{t('Open a workout and use “Convert to VDOT paces”.')}</span>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{fixed.map((template) => row(template, t('Fixed')))}</ul>
            </>
          )}
        </section>
      </div>
    </BottomSheet>
  );
}

/** How many items the cleanup sheet would list; the header button shows it. */
export function countLibraryCleanup(templates: ReadonlyArray<WorkoutTemplate>): number {
  return findNearDuplicates(templates).reduce((sum, group) => sum + group.length - 1, 0) + findFixedPaceTemplates(templates).length;
}
