import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import type { RaceForecast } from '../../../api/race-forecasts';
import { t, tn } from '../../../i18n/i18n.ts';
import { formatDuration, formatPace } from '../../coach-board/race-plan.ts';
import {
  confidenceLabel,
  defaultLadderRung,
  equivalentSeconds,
  forecastLadder,
  formatPercent,
  raceDistanceLabel,
  readinessPercent,
  shortDate,
  signalLabel,
  signedDuration,
  type LadderRung,
  type LadderRungKey,
} from '../../../utils/raceForecast.ts';

// "פירוק החישוב" as a ladder, from the sources to the forecast (owner's pick 2026-11-08, sketch WZuSurFd…).
// Phone: an accordion, one rung open, its evidence under it (3 rows, then "הצגת הכול").
// Computer: the ladder beside the evidence of the selected rung; a long evidence list scrolls inside its panel.

const PHONE_ROWS = 3;

/** A time in an RTL line: always LTR, so "+0:03" never flips. */
function Time({ seconds, signed = false }: { seconds: number; signed?: boolean }) {
  return <bdi dir="ltr" className="g-num">{signed ? signedDuration(seconds) : formatDuration(seconds)}</bdi>;
}

function fmtKm(km: number) {
  return String(Math.round(km * 100) / 100);
}

function rungLabel(rung: LadderRung, forecast: RaceForecast): string {
  if (rung.kind === 'source') return signalLabel(rung.key);
  switch (rung.key) {
    case 'blend': return t('Weighted average');
    case 'shift': return t('Sources disagree');
    case 'floor': return t('Recent race effort');
    case 'readiness': return t('Readiness for {distance}', { distance: raceDistanceLabel(forecast.distanceKm) });
    case 'gaps': return t('Continuity');
    case 'calibration': return t('Calibration');
    default: return t('Forecast');
  }
}

function rungNote(rung: LadderRung, forecast: RaceForecast): string {
  if (rung.kind === 'source') {
    if (rung.key === 'pr') return tn(rung.count, '{count} record or race effort', '{count} records and race efforts');
    if (rung.key === 'key') {
      return forecast.mainParts
        ? tn(rung.count, '{count} session · 6 weeks', '{count} sessions · 6 weeks')
        : tn(rung.count, '{count} fast block of 8m and more', '{count} fast blocks of 8m and more');
    }
    return tn(rung.count, '{count} steady run with heart rate', '{count} steady runs with heart rate');
  }
  switch (rung.key) {
    case 'blend': return t('VDOT {vdot}', { vdot: String(blendVdot(forecast)) });
    case 'shift': return t('The forecast leans to the careful side');
    case 'floor': return t('Not slower than a recent race effort');
    case 'readiness': return t('{percent}% of what the distance needs', { percent: String(readinessPercent(forecast)) });
    case 'gaps': return forecast.readiness.missedWeeks > 0
      ? tn(forecast.readiness.missedWeeks, '{count} missed week', '{count} missed weeks')
      : t('No missed weeks');
    case 'calibration': return forecast.calibration
      ? tn(forecast.calibration.races.length, '{count} past race · {percent}', '{count} past races · {percent}', { percent: formatPercent(forecast.calibration.percent) })
      : t('No past race results yet');
    default: return confidenceLabel(forecast.confidence);
  }
}

/** The blend VDOT before the shift and the floor (forecast.vdot is after them). */
function blendVdot(forecast: RaceForecast) {
  const value = forecast.signals.reduce((sum, signal) => sum + signal.weight * signal.vdot, 0);
  return Math.round(value * 10) / 10;
}

/** `activityId`: the run behind the row; the coach opens it from the row. */
type EvidenceRow = { id: string; title: ReactNode; meta?: ReactNode; value: ReactNode; note?: ReactNode; activityId?: string | null; runTitle?: string };
/** `rung`: the open rung, so Back from the run reopens the ladder on it. */
export type OpenForecastRun = (run: { activityId: string; title?: string; rung: LadderRungKey }) => void;
type OpenRow = (run: { activityId: string; title?: string }) => void;
type Evidence = { text: string; rows: EvidenceRow[]; footer?: string; valueLabel?: string };

function evidenceOf(key: LadderRungKey, forecast: RaceForecast): Evidence {
  const km = forecast.distanceKm;
  const equivalent = (vdot: number) => <Time seconds={equivalentSeconds(vdot, km)} />;
  switch (key) {
    case 'pr': {
      const total = forecast.efforts.reduce((sum, effort) => sum + effort.weight, 0) || 1;
      const rows = [...forecast.efforts].sort((a, b) => b.weight - a.weight).map((effort, index): EvidenceRow => ({
        id: `e${index}`,
        title: <>{effort.kind === 'pr' ? t('Personal record') : t('Race effort')} · <bdi dir="ltr">{fmtKm(effort.km)}</bdi> {t('km')} · <Time seconds={effort.seconds} /></>,
        meta: <>{effort.date ? shortDate(effort.date) : t('No date')} · {t('Weight {percent}', { percent: `${Math.round((effort.weight / total) * 100)}%` })}</>,
        value: equivalent(effort.vdot),
        activityId: effort.activityId,
      }));
      return { text: t('Personal records and efforts at race intensity (heart rate 92% and up) of the last 6 months. A newer effort, closer to the distance, weighs more.'), rows, valueLabel: t('Equivalent') };
    }
    case 'key': {
      if (forecast.mainParts) {
        const rows = [...forecast.mainParts].reverse().map((session, index): EvidenceRow => ({
          id: `m${index}`,
          title: <>{shortDate(session.date)} · <bdi dir="ltr">{session.name}</bdi></>,
          meta: (
            <>
              {session.parts.map((part, partIndex) => (
                <span key={partIndex} className="block">
                  <bdi dir="ltr">{part.reps > 1 ? `${part.reps}×${fmtKm(part.km / part.reps)}` : fmtKm(part.km)}</bdi> {t('km')} · {t('actual {actual} / planned {planned}', {
                    actual: formatPace(part.actualPaceSeconds),
                    planned: formatPace(part.targetPaceSeconds),
                  })}
                </span>
              ))}
            </>
          ),
          value: equivalent(session.vdot),
          activityId: session.activityId,
          runTitle: session.name,
        }));
        const count = forecast.mainParts.length;
        return {
          text: t('The main parts of the key sessions of the last 6 weeks: the actual pace against the planned pace.'),
          rows,
          valueLabel: t('Equivalent'),
          footer: t('{count} of 3 sessions · {level}', { count: String(count), level: count >= 3 ? t('Full') : t('Partial') }),
        };
      }
      const rows = [...forecast.blocks].reverse().map((block, index): EvidenceRow => ({
        id: `b${index}`,
        title: <>{shortDate(block.date)} · <bdi dir="ltr">{fmtKm(block.km)}</bdi> {t('km')} · <Time seconds={block.seconds} /></>,
        meta: t('Heart rate {hr}', { hr: String(block.avgHr) }),
        value: equivalent(block.vdot),
        activityId: block.activityId,
      }));
      return { text: t('Fast blocks of 8 minutes and more from the last 6 weeks, by pace and heart rate.'), rows, valueLabel: t('Equivalent') };
    }
    case 'all': {
      const rows = (forecast.steadyList ?? []).map((run, index): EvidenceRow => ({
        id: `s${index}`,
        title: <>{shortDate(run.date)} · <bdi dir="ltr">{fmtKm(run.km)}</bdi> {t('km')} · <Time seconds={run.seconds} /></>,
        meta: t('Heart rate {hr}', { hr: String(run.avgHr) }),
        value: equivalent(run.vdot),
        activityId: run.activityId,
      }));
      return { text: t('Runs of 20 minutes and more at 72–90% of the max heart rate, turned into fitness by the heart rate. The middle value counts.'), rows, valueLabel: t('Equivalent') };
    }
    case 'blend': {
      const rows = forecast.signals.filter((signal) => signal.count > 0).map((signal): EvidenceRow => ({
        id: signal.key,
        title: signalLabel(signal.key),
        meta: t('VDOT {vdot} · weight {percent}', { vdot: String(signal.vdot), percent: `${Math.round(signal.weight * 100)}%` }),
        value: <Time seconds={signal.timeSeconds} />,
      }));
      return { text: t('The weighted average of the fitness (VDOT) of the sources. A source with little data weighs less.'), rows, valueLabel: t('Time alone') };
    }
    case 'shift':
      return {
        text: t('The sources disagree (VDOT spread {spread}), so the forecast leans to the careful side: VDOT −{shift}.', {
          spread: String(forecast.signalSpreadVdot),
          shift: String(forecast.conservativeShiftVdot),
        }),
        rows: [],
      };
    case 'floor':
      return {
        text: t('A race effort of the last 6 weeks (VDOT {vdot}): the forecast is not slower than it.', { vdot: String(forecast.floorVdot ?? '—') }),
        rows: [],
      };
    case 'readiness': {
      const r = forecast.readiness;
      return {
        text: t('The average km of 8 weeks and the longest run of 10 weeks, against what the distance needs. Partial readiness adds up to 8% to the time.'),
        rows: [
          { id: 'weekly', title: t('Average km a week · 8 weeks'), meta: t('Needs {km}', { km: String(Math.round(r.needWeeklyKm)) }), value: <bdi dir="ltr" className="g-num">{Math.round(r.weeklyKm)}</bdi> },
          { id: 'long', title: t('Longest run · 10 weeks'), meta: t('Needs {km}', { km: String(Math.round(r.needLongKm)) }), value: <bdi dir="ltr" className="g-num">{fmtKm(Math.round(r.longestKm * 10) / 10)}</bdi> },
        ],
      };
    }
    case 'gaps':
      return {
        text: t('A week under 40% of the 8-week average counts as missed (the 5 weeks before the last one). Each missed week adds 0.5%.'),
        rows: [],
        footer: forecast.readiness.missedWeeks > 0
          ? tn(forecast.readiness.missedWeeks, '{count} missed week', '{count} missed weeks')
          : t('No missed weeks'),
      };
    case 'calibration': {
      const races = forecast.calibration?.races ?? [];
      return {
        text: races.length > 0
          ? t("The athlete's race results of the last 12 months: the gap counts up to 4%, a newer race weighs more.")
          : t('Not calibrated yet: no race result for this athlete.'),
        valueLabel: races.length > 0 ? t('Gap') : undefined,
        rows: races.map((race): EvidenceRow => ({
          id: race.eventId,
          title: <>{race.title} · {shortDate(race.date)}</>,
          meta: <>{t('Forecast')} <Time seconds={race.forecastSeconds} /> · {t('Actual')} <Time seconds={race.actualSeconds} /></>,
          value: <bdi dir="ltr" className="g-num">{race.gapPercent > 0 ? '+' : race.gapPercent < 0 ? '−' : ''}{formatPercent(race.gapPercent)}</bdi>,
        })),
      };
    }
    default: {
      const model = forecast.uncalibratedSeconds ?? forecast.forecastSeconds;
      return {
        text: t('The model time plus the personal calibration. The range follows the gap between the sources and the amount of data.'),
        rows: [
          { id: 'model', title: t('Model time'), value: <Time seconds={model} /> },
          { id: 'conservative', title: t('Conservative'), value: <Time seconds={forecast.conservativeSeconds} /> },
          { id: 'ambitious', title: t('Ambitious'), value: <Time seconds={forecast.ambitiousSeconds} /> },
        ],
      };
    }
  }
}

function RungValue({ rung }: { rung: LadderRung }) {
  if (rung.kind !== 'step') return <span className="g-rf-rung-value"><Time seconds={rung.seconds} /></span>;
  if (rung.seconds === 0) {
    return (
      <span className="g-rf-rung-value g-muted" aria-label={t('No effect')}>
        <Check className="h-3.5 w-3.5" aria-hidden="true" /> <Time seconds={0} signed />
      </span>
    );
  }
  return <span className="g-rf-rung-value" data-sign={rung.seconds > 0 ? 'slower' : 'faster'}><Time seconds={rung.seconds} signed /></span>;
}

function RungText({ rung, forecast }: { rung: LadderRung; forecast: RaceForecast }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="g-rf-rung-label">
        {rungLabel(rung, forecast)}
        {rung.kind === 'source' ? <bdi dir="ltr" className="g-rf-rung-weight g-num">×{Math.round(rung.weight * 100)}%</bdi> : null}
      </span>
      <span className="g-small g-muted">{rungNote(rung, forecast)}</span>
    </span>
  );
}

function EvidenceBody({ evidence, limit, onOpenRun }: { evidence: Evidence; limit?: number; onOpenRun?: OpenRow }) {
  const [all, setAll] = useState(false);
  const rows = limit && !all ? evidence.rows.slice(0, limit) : evidence.rows;
  // A row with a run opens it; the list keeps a chevron column so every value lines up under its heading.
  const links = Boolean(onOpenRun) && evidence.rows.some((row) => row.activityId);
  return (
    <>
      <p className="g-small m-0">{evidence.text}</p>
      {rows.length > 0 ? (
        <ul className="g-rf-ev-list m-0 p-0" data-links={links ? '' : undefined} data-testid="forecast-evidence-rows">
          {evidence.valueLabel ? (
            <li className="g-rf-ev-head g-small g-muted" aria-hidden="true"><span /><span>{evidence.valueLabel}</span>{links ? <span /> : null}</li>
          ) : null}
          {rows.map((row) => {
            const body = (
              <>
                <span className="flex min-w-0 flex-col">
                  <span className="g-small">{row.title}</span>
                  {row.meta ? <span className="g-small g-muted">{row.meta}</span> : null}
                </span>
                <span className="g-rf-ev-value">{row.value}</span>
              </>
            );
            if (links && onOpenRun && row.activityId) {
              const activityId = row.activityId;
              return (
                <li key={row.id} className="g-rf-ev-row" data-link="">
                  <button
                    type="button"
                    className="g-rf-ev-link"
                    title={t('Open the run')}
                    onClick={() => onOpenRun({ activityId, title: row.runTitle })}
                    data-testid="forecast-evidence-run"
                  >
                    {body}
                    <ChevronRight className="h-4 w-4 g-muted rtl:rotate-180" aria-hidden="true" />
                  </button>
                </li>
              );
            }
            return (
              <li key={row.id} className="g-rf-ev-row">
                {body}
                {links ? <span /> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {limit && !all && evidence.rows.length > limit ? (
        <button type="button" className="g-link g-small self-start" onClick={() => setAll(true)}>
          {t('Show all {count}', { count: String(evidence.rows.length) })}
        </button>
      ) : null}
      {evidence.footer ? <span className="g-small g-muted">{evidence.footer}</span> : null}
    </>
  );
}

/**
 * The breakdown ladder. `split` puts the evidence of the selected rung beside the ladder (computer); otherwise each
 * rung opens under itself. Null when the forecast has no server steps (from before model 3): use the table.
 */
export function ForecastLadder({ forecast, split, onOpenRun, initialRung }: {
  forecast: RaceForecast;
  split: boolean;
  onOpenRun?: OpenForecastRun;
  /** The rung to open first (Back from a run); otherwise the biggest step. */
  initialRung?: LadderRungKey | null;
}) {
  const rungs = useMemo(() => forecastLadder(forecast), [forecast]);
  const known = initialRung && rungs?.some((rung) => rung.key === initialRung) ? initialRung : null;
  const initial = known ?? (rungs ? defaultLadderRung(rungs) : 'blend');
  const [selected, setSelected] = useState<LadderRungKey>(initial);
  const [open, setOpen] = useState<LadderRungKey | null>(known);
  useEffect(() => { setSelected(initial); setOpen(known); }, [forecast, initial, known]);
  const rowOpener = (rung: LadderRungKey): OpenRow | undefined =>
    onOpenRun ? (run) => onOpenRun({ ...run, rung }) : undefined;
  if (!rungs) return null;

  if (!split) {
    return (
      <ol className="g-rf-ladder m-0 p-0" data-testid="forecast-ladder">
        {rungs.map((rung) => {
          const expanded = open === rung.key;
          return (
            <li key={rung.key} className="g-rf-rung-item" data-kind={rung.kind}>
              <button
                type="button"
                className="g-rf-rung"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : rung.key)}
                data-testid={`forecast-rung-${rung.key}`}
              >
                <RungText rung={rung} forecast={forecast} />
                <RungValue rung={rung} />
                <ChevronDown className="g-rf-rung-chevron h-4 w-4" aria-hidden="true" />
              </button>
              {expanded ? (
                <div className="g-rf-ev-inline">
                  <EvidenceBody evidence={evidenceOf(rung.key, forecast)} limit={PHONE_ROWS} onOpenRun={rowOpener(rung.key)} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    );
  }

  const current = rungs.find((rung) => rung.key === selected) ?? rungs[0];
  return (
    <div className="g-rf-ladder-split" data-testid="forecast-ladder">
      <div className="g-rf-ladder m-0 p-0" role="tablist" aria-orientation="vertical" aria-label={t('Breakdown')}>
        {rungs.map((rung) => (
          <div key={rung.key} className="g-rf-rung-item" data-kind={rung.kind}>
            <button
              type="button"
              role="tab"
              id={`forecast-rung-tab-${rung.key}`}
              aria-selected={rung.key === current.key}
              aria-controls="forecast-evidence"
              className="g-rf-rung"
              onClick={() => setSelected(rung.key)}
              data-testid={`forecast-rung-${rung.key}`}
            >
              <RungText rung={rung} forecast={forecast} />
              <RungValue rung={rung} />
            </button>
          </div>
        ))}
      </div>
      <section
        id="forecast-evidence"
        role="tabpanel"
        aria-labelledby={`forecast-rung-tab-${current.key}`}
        className="g-rf-evidence"
        data-testid="forecast-evidence"
      >
        <header className="g-rf-evidence-head">
          <span className="g-label">{rungLabel(current, forecast)}</span>
          <RungValue rung={current} />
        </header>
        <div className="g-rf-evidence-body">
          <EvidenceBody key={current.key} evidence={evidenceOf(current.key, forecast)} onOpenRun={rowOpener(current.key)} />
        </div>
      </section>
    </div>
  );
}
