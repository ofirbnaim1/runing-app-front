import { ArrowLeft, FolderPlus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { BottomSheet } from '../ui/bottom-sheet';
import { t, tn } from '../../i18n/i18n.ts';
import { CodeReadingLine, WorkoutCodeChip } from './WorkoutCodeChip';
import { WORKOUT_TYPE_LABELS } from './library-folders';
import { groupOrganizeRows, planLibraryOrganize, type OrganizeRow } from './library-organize';
import type { WorkoutTypeValue } from './workout-code';

type LibraryOrganizeSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  applying: boolean;
  onApply: (rows: OrganizeRow[]) => void;
};

const typeFolderName = (type: WorkoutTypeValue) => t(WORKOUT_TYPE_LABELS[type]);

/**
 * "Organize the Library": a before/after preview of the new names, filed by type folder. Every workout starts
 * selected; the coach can leave out a whole folder or a single workout before applying.
 */
export function LibraryOrganizeSheet({ open, onOpenChange, templates, folders, applying, onApply }: LibraryOrganizeSheetProps) {
  const rows = useMemo(() => (open ? planLibraryOrganize(templates, folders, typeFolderName) : []), [open, templates, folders]);
  const groups = useMemo(() => groupOrganizeRows(rows), [rows]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (open) setSelected(new Set(rows.map((row) => row.template.templateId)));
  }, [open, rows]);

  const toggle = (ids: string[], on: boolean) => setSelected((current) => {
    const next = new Set(current);
    for (const id of ids) (on ? next.add(id) : next.delete(id));
    return next;
  });
  const chosen = rows.filter((row) => selected.has(row.template.templateId));

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={t('Organize the Library')}
      description={t('Every workout gets a name in the new method and moves to the folder of its type. Clear a folder or a workout to leave it as it is.')}
      data-testid="library-organize"
      footer={rows.length > 0 ? (
        <>
          <button type="button" className="g-btn" onClick={() => onOpenChange(false)} disabled={applying}>{t('Cancel')}</button>
          <button type="button" className="g-btn g-btn-accent" disabled={applying || chosen.length === 0} onClick={() => onApply(chosen)} data-testid="library-organize-apply">
            {applying ? t('Organizing...') : tn(chosen.length, 'Organize {count} workout', 'Organize {count} workouts')}
          </button>
        </>
      ) : undefined}
    >
      {rows.length === 0 ? (
        <p className="g-small g-muted m-0">{t('The Library is already organized.')}</p>
      ) : (
        <div className="flex min-w-0 flex-col gap-5">
          {groups.map((group) => {
            const ids = group.rows.map((row) => row.template.templateId);
            const on = ids.filter((id) => selected.has(id)).length;
            return (
              <section key={group.folderName || 'stay'} className="flex min-w-0 flex-col gap-2" data-testid="library-organize-group">
                <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={on === ids.length}
                    ref={(input) => { if (input) input.indeterminate = on > 0 && on < ids.length; }}
                    onChange={(event) => toggle(ids, event.target.checked)}
                    className="h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
                  />
                  <span className="g-label m-0 min-w-0 flex-1 truncate">{group.folderName || t('Stay in their folder')}</span>
                  {group.folderName && !group.folderId ? (
                    <span className="g-badge g-badge-plain shrink-0"><FolderPlus className="h-3 w-3" aria-hidden="true" />{t('New folder')}</span>
                  ) : null}
                  <span className="g-small g-muted g-num shrink-0"><bdi>{on}/{ids.length}</bdi></span>
                </label>
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {group.rows.map((row) => (
                    <li key={row.template.templateId}>
                      <label className="g-solid flex min-w-0 cursor-pointer items-start gap-3 rounded-g-md px-3 py-2.5" data-template-id={row.template.templateId}>
                        <input
                          type="checkbox"
                          checked={selected.has(row.template.templateId)}
                          onChange={(event) => toggle([row.template.templateId], event.target.checked)}
                          className="mt-1 h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
                        />
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="g-small g-muted min-w-0 truncate line-through decoration-g-muted/60" title={row.template.name}>
                            <bdi>{row.template.name || row.template.code}</bdi>
                          </span>
                          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-g-muted" aria-hidden="true" />
                            <WorkoutCodeChip code={row.code} className="max-w-[85%]" />
                            {row.changes.type ? <span className="g-badge g-badge-plain shrink-0">{t(WORKOUT_TYPE_LABELS[row.type])}</span> : null}
                            {row.named ? <span className="g-badge g-badge-plain shrink-0">{t('Special name kept')}</span> : null}
                          </span>
                          <CodeReadingLine code={row.code} workoutType={row.type} />
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </BottomSheet>
  );
}
