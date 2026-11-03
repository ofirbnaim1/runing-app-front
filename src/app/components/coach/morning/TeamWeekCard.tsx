import type { CoachDashboardResponse } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { buildWeekSegments, describeWeekTrend } from '../../../utils/coachMorning';
import { PulseRow } from './PulseRow';

type BackTarget = { to: string; label: string };

const pct = (value: number) => `${Math.round(value * 100)}%`;

function Meter({ label, value, hint }: { label: string; value: number | null | undefined; hint: string }) {
  return (
    <div className="g-tile g-cm-tile h-full min-w-0">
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
 * The group's week: one card with 4 stats in a 2×2 grid (adherence, then the pulse: main-part pace, key
 * sessions, too fast), one stacked bar of done / missed / expected with direct labels, and the change from
 * last week in words. Execution quality is not here: the main-part pace already says how the work went.
 */
export function TeamWeekCard({ data, back }: { data: CoachDashboardResponse; back: BackTarget }) {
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

      <PulseRow
        pulse={data.pulse}
        back={back}
        leading={<Meter label={t('Adherence')} value={data.teamAdherence} hint={t('Nothing due yet')} />}
      />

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
