import type { AthleteMetricSource } from '../../api/athlete-metrics';
import { metricSourceLabel, metricSourceTone } from '../../utils/athleteMetrics';
import { ToneBadge } from '../glass';

/** Small tag that says where a metric value came from: Coach, Garmin, Calculated or Athlete. */
export function MetricSourceBadge({ source, className }: { source: AthleteMetricSource | null | undefined; className?: string }) {
  if (!source) return null;
  return (
    <ToneBadge tone={metricSourceTone(source)} plain className={className}>
      {metricSourceLabel(source)}
    </ToneBadge>
  );
}
