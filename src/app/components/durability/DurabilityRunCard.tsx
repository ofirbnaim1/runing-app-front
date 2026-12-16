import { useEffect, useState } from 'react';
import type { DurabilityRunDto, DurabilityRunResponse } from '../../api/durability-contracts';
import { getCoachRunDurability } from '../../api/coach';
import { ltr, t } from '../../i18n/i18n.ts';
import {
  DURABILITY_MIN_TOTAL_SECONDS,
  clockFromMinutes,
  decouplingBand,
  durabilitySkipReason,
  excessText,
  freshLineExamples,
  heldChipText,
  pctText,
  runExplanations,
} from '../../utils/durability';
import { GlassCard, ToneBadge } from '../glass';
import { ExplanationList, LegendItem, Pin, useWidth } from './DurabilityParts';

export const DURABILITY_SECTION_ID = 'durability';

type Load = { status: 'idle' } | { status: 'ready'; data: DurabilityRunResponse };

/** Coach only: loads the run's durability when the run is long enough to reach 90 moving minutes. */
export function useRunDurability(enabled: boolean, athleteEmail: string | null | undefined, activityId: string | null | undefined, totalSeconds: number | null | undefined) {
  const [state, setState] = useState<Load>({ status: 'idle' });
  const asks = enabled && Boolean(athleteEmail) && Boolean(activityId) && (totalSeconds ?? 0) >= DURABILITY_MIN_TOTAL_SECONDS;
  useEffect(() => {
    setState({ status: 'idle' });
    if (!asks || !athleteEmail || !activityId) return;
    let cancelled = false;
    getCoachRunDurability(athleteEmail, activityId)
      .then((data) => { if (!cancelled) setState({ status: 'ready', data }); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [asks, athleteEmail, activityId]);
  return state.status === 'ready' ? state.data : null;
}

/** Whether the card has something to show (a measured run, or a long run with the reason it was not measured). */
export function durabilityCardShown(data: DurabilityRunResponse | null): data is DurabilityRunResponse {
  return Boolean(data) && (data!.run.status === 'ok' || data!.run.status === 'too_slow' || data!.run.status === 'no_baseline');
}

const ACCENT = 'var(--g-accent)';
const AMBER = 'var(--g-partial)';

/** Efficiency per 5-minute window, time left to right; 100% and the break line; grey where nothing is measured. */
function EfficiencyChart({ run, breakBelowPct }: { run: DurabilityRunDto; breakBelowPct: number }) {
  const { ref, width: W } = useWidth<HTMLDivElement>();
  const h = 160;
  const pl = 8, pr = 38, pt = 10, pb = 22;
  const lo = 84, hi = 110;
  const total = Math.max(run.movingMinutes, 1);
  const X = (m: number) => pl + (Math.min(Math.max(m, 0), total) / total) * (W - pl - pr);
  const Y = (p: number) => pt + ((hi - Math.max(lo, Math.min(hi, p))) / (hi - lo)) * (h - pt - pb);
  const measured = run.windows.filter((w) => w.excluded == null);
  const path = measured.map((w, i) => `${i ? 'L' : 'M'}${X(w.minute).toFixed(1)},${Y(w.efficiencyPct).toFixed(1)}`).join('');
  const workEnd = Math.min(run.workEndMinutes, total);
  const breakWindow = run.heldMinutes != null ? measured.find((w) => w.minute - 2.5 >= run.heldMinutes! - 0.05) : undefined;
  const ticks: number[] = [];
  for (let m = 30; m < total - 8; m += 30) ticks.push(m);
  return (
    <div ref={ref} className="min-w-0" data-testid="durability-curve">
      <svg width={W} height={h} viewBox={`0 0 ${W} ${h}`} className="block max-w-full overflow-visible" style={{ direction: 'ltr' }} role="img" aria-label={t('Heart efficiency over the run')}>
        <rect x={X(0)} y={pt} width={X(10) - X(0)} height={h - pt - pb} fill="rgba(255,255,255,.05)" />
        {workEnd < total - 0.5 ? <rect x={X(workEnd)} y={pt} width={X(total) - X(workEnd)} height={h - pt - pb} fill="rgba(255,255,255,.05)" /> : null}
        {run.heldMinutes != null ? <rect x={X(run.heldMinutes)} y={Y(breakBelowPct)} width={Math.max(0, X(workEnd) - X(run.heldMinutes))} height={Y(lo) - Y(breakBelowPct)} fill="rgba(245,199,107,.12)" /> : null}
        <line x1={pl} x2={W - pr} y1={Y(100)} y2={Y(100)} stroke="rgba(255,255,255,.18)" />
        <line x1={pl} x2={W - pr} y1={Y(breakBelowPct)} y2={Y(breakBelowPct)} stroke={AMBER} strokeOpacity={0.75} strokeDasharray="4 4" />
        <text x={W - pr + 4} y={Y(100) + 4} fontSize={12} fill="var(--g-muted)">100%</text>
        <text x={W - pr + 4} y={Y(breakBelowPct) + 4} fontSize={12} fill={AMBER}>{`${breakBelowPct}%`}</text>
        {ticks.map((m) => <text key={m} x={X(m)} y={h - 6} fontSize={12} textAnchor="middle" fill="var(--g-muted)">{clockFromMinutes(m)}</text>)}
        {measured.length > 1 ? (
          <>
            <path d={`${path}L${X(measured[measured.length - 1].minute)},${Y(lo)}L${X(measured[0].minute)},${Y(lo)}Z`} fill="rgba(227,160,255,.13)" />
            <path d={path} fill="none" stroke={ACCENT} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
          </>
        ) : null}
        {run.heldMinutes != null ? <line x1={X(run.heldMinutes)} x2={X(run.heldMinutes)} y1={pt} y2={h - pb} stroke={AMBER} strokeDasharray="3 3" /> : null}
        {breakWindow ? <circle cx={X(breakWindow.minute)} cy={Y(breakWindow.efficiencyPct)} r={4.5} fill={AMBER} stroke="#16131c" strokeWidth={2} /> : null}
      </svg>
    </div>
  );
}

function Stat({ n, value, label }: { n: number; value: string; label: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-[var(--g-r-md)] bg-white/[0.04] px-2.5 py-2">
      <span className="g-num whitespace-nowrap text-lg font-extrabold leading-tight">{value}</span>
      <span className="flex items-start gap-1 t-caption leading-snug text-g-text-2"><Pin n={n} />{label}</span>
    </div>
  );
}

/** Coach only, runs of 90+ moving minutes: how long the heart held the pace (owner 2026-12-16). */
export function DurabilityRunCard({ data }: { data: DurabilityRunResponse }) {
  const { run, rules, freshLine } = data;
  if (run.status !== 'ok') {
    return (
      <GlassCard as="section" id={DURABILITY_SECTION_ID} aria-labelledby="durability-heading" className="flex min-w-0 scroll-mt-28 flex-col gap-2" data-testid="durability-card" data-status={run.status}>
        <h2 id="durability-heading" className="g-label m-0">{t('Durability')}</h2>
        <p className="m-0 t-small text-g-text-2">{durabilitySkipReason(run.status)}</p>
      </GlassCard>
    );
  }
  const band = decouplingBand(run.decouplingPct);
  const intro = freshLine ? (
    <div className="rounded-[var(--g-r-md)] border border-[var(--g-hair)] bg-white/[0.03] px-3 py-2.5" data-testid="durability-intro">
      <p className="m-0 t-small font-semibold text-g-text">{t('What durability is, in plain words')}</p>
      <p className="m-0 t-small text-g-text-2">{t('At the start of a long run every pace costs the heart a fixed number of beats. As the body tires, the same pace starts to cost more beats. Durability is how long the athlete runs before that happens. Like fuel use in a car: at the same speed a sound car uses the same fuel all the way; here the fuel is the heart rate.')}</p>
      <p className="m-0 mt-1.5 t-small text-g-text">{t('The personal table, from minutes 10 to 30 of the runs of the last half year, while still fresh:')}</p>
      <ul className="m-0 mt-1 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 t-small text-g-text" data-testid="durability-table">
        {freshLineExamples(freshLine).map((item) => (
          <li key={item.pace} className="whitespace-nowrap">{t('pace {pace} ≈ {hr} beats', { pace: ltr(item.pace), hr: item.hr })}</li>
        ))}
      </ul>
      <p className="m-0 mt-1.5 t-small text-g-text-2">{t('Not measured: the first 10 minutes (the heart rate is still rising), the cool-down at the end (the heart rate is still high from the fast part) and stops. On climbs and descents the pace is corrected for the grade. Heat is not measured: on a hot day the heart rate rises without fatigue.')}</p>
    </div>
  ) : null;

  return (
    <GlassCard as="section" id={DURABILITY_SECTION_ID} aria-labelledby="durability-heading" className="flex min-w-0 scroll-mt-28 flex-col gap-3" data-testid="durability-card" data-status={run.status}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 id="durability-heading" className="m-0 text-base font-bold text-g-text lg:text-lg">{t('Durability')}</h2>
          <p className="m-0 t-caption text-g-muted">{t('Coach only · runs of 90 minutes and more')}</p>
        </div>
        <span className="inline-flex items-center gap-1.5" data-testid="durability-held">
          <Pin n={1} />
          <ToneBadge tone={run.heldMinutes == null ? 'good' : 'partial'}>{heldChipText(run)}</ToneBadge>
        </span>
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        <span className="inline-flex items-center gap-1.5 t-caption text-g-text-2"><Pin n={2} />{t('Heart efficiency over the run')}</span>
        <EfficiencyChart run={run} breakBelowPct={rules.breakBelowPct} />
        <div className="flex flex-wrap gap-x-4 gap-y-1 t-caption text-g-text-2" data-testid="durability-legend">
          <LegendItem swatch={<i className="inline-block h-[3px] w-3.5 rounded-sm" style={{ background: ACCENT }} />} label={t('Heart efficiency')} />
          <LegendItem swatch={<i className="inline-block h-[3px] w-3.5 rounded-sm" style={{ background: AMBER }} />} label={t('Break line {pct}', { pct: ltr(`${rules.breakBelowPct}%`) })} />
          <LegendItem swatch={<i className="inline-block h-2.5 w-3 rounded-sm bg-white/15" />} label={t('Not measured')} />
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-3 gap-2" data-testid="durability-stats">
        <Stat n={3} value={pctText(run.decouplingPct)} label={band === 'good' ? t('Decoupling · good') : band === 'fair' ? t('Decoupling · fair') : t('Decoupling · high')} />
        <Stat n={4} value={excessText(run.endExcessBpm)} label={t('Beats above normal at the end')} />
        <Stat n={5} value={pctText(run.lowestEfficiencyPct != null ? Math.round(run.lowestEfficiencyPct) : null)} label={t('Lowest efficiency')} />
      </div>

      <ExplanationList items={runExplanations(run, rules)} intro={intro} testId="durability-explanations" />
    </GlassCard>
  );
}
