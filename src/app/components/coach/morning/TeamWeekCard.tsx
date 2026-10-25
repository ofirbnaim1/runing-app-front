import type { CoachDashboardResponse } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { buildWeekSegments, describeWeekTrend } from '../../../utils/coachMorning';

const pct = (value: number) => `${Math.round(value * 100)}%`;

function Meter({ label, value, hint }: { label: string; value: number | null | undefined; hint: string }) {
  return (
    <div className="g-tile g-cm-tile min-w-0">
      <span className="g-label">{label}</span>
      {value != null ? (
        <>
          <span className="g-cm-tile-value g-num" dir="ltr">{pct(value)}</span>
          <span className="g-cm-meter" aria-hidden="true">
            <span style={{ width: pct(Math.min(1, Math.max(0, value))) }} />
          </span>
        </>
      ) : (
        <span className="g-cm-tile-empty">{hint}</span>
      )}
    </div>
  );
}

/**
 * The group's week (A+ part D): adherence and execution quality as meters, one stacked bar of done /
 * partial / missed / expected with direct labels, and the change from last week in words.
 */
export function TeamWeekCard({ data }: { data: CoachDashboardResponse }) {
  const segments = buildWeekSegments(data);
  const total = segments.reduce((sum, segment) => sum + segment.count, 0);
  const trend = describeWeekTrend(data);
  const km = Math.round(data.distanceKm ?? 0);

  return (
    <section aria-labelledby="hub-group-week" className="g-glass g-card flex min-w-0 flex-col gap-3" data-section="week">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <h2 className="g-label m-0" id="hub-group-week">{t("The group's week")}</h2>
        <span className="g-small g-muted g-num" dir="auto">{t('{km} km', { km: km.toLocaleString() })}</span>
      </div>

      <div className="grid min-w-0 grid-cols-2 gap-2">
        <Meter label={t('Adherence')} value={data.teamAdherence} hint={t('Nothing due yet')} />
        <Meter label={t('Execution quality')} value={data.teamCompliance} hint={t('No results yet')} />
      </div>

      {total > 0 ? (
        <div className="flex min-w-0 flex-col gap-2">
          <div
            className="g-cm-stack"
            role="img"
            aria-label={segments.map((segment) => segment.label).join(', ')}
          >
            {segments.map((segment) => (
              <span key={segment.key} data-seg={segment.key} style={{ flexGrow: segment.count }} />
            ))}
          </div>
          <ul className="g-cm-legend m-0 list-none p-0" aria-hidden="true">
            {segments.map((segment) => (
              <li key={segment.key}><span className="g-cm-seg-dot" data-seg={segment.key} />{segment.label}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {trend ? <p className="g-small g-sub m-0">{trend}</p> : null}
    </section>
  );
}
