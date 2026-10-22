import { Paintbrush } from 'lucide-react';
import type { WorkoutTemplate } from '../../api/planning-contracts';
import { BottomSheet } from '../glass';
import { t } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
import { formatDuration, formatPace, formatPlannedDistance } from '../../utils/formatters';
import type { CompareRow } from './library-compare';

type LibraryCompareSheetProps = {
  template: WorkoutTemplate | null;
  rows: ReadonlyArray<CompareRow>;
  onOpenChange: (open: boolean) => void;
  onBrush: (template: WorkoutTemplate) => void;
};

/** H3: how one Library workout comes out for each athlete on the board, and what it does to their week. */
export function LibraryCompareSheet({ template, rows, onOpenChange, onBrush }: LibraryCompareSheetProps) {
  return (
    <BottomSheet
      open={Boolean(template)}
      onOpenChange={onOpenChange}
      title={template ? t('{name} for every athlete', { name: template.name }) : ''}
      description={t('Distance, time and main-part pace from each athlete’s own paces, and their week with it.')}
      data-testid="library-compare"
      footer={template ? (
        <button type="button" className="g-btn g-btn-accent" onClick={() => onBrush(template)} data-testid="library-compare-brush">
          <Paintbrush aria-hidden="true" />
          {t('Paint it on the board')}
        </button>
      ) : null}
    >
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full min-w-[30rem] border-collapse text-start t-small">
          <thead>
            <tr className="g-label">
              <th scope="col" className="py-1.5 pe-3 text-start font-medium">{t('Athlete')}</th>
              <th scope="col" className="py-1.5 pe-3 text-end font-medium">{t('Distance')}</th>
              <th scope="col" className="py-1.5 pe-3 text-end font-medium">{t('Time')}</th>
              <th scope="col" className="py-1.5 pe-3 text-end font-medium">{t('Main-part pace')}</th>
              <th scope="col" className="py-1.5 text-end font-medium">{t('Week with it')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.athleteId} className="border-t border-g-hair-soft" data-athlete-id={row.athleteId}>
                <th scope="row" className="max-w-[10rem] truncate py-2 pe-3 text-start font-medium text-g-text">{row.name}</th>
                {row.meters == null ? (
                  <td colSpan={3} className="g-muted py-2 pe-3 text-end">{t('No paces yet')}</td>
                ) : (
                  <>
                    <td className="g-num py-2 pe-3 text-end text-g-text">{formatPlannedDistance(row.meters / 1000)}</td>
                    <td className="g-num py-2 pe-3 text-end">{formatDuration(row.seconds)}</td>
                    <td className="g-num py-2 pe-3 text-end">{formatPace(row.mainPace)}</td>
                  </>
                )}
                <td className={cn('g-num py-2 text-end', row.over ? 'font-semibold text-partial' : 'g-muted')}>
                  {row.week
                    ? <bdi dir="ltr">{row.week.targetKm != null ? `${row.week.afterKm}/${row.week.targetKm}` : `${row.week.afterKm}`}</bdi>
                    : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </BottomSheet>
  );
}
