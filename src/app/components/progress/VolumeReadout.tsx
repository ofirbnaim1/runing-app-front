// Hover readout of one bar in the volume-against-plan chart, shared by the athlete's progress screen and the
// coach's athlete view: every part the bar draws, always, and the total, so nobody adds numbers in his head.
import type { ReactNode } from 'react';
import { ltr, t } from '../../i18n/i18n';
import { formatKm } from '../../utils/progressText';
import { CHART_COLORS, ReadoutRow, ReadoutTitle, Swatch } from './ProgressCharts';

export type VolumeReadoutBar = { plannedKm: number; plannedDoneKm: number; unplannedKm: number; totalKm: number };

export function VolumeReadout({ title, bar }: { title: ReactNode; bar: VolumeReadoutBar }) {
  const km = (value: number) => t('{km} km', { km: formatKm(value) });
  const percent = bar.plannedKm > 0 ? Math.round((bar.plannedDoneKm / bar.plannedKm) * 100) : null;
  return (
    <>
      <ReadoutTitle>{title}</ReadoutTitle>
      <ReadoutRow swatch={<Swatch kind="outline" />} label={t('Planned')} value={km(bar.plannedKm)} />
      <ReadoutRow
        swatch={<Swatch color={CHART_COLORS.done} />}
        label={t('Done from the plan')}
        value={percent !== null ? <>{km(bar.plannedDoneKm)} · {ltr(`${percent}%`)}</> : km(bar.plannedDoneKm)}
      />
      <ReadoutRow swatch={<Swatch kind="hatch" />} label={t('Unplanned')} value={km(bar.unplannedKm)} />
      <span className="mt-1 flex items-center gap-1.5 whitespace-nowrap border-t border-white/10 pt-1.5" data-testid="volume-readout-total">
        <span className="w-[18px] shrink-0" aria-hidden="true" />
        <span className="font-semibold text-g-text">{t('Total')}</span>
        <b className="g-num font-semibold text-g-text">{km(bar.totalKm)}</b>
      </span>
    </>
  );
}
