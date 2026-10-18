import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { t } from '../../../i18n/i18n.ts';
import { GlassCard, GlassEmptyState, SegmentedControl } from '../../glass';
import { formatClock, formatPaceClock } from '../../../utils/raceCalculator.ts';
import { mapPaceTableForDisplay } from '../../../utils/trainingProfile';
import { runnersToText, type RunnerLine } from '../../../utils/raceGroup';
import type { RaceCalculatorResponseDto } from '../../../api/race-calculator';
import { RunnerTable, type RunnerRow } from './RunnerTable';
import { EquivalentTimes, Num, RunnerStatusCell, TARGETS, distanceLabel, predictionAt, type Runner, type TargetKey } from './shared';

type Props = {
  runners: Runner[];
  target: TargetKey;
  onTargetChange: (key: TargetKey) => void;
};

function PaceTable({ response }: { response: RaceCalculatorResponseDto }) {
  const rows = mapPaceTableForDisplay({ paceTable: response.paceTable });
  if (rows.length === 0) return null;
  return (
    <div className="g-table-scroll">
      <table className="g-table w-full">
        <caption className="sr-only">{t('Training paces')}</caption>
        <thead>
          <tr><th scope="col">{t('Pace')}</th><th scope="col">{t('Target')}</th><th scope="col">{t('Zone')}</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.code}>
              <th scope="row" className="whitespace-nowrap py-[11px] text-start t-cell font-medium normal-case tracking-normal text-g-text">
                <span className="g-num text-g-muted">{row.code}</span> {row.name}
              </th>
              <td dir="ltr" className="g-num whitespace-nowrap text-end">{row.pace}</td>
              <td>
                {row.zoneLabel ? (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-g-text-2">
                    <span className={`g-dot ${row.zoneColorClass ?? ''}`} aria-hidden="true" />{row.zoneLabel}
                  </span>
                ) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RunnerDetail({ runner }: { runner: Runner }) {
  if (runner.state.status !== 'ready') return null;
  const { response, vdotSource } = runner.state;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {vdotSource ? <p className="g-small g-muted m-0">{vdotSource}</p> : null}
      <EquivalentTimes response={response} />
      <PaceTable response={response} />
      <p className="g-small g-muted m-0">
        {response.outOfRange
          ? t('Outside the Daniels table range (30–85); values are capped.')
          : t('Paces below use table row {row}.', { row: response.tableVdot })}
      </p>
    </div>
  );
}

/** Prediction: the big result for one runner, one compact table for several. */
export function PredictResults({ runners, target, onTargetChange }: Props) {
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');
  const label = distanceLabel(target);

  const rows: RunnerRow[] = useMemo(() => runners.map((runner) => {
    const hit = predictionAt(runner.state, target);
    return { runner, seconds: hit?.seconds ?? null, pace: hit?.pace ?? null, detail: <RunnerDetail runner={runner} /> };
  }), [runners, target]);

  const lines: RunnerLine[] = rows
    .filter((row) => row.seconds != null && row.pace != null && row.runner.state.status === 'ready')
    .map((row) => ({ name: row.runner.name, seconds: row.seconds as number, paceSecondsPerKm: row.pace as number, vdot: row.runner.state.status === 'ready' ? row.runner.state.vdot : null }));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(runnersToText(label, lines));
      setCopied('done');
    } catch {
      setCopied('failed');
    }
    window.setTimeout(() => setCopied('idle'), 2500);
  };

  const single = runners.length === 1 ? runners[0] : null;
  const singleHit = single ? predictionAt(single.state, target) : null;

  return (
    <GlassCard as="section" aria-labelledby="rc-result" className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <h2 className="g-h3 m-0" id="rc-result">{t('Predicted time')} · {label}</h2>
        <SegmentedControl
          className="g-seg-fill [&_.g-seg-option]:px-1.5"
          ariaLabel={t('Target distance')}
          value={target}
          onChange={onTargetChange}
          options={TARGETS.map((item) => ({ value: item.key, label: distanceLabel(item.key) }))}
        />
      </div>

      {runners.length === 0 ? (
        <GlassEmptyState variant="none" title={t('Pick who runs')} description={t('Choose a recent result, or one or more athletes: each gets a prediction from their own VDOT.')} />
      ) : single ? (
        <div className="flex min-w-0 flex-col gap-4" aria-live="polite">
          {singleHit && single.state.status === 'ready' ? (
            <div className="flex min-w-0 flex-wrap items-end gap-x-8 gap-y-2">
              <div className="flex min-w-0 flex-col">
                <span className="g-label">{t('Predicted time')}</span>
                <Num className="g-big leading-none">{formatClock(singleHit.seconds)}</Num>
              </div>
              <div className="flex min-w-0 flex-col">
                <span className="g-label">{t('Pace')}</span>
                <span className="g-mid"><Num>{formatPaceClock(singleHit.pace)}</Num> <span className="g-small g-muted">{t('/km')}</span></span>
              </div>
              <div className="flex min-w-0 flex-col">
                <span className="g-label">VDOT</span>
                <Num className="g-mid">{single.state.vdot.toFixed(1)}</Num>
              </div>
            </div>
          ) : <RunnerStatusCell state={single.state} />}
          <RunnerDetail runner={single} />
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-3" aria-live="polite">
          <RunnerTable rows={rows} caption={t('Race prediction')} timeHeader={t('Predicted time')} />
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <button type="button" className="g-btn g-btn-sm" disabled={lines.length === 0} onClick={() => void copy()}>
              {copied === 'done' ? <Check aria-hidden="true" className="h-4 w-4" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
              {t('Copy table for WhatsApp')}
            </button>
            <span className="g-small g-muted" role="status">
              {copied === 'done' ? t('Copied.') : copied === 'failed' ? t('Copy failed. Select the table and copy it manually.') : ''}
            </span>
          </div>
        </div>
      )}
      <p className="g-small g-muted m-0">
        {t('Source: Daniels VDOT table. Between 5K and the marathon the times are interpolated between table distances (Riegel-style); below 5K they follow the Daniels–Gilbert curve. Predictions assume equal training for the distance.')}
      </p>
    </GlassCard>
  );
}
