import { GlassCard } from '../glass';
import { cn } from '../ui/utils';
import { ltr, t } from '../../i18n/i18n.ts';
import { formatPaceClock } from '../../utils/formatters';
import type { CompareVerdict, Delta, DeltaTone } from '../../utils/compareReps';

/** Better is mint, worse is soft amber (never red: a slower day is not an error), unchanged is muted. */
export function deltaToneClass(tone: DeltaTone) {
  return tone === 'good' ? 'g-pos' : tone === 'bad' ? 'text-[var(--g-warning)]' : 'text-g-muted';
}

function Tile({ label, value, unit, delta }: { label: string; value: string; unit?: string; delta: Delta | null }) {
  return (
    <div className="g-tile flex min-w-0 flex-col gap-1 !p-3">
      <span className="t-caption font-semibold text-g-muted">{label}</span>
      <span className="t-lead font-bold tabular-nums text-g-text">
        {value}
        {unit ? <small className="ms-1 t-caption font-medium text-g-muted">{unit}</small> : null}
      </span>
      {delta ? <span className={cn('t-caption font-semibold', deltaToneClass(delta.tone))}>{delta.text}</span> : null}
    </div>
  );
}

/** "Did I improve?": a yes/no answer for the latest run against the reference, with the four numbers behind it. */
export function CompareVerdictCard({ verdict }: { verdict: CompareVerdict }) {
  if (verdict.kind === 'self') {
    return (
      <GlassCard as="section" aria-labelledby="compare-verdict-q" className="flex min-w-0 flex-col gap-1.5" data-testid="compare-verdict">
        <h2 id="compare-verdict-q" className="g-small m-0 font-semibold text-g-muted">{t('Did I improve?')}</h2>
        <p className="g-h2 m-0">{t('The latest run is the reference')}</p>
        <p className="g-small g-sub m-0">{t('Another run can be set as the reference to see the differences.')}</p>
      </GlassCard>
    );
  }

  const { judged } = verdict;
  const tiles = [
    <Tile key="pace" label={judged.isMainSet ? t('Rep pace') : t('Pace')} value={formatPaceClock(judged.paceSeconds)} unit={t('min/km')} delta={verdict.pace} />,
    judged.hr != null ? <Tile key="hr" label={judged.isMainSet ? t('Rep heart rate') : t('Heart rate')} value={ltr(String(Math.round(judged.hr)))} delta={verdict.hr} /> : null,
    judged.spreadSeconds != null ? <Tile key="spread" label={t('Consistency')} value={ltr(`±${Math.round(judged.spreadSeconds / 2)}s`)} delta={verdict.spread} /> : null,
    judged.rpe != null ? <Tile key="rpe" label={t('Feel')} value={ltr(String(judged.rpe))} unit="/10" delta={verdict.rpe} /> : null,
  ].filter(Boolean);

  return (
    <GlassCard
      as="section"
      aria-labelledby="compare-verdict-q"
      className="flex min-w-0 flex-col gap-2"
      data-testid="compare-verdict"
      data-verdict={verdict.kind}
    >
      <h2 id="compare-verdict-q" className="g-small m-0 font-semibold text-g-muted">{t('Did I improve?')}</h2>
      <p className="g-h2 m-0" aria-live="polite">{verdict.answer}</p>
      <p className="g-small g-sub m-0">{verdict.why}</p>
      <div className="mt-2 grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-4">{tiles}</div>
    </GlassCard>
  );
}
