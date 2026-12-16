import { useEffect, useState } from 'react';
import type { DurabilityRunDto, DurabilityTrendResponse } from '../../api/durability-contracts';
import { getCoachDurabilityTrend } from '../../api/coach';
import { ltr, t, tn } from '../../i18n/i18n.ts';
import {
  clockFromMinutes,
  dayMonth,
  durabilityRunLabel,
  durabilitySkipReason,
  pctText,
  trendExplanations,
} from '../../utils/durability';
import { GlassCard, ToneBadge } from '../glass';
import { ExplanationList, LegendItem, Pin, useWidth } from './DurabilityParts';

const HELD = 'rgba(227,160,255,.8)';
const DRIFT = 'rgba(245,199,107,.55)';
const COOL = 'repeating-linear-gradient(135deg,rgba(255,255,255,.22) 0 4px,transparent 4px 8px)';

/** Coach only: the athlete's runs of 90+ moving minutes in the last `days` days. */
export function useDurabilityTrend(athleteEmail: string | null | undefined, days: number) {
  const [state, setState] = useState<{ email: string; days: number; data: DurabilityTrendResponse } | null>(null);
  useEffect(() => {
    if (!athleteEmail) return;
    let cancelled = false;
    getCoachDurabilityTrend(athleteEmail, days)
      .then((data) => { if (!cancelled) setState({ email: athleteEmail, days, data }); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [athleteEmail, days]);
  return state && state.email === athleteEmail && state.days === days ? state.data : null;
}

function Swatch({ background }: { background: string }) {
  return <span aria-hidden="true" className="inline-block h-3 w-6 rounded-full" style={{ background }} />;
}

/** One run: held (lilac), after the break (amber) and the cool-down (striped), on a shared time scale. */
function RunRow({ run, title, maxMinutes, onOpen }: { run: DurabilityRunDto; title?: string; maxMinutes: number; onOpen?: (activityId: string) => void }) {
  const workEnd = Math.min(run.workEndMinutes, run.movingMinutes);
  const heldTo = run.heldMinutes ?? workEnd;
  const pc = (m: number) => `${Math.max(0, (m / maxMinutes) * 100).toFixed(1)}%`;
  const status = run.heldMinutes != null
    ? t('Break after {time}', { time: ltr(clockFromMinutes(run.heldMinutes)) })
    : t('Held to the end');
  const content = (
    <>
      <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 t-small">
        <span className="min-w-0 font-semibold text-g-text"><bdi dir="ltr">{dayMonth(run.date)}</bdi>{' · '}<bdi>{durabilityRunLabel(run, title)}</bdi></span>
        <span className="text-g-text-2">{status}{' · '}{t('decoupling {pct}', { pct: pctText(run.decouplingPct) })}</span>
      </span>
      <span className="relative mt-1.5 block h-3 overflow-hidden rounded-full bg-white/5" style={{ direction: 'ltr' }} aria-hidden="true">
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: pc(heldTo), background: HELD }} />
        {run.heldMinutes != null ? <span className="absolute inset-y-0" style={{ left: pc(heldTo), width: pc(workEnd - heldTo), background: DRIFT }} /> : null}
        <span className="absolute inset-y-0" style={{ left: pc(workEnd), width: pc(run.movingMinutes - workEnd), background: COOL }} />
      </span>
    </>
  );
  return onOpen ? (
    <button type="button" className="block w-full min-w-0 border-0 bg-transparent p-0 text-start" onClick={() => onOpen(run.activityId)} data-testid={`durability-row-${run.activityId}`}>{content}</button>
  ) : <div className="min-w-0" data-testid={`durability-row-${run.activityId}`}>{content}</div>;
}

/** Decoupling per run, oldest left; the dashed line at 5%. */
function DecouplingChart({ runs }: { runs: DurabilityRunDto[] }) {
  const { ref, width: W } = useWidth<HTMLDivElement>();
  const h = 180, pl = 32, pr = 10, pt = 16, pb = 26;
  const top = Math.max(10, Math.ceil(Math.max(...runs.map((run) => run.decouplingPct ?? 0)) / 5) * 5);
  const slot = (W - pl - pr) / runs.length;
  const X = (i: number) => pl + (i + 0.5) * slot;
  const Y = (v: number) => pt + ((top - Math.max(0, Math.min(top, v))) / top) * (h - pt - pb);
  const bw = Math.min(28, slot * 0.5);
  const grid = [0, 5, 10, 15, 20].filter((v) => v <= top);
  return (
    <div ref={ref} className="min-w-0" data-testid="durability-decoupling-chart">
      <svg width={W} height={h} viewBox={`0 0 ${W} ${h}`} className="block max-w-full overflow-visible" style={{ direction: 'ltr' }} role="img" aria-label={t('Decoupling in each long run')}>
        {grid.map((v) => (
          <g key={v}>
            <line x1={pl} x2={W - pr} y1={Y(v)} y2={Y(v)} stroke={v === 5 ? 'rgba(245,199,107,.6)' : 'rgba(255,255,255,.08)'} strokeDasharray={v === 5 ? '4 4' : undefined} />
            <text x={pl - 6} y={Y(v) + 4} fontSize={12} textAnchor="end" fill="var(--g-muted)">{`${v}%`}</text>
          </g>
        ))}
        {runs.map((run, i) => {
          const value = run.decouplingPct ?? 0;
          return (
            <g key={run.activityId}>
              <rect x={X(i) - bw / 2} y={Y(value)} width={bw} height={Math.max(1, Y(0) - Y(value))} rx={6} fill={value >= 5 ? 'rgba(245,199,107,.7)' : 'rgba(227,160,255,.75)'} />
              <text x={X(i)} y={Y(Math.max(0, value)) - 5} fontSize={12} textAnchor="middle" fill="var(--g-text)">{`${Math.round(value * 10) / 10}`}</text>
              {slot >= 46 || i % 2 === 0 ? <text x={X(i)} y={h - 8} fontSize={12} textAnchor="middle" fill="var(--g-muted)">{dayMonth(run.date)}</text> : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Coach only, the athlete's performance tab: how long the heart held the pace in each long run (owner 2026-12-16). */
export function DurabilityTrendCard({ athleteEmail, days = 120, titles, onOpenRun }: { athleteEmail?: string; days?: number; titles?: ReadonlyMap<string, string>; onOpenRun?: (activityId: string) => void }) {
  const data = useDurabilityTrend(athleteEmail, days);
  if (!data || (data.runs.length === 0 && data.skipped.length === 0)) return null;
  const runs = data.runs;
  const maxMinutes = Math.max(90, ...runs.map((run) => run.movingMinutes));
  const ticks: number[] = [];
  for (let m = 0; m <= maxMinutes; m += 30) ticks.push(m);

  return (
    <GlassCard as="section" aria-labelledby="durability-trend-heading" className="flex min-w-0 flex-col gap-3" data-testid="durability-trend">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 id="durability-trend-heading" className="m-0 flex items-center gap-1.5 text-base font-bold text-g-text lg:text-lg"><Pin n={1} />{t('Durability in long runs')}</h2>
          <p className="m-0 t-caption text-g-muted">{t('Coach only · runs of 90 minutes and more in the last {count} days', { count: data.days })}</p>
        </div>
        {runs.length ? <ToneBadge tone="neutral">{tn(runs.length, '{count} run', '{count} runs')}</ToneBadge> : null}
      </div>

      {runs.length ? (
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-3" data-testid="durability-rows">
            {runs.map((run) => <RunRow key={run.activityId} run={run} title={titles?.get(run.activityId)} maxMinutes={maxMinutes} onOpen={onOpenRun} />)}
            <div className="relative h-4 t-caption text-g-muted" style={{ direction: 'ltr' }} aria-hidden="true">
              {ticks.map((m) => (
                <span key={m} className="absolute top-0" style={{ left: `${(m / maxMinutes) * 100}%`, transform: m === 0 ? undefined : m / maxMinutes > 0.95 ? 'translateX(-100%)' : 'translateX(-50%)' }}>{clockFromMinutes(m)}</span>
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 t-caption text-g-text-2">
              <LegendItem swatch={<Swatch background={HELD} />} label={t('The heart held')} />
              <LegendItem swatch={<Swatch background={DRIFT} />} label={t('After the break')} />
              <LegendItem swatch={<Swatch background={COOL} />} label={t('Cool-down')} />
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="inline-flex items-center gap-1.5 t-small font-semibold text-g-text"><Pin n={2} />{t('Decoupling in each long run')}</span>
            <DecouplingChart runs={runs} />
            <div className="flex flex-wrap gap-x-4 gap-y-1 t-caption text-g-text-2">
              <LegendItem swatch={<i className="inline-block h-2.5 w-3 rounded-sm" style={{ background: 'rgba(227,160,255,.75)' }} />} label={t('Under 5%')} />
              <LegendItem swatch={<i className="inline-block h-2.5 w-3 rounded-sm" style={{ background: 'rgba(245,199,107,.7)' }} />} label={t('5% and more')} />
            </div>
          </div>
        </div>
      ) : null}

      {data.skipped.length ? (
        <div className="flex min-w-0 flex-col gap-1" data-testid="durability-skipped">
          <p className="m-0 t-small font-semibold text-g-text-2">{t('Not measured')}</p>
          {data.skipped.map((run) => (
            <p key={run.activityId} className="m-0 t-small text-g-muted"><bdi dir="ltr">{dayMonth(run.date)}</bdi>{' · '}<bdi>{durabilityRunLabel(run, titles?.get(run.activityId))}</bdi>{': '}{durabilitySkipReason(run.status)}</p>
          ))}
        </div>
      ) : null}

      {runs.length ? <ExplanationList items={trendExplanations(runs)} testId="durability-trend-explanations" /> : null}
    </GlassCard>
  );
}
