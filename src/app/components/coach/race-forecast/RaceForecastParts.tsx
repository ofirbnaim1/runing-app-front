import { useEffect, useState } from 'react';
import type { RaceForecast, RaceForecastItem, RaceForecastMainPart } from '../../../api/race-forecasts';
import { t } from '../../../i18n/i18n.ts';
import { DurationField } from '../../DurationField';
import { ToneBadge } from '../../glass';
import { formatDuration, parseGoalTime } from '../../coach-board/race-plan.ts';
import {
  GOAL_STEP_SECONDS,
  raceDayText,
  racePace,
  approvedSplits,
  confidenceLabel,
  confidenceLevel,
  confidenceTone,
  forecastImpacts,
  formatPercent,
  nudgeGoal,
  raceDistanceLabel,
  readinessPercent,
  comparableResultSeconds,
  resultGapWords,
  shortCourseNote,
  signalLabel,
  signedDuration,
} from '../../../utils/raceForecast.ts';
import { formatDurationUnits } from '../../../utils/formatters.ts';

// Shared parts of the coach race-time forecast: badge, range, breakdown, VDOT chart, past races, splits,
// the goal adjuster and the "how the forecast is computed" explanation.

export function ConfidenceBadge({ confidence, onInfo }: { confidence: RaceForecast['confidence']; onInfo?: () => void }) {
  const badge = <ToneBadge tone={confidenceTone(confidence)}>{confidenceLabel(confidence)}{onInfo ? ' ⓘ' : ''}</ToneBadge>;
  if (!onInfo) return badge;
  return (
    <button type="button" className="g-rf-badge-btn" onClick={onInfo} aria-label={t('What the confidence is based on')}>
      {badge}
    </button>
  );
}

export type RangeTileKey = 'conservative' | 'goal' | 'ambitious';

export function rangeTileSeconds(forecast: RaceForecast, key: RangeTileKey): number {
  if (key === 'conservative') return forecast.conservativeSeconds;
  if (key === 'ambitious') return forecast.ambitiousSeconds;
  return forecast.forecastSeconds;
}

/** The three times; tapping one selects it and the average pace above follows it. */
export function RangeTiles({ forecast, selected = 'goal', onSelect }: { forecast: RaceForecast; selected?: RangeTileKey; onSelect?: (key: RangeTileKey) => void }) {
  const tiles: { key: RangeTileKey; label: string }[] = [
    { key: 'conservative', label: t('Conservative') },
    { key: 'goal', label: t('Goal') },
    { key: 'ambitious', label: t('Ambitious') },
  ];
  return (
    <div className="grid min-w-0 grid-cols-3 gap-2" role="radiogroup" aria-label={t('Suggested goal time')}>
      {tiles.map((tile) => {
        const active = tile.key === selected;
        return (
          <button
            key={tile.key}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onSelect?.(tile.key)}
            className="g-tile flex min-w-0 cursor-pointer flex-col items-center gap-1 px-2 py-3"
            data-main={active || undefined}
          >
            <span className="g-label">{tile.label}</span>
            <span className={active ? 'g-rf-time-main g-num' : 'g-rf-time g-num'} dir="ltr">{formatDuration(rangeTileSeconds(forecast, tile.key))}</span>
            <span className="g-small g-muted g-num">{t('{pace}/km', { pace: racePace(rangeTileSeconds(forecast, tile.key), forecast.distanceKm) })}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Coach-only breakdown: each signal's time and weight, then what readiness and missed weeks added. */
export function ForecastBreakdown({ forecast }: { forecast: RaceForecast }) {
  const impacts = forecastImpacts(forecast);
  const readiness = readinessPercent(forecast);
  return (
    <div className="g-table-scroll">
      <table className="g-table g-rf-table">
        <thead>
          <tr>
            <th scope="col">{t('Signal')}</th>
            <th scope="col">{t('Source')}</th>
            <th scope="col">{t('Weight')}</th>
            <th scope="col">{t('Time alone')}</th>
          </tr>
        </thead>
        <tbody>
          {forecast.signals.map((signal) => (
            <tr key={signal.key}>
              <td>{signal.key === 'key' && forecast.mainParts ? t('Main parts') : signalLabel(signal.key)}</td>
              <td className="g-muted g-rf-wrap">{signalSource(signal.key, signal.count, Boolean(forecast.mainParts))}</td>
              <td className="g-num" dir="ltr">{Math.round(signal.weight * 100)}%</td>
              <td className="g-num" dir="ltr">{signal.count > 0 ? formatDuration(signal.timeSeconds) : '—'}</td>
            </tr>
          ))}
          <tr>
            <td>{t('Readiness')}</td>
            <td className="g-muted g-rf-wrap">{t('{percent}% of what the distance needs', { percent: String(readiness) })}</td>
            <td>—</td>
            <td className="g-num" dir="ltr">{signedDuration(impacts[0].seconds)}</td>
          </tr>
          <tr>
            <td>{t('Continuity')}</td>
            <td className="g-muted g-rf-wrap">{forecast.readiness.missedWeeks > 0
              ? t('{count} missed weeks', { count: String(forecast.readiness.missedWeeks) })
              : t('No missed weeks')}</td>
            <td>—</td>
            <td className="g-num" dir="ltr">{signedDuration(impacts[1].seconds)}</td>
          </tr>
          <tr>
            <td>{t('Calibration')}</td>
            <td className="g-muted g-rf-wrap">{forecast.calibration
              ? t('{count} past races · {percent}', { count: String(forecast.calibration.races.length), percent: formatPercent(forecast.calibration.percent) })
              : t('No past race results yet')}</td>
            <td>—</td>
            <td className="g-num" dir="ltr">{forecast.calibration ? signedDuration(forecast.calibration.seconds) : '—'}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

const ANCHOR_LETTER: Record<string, string> = { threshold: 'T', interval: 'I', '5k': '5K', '10k': '10K', half: 'HM', marathon: 'M' };

/** "15×400@I", "9K@M", "2K@M+15s": reps × one rep's extent, @ right after it. */
function mainPartText(part: RaceForecastMainPart) {
  const each = part.km / Math.max(1, part.reps);
  const extent = each < 1 ? String(Math.round(each * 1000)) : `${Math.round(each * 10) / 10}K`;
  const anchor = `${ANCHOR_LETTER[part.kind] ?? part.kind}${part.offsetSeconds > 0 ? `+${part.offsetSeconds}s` : ''}`;
  return `${part.reps > 1 ? `${part.reps}×${extent}` : extent}@${anchor}`;
}

const paceText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

/** The key sessions behind "חלקים מרכזיים": each main part's actual pace against its target, and the session VDOT. */
export function MainPartsList({ forecast }: { forecast: RaceForecast }) {
  const sessions = [...(forecast.mainParts ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  if (sessions.length === 0) return null;
  return (
    <section className="flex min-w-0 flex-col gap-1" data-testid="forecast-main-parts">
      <h3 className="g-label m-0">{t('Main parts · last 6 weeks')}</h3>
      <span className="g-small g-muted">{t('Actual / target pace of the reps, without the rests')}</span>
      <ul className="g-rf-main">
        {sessions.map((session) => (
          <li key={`${session.date}-${session.name}`} className="g-rf-main-row">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="t-body min-w-0">
                <span className="g-muted g-num">{session.date.slice(8, 10)}.{session.date.slice(5, 7)}</span>
                {' · '}
                <span dir="ltr">{session.name.replace(/·~[\d.]+KM$/i, '')}</span>
              </span>
              <span className="g-small g-muted flex min-w-0 flex-wrap gap-x-3">
                {session.parts.map((part, index) => (
                  <span key={index} className="g-num" dir="ltr">{mainPartText(part)} · {paceText(part.actualPaceSeconds)}/{paceText(part.targetPaceSeconds)}</span>
                ))}
              </span>
            </div>
            <span className="g-num g-rf-main-vdot" dir="ltr">{session.vdot.toFixed(1)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function signalSource(key: string, count: number, mainParts = false) {
  if (count === 0) return t('No data');
  if (key === 'pr') return t('{count} records and race efforts', { count: String(count) });
  if (key === 'key') return mainParts ? t('{count} sessions · 6 weeks', { count: String(count) }) : t('{count} fast blocks of 8m and more', { count: String(count) });
  return t('{count} steady runs with heart rate', { count: String(count) });
}

/** "מכויל": which of the athlete's races moved the forecast, and by how much. */
export function CalibrationLine({ forecast }: { forecast: RaceForecast }) {
  const calibration = forecast.calibration;
  if (!calibration || calibration.races.length === 0) {
    return <span className="g-small g-muted">{t('Not calibrated yet: no race result for this athlete.')}</span>;
  }
  const last = calibration.races[0];
  const words = calibration.seconds === 0 ? t('no change')
    : calibration.seconds > 0 ? t('now slower by {amount}', { amount: formatDuration(Math.abs(calibration.seconds)) })
    : t('now faster by {amount}', { amount: formatDuration(Math.abs(calibration.seconds)) });
  return (
    <span className="g-rf-cal g-small" data-testid="forecast-calibration">
      <span className="g-rf-cal-dot" aria-hidden="true" />
      {calibration.races.length === 1
        ? t('Calibrated by {race} ({date}): forecast {forecast}, result {actual} · {words}', {
          race: last.title,
          date: raceDayText(last.date),
          forecast: formatDuration(last.forecastSeconds),
          actual: formatDuration(last.actualSeconds),
          words,
        })
        : t('Calibrated by {count} races of the last 12 months (latest {race}, {date}) · {words}', {
          count: String(calibration.races.length),
          race: last.title,
          date: raceDayText(last.date),
          words,
        })}
    </span>
  );
}

export function ReadinessLine({ forecast }: { forecast: RaceForecast }) {
  const r = forecast.readiness;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <span className="g-label">{t('Readiness for {distance}', { distance: raceDistanceLabel(forecast.distanceKm) })}</span>
        <span className="g-num t-body" dir="ltr">{readinessPercent(forecast)}%</span>
      </div>
      <span className="g-cm-meter" aria-hidden="true"><span style={{ width: `${readinessPercent(forecast)}%` }} /></span>
      <p className="g-small g-muted m-0">
        {t('Average {weekly} km a week (needs {needWeekly}) · longest run {longest} km (needs {needLong}).', {
          weekly: String(Math.round(r.weeklyKm)),
          needWeekly: String(Math.round(r.needWeeklyKm)),
          longest: String(Math.round(r.longestKm * 10) / 10),
          needLong: String(Math.round(r.needLongKm)),
        })}
      </p>
    </div>
  );
}

/** VDOT over the 12 weeks: dots = key-session blocks, rings = records and race efforts, dashed = the blend. */
export function VdotChart({ forecast }: { forecast: RaceForecast }) {
  const asOf = Date.parse(`${forecast.asOf.slice(0, 10)}T12:00:00`);
  const dayOf = (date?: string | null) => (date ? Math.round((asOf - Date.parse(`${date.slice(0, 10)}T12:00:00`)) / 86_400_000) : null);
  const blocks = (forecast.mainParts ?? forecast.blocks).map((block) => ({ days: dayOf(block.date), vdot: block.vdot })).filter((p) => p.days != null && p.days <= 84);
  const efforts = forecast.efforts.map((effort) => ({ days: dayOf(effort.date), vdot: effort.vdot })).filter((p) => p.days != null && p.days <= 84);
  const olderEfforts = forecast.efforts.length - efforts.length;
  const all = [...blocks, ...efforts].map((p) => p.vdot).concat(forecast.vdot);
  if (blocks.length + efforts.length === 0) return <p className="g-small g-muted m-0">{t('No key sessions or races in the last 12 weeks.')}</p>;
  const min = Math.floor(Math.min(...all) - 1);
  const max = Math.ceil(Math.max(...all) + 1);
  const W = 320;
  const H = 120;
  const pad = 8;
  // RTL: the oldest week on the right, today on the left.
  const x = (days: number) => pad + (days / 84) * (W - 2 * pad);
  const y = (vdot: number) => H - pad - ((vdot - min) / (max - min)) * (H - 2 * pad);
  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="g-rf-chart" role="img"
        aria-label={t('VDOT over 12 weeks: {count} key sessions, blend {vdot}', { count: String(blocks.length), vdot: String(forecast.vdot) })}>
        <line x1={pad} x2={W - pad} y1={y(forecast.vdot)} y2={y(forecast.vdot)} className="g-rf-chart-blend" />
        {blocks.map((p, i) => <circle key={`b${i}`} cx={x(p.days!)} cy={y(p.vdot)} r={3.5} className="g-rf-chart-block" />)}
        {efforts.map((p, i) => <circle key={`e${i}`} cx={x(p.days!)} cy={y(p.vdot)} r={4.5} className="g-rf-chart-effort" />)}
        {/* LTR so the number grows into the chart instead of out of its left edge in the RTL page. */}
        <text x={pad} y={Math.max(10, y(forecast.vdot) - 4)} direction="ltr" textAnchor="start" className="g-rf-chart-label">VDOT {forecast.vdot}</text>
      </svg>
      <div className="g-rf-chart-axis g-small g-muted" aria-hidden="true">
        <span>{t('vdot axis 12 weeks')}</span>
        <span>{t('vdot axis 6 weeks')}</span>
        <span>{t('vdot axis today')}</span>
      </div>
      <figcaption className="g-small g-muted">
        {[
          blocks.length > 0 ? t(forecast.mainParts ? 'Dots: main parts of key sessions' : 'Dots: key sessions') : null,
          efforts.length > 0 ? t('rings: records and race efforts') : null,
          t('dashed line: the blended VDOT'),
        ].filter(Boolean).join(' · ')}
        {olderEfforts > 0 ? <span className="block">{t('Records older than 12 weeks count in the forecast but are not in the chart.')}</span> : null}
      </figcaption>
    </figure>
  );
}

/** The forecast the day before each earlier race of the athlete, against the result. */
export function PastRacesTable({ races, onAll }: { races: RaceForecastItem[]; onAll?: () => void }) {
  const checked = races.filter((race) => race.actualSeconds && race.forecast);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <h3 className="g-label m-0">{t('The forecast in earlier races')}</h3>
        {onAll ? <button type="button" className="g-link g-small" onClick={onAll}>{t('For the whole club ›')}</button> : null}
      </div>
      {checked.length === 0 ? (
        <p className="g-small g-muted m-0">{t('No earlier races to check. The confidence is lower.')}</p>
      ) : (
        <div className="g-table-scroll">
          <table className="g-table g-rf-table">
            <thead>
              <tr>
                <th scope="col">{t('Race')}</th>
                <th scope="col">{t('Forecast')}</th>
                <th scope="col">{t('Actual')}</th>
                <th scope="col">{t('Gap')}</th>
              </tr>
            </thead>
            <tbody>
              {checked.map((race) => (
                <tr key={race.eventId}>
                  <td>{raceDistanceLabel(race.distanceKm)} · <span dir="ltr">{race.date.slice(0, 10).split('-').reverse().slice(0, 2).join('.')}</span></td>
                  <td className="g-num" dir="ltr">{formatDuration(race.forecast!.forecastSeconds)}</td>
                  <td className="g-num">
                    <span dir="ltr">{formatDuration(comparableResultSeconds(race)!)}</span>
                    {shortCourseNote(race) ? <span className="g-small g-muted block">{shortCourseNote(race)}</span> : null}
                  </td>
                  <td>{resultGapWords(race.forecast!.forecastSeconds, comparableResultSeconds(race)!)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Splits only from the coach-approved goal. */
export function ApprovedSplits({ distanceKm, approvedSeconds }: { distanceKm: number; approvedSeconds: number | null | undefined }) {
  const rows = approvedSplits(distanceKm, approvedSeconds);
  if (!approvedSeconds || rows.length === 0) {
    return <p className="g-small g-muted m-0">{t('The pace table appears only after the coach approves a goal.')}</p>;
  }
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className="g-label m-0">{t('Pace for {time}', { time: formatDuration(approvedSeconds) })}</h3>
      <div className="g-table-scroll">
        <table className="g-table g-rf-table">
          <thead>
            <tr>
              <th scope="col">{t('Segment')}</th>
              <th scope="col">{t('Pace')}</th>
              <th scope="col">{t('Cumulative time')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.range}>
                <td><span dir="ltr">{row.range}</span> {t('km')}</td>
                <td className="g-num" dir="ltr">{row.pace}</td>
                <td className="g-num" dir="ltr">{row.cumulative}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The time wheel with the pace per km of the chosen time, ±15s nudges and one "approve as goal" button. */
export function GoalAdjuster({ initialSeconds, distanceKm, busy, onApprove, onCancel }: {
  initialSeconds: number;
  distanceKm: number;
  busy: boolean;
  onApprove: (seconds: number) => void;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState(formatDuration(initialSeconds));
  useEffect(() => setValue(formatDuration(initialSeconds)), [initialSeconds]);
  const seconds = parseGoalTime(value);
  const nudge = (delta: number) => setValue(formatDuration(nudgeGoal(seconds ?? initialSeconds, delta)));
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <DurationField label={t('Goal time')} value={value} onChange={setValue} invalid={seconds == null} />
      {seconds != null && distanceKm > 0 ? (
        <span className="g-small g-muted g-num" data-testid="goal-adjuster-pace">{t('Pace {pace} per km', { pace: racePace(seconds, distanceKm) })}</span>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button type="button" className="g-btn g-btn-sm" onClick={() => nudge(-GOAL_STEP_SECONDS)} disabled={busy}>
          <span dir="ltr">−15s</span>
        </button>
        <button type="button" className="g-btn g-btn-sm g-btn-accent" disabled={busy || seconds == null}
          onClick={() => seconds != null && onApprove(nudgeGoal(seconds, 0))}>
          {t('Approve as goal')}
        </button>
        <button type="button" className="g-btn g-btn-sm" onClick={() => nudge(GOAL_STEP_SECONDS)} disabled={busy}>
          <span dir="ltr">+15s</span>
        </button>
        {onCancel ? <button type="button" className="g-btn g-btn-sm" onClick={onCancel} disabled={busy}>{t('Cancel')}</button> : null}
      </div>
    </div>
  );
}

/** One line under the confidence badge: how the forecast did in the athlete's earlier races. */
export function confidenceReason(confidence: RaceForecast['confidence'], firstName: string, past: { count: number; meanGap: number | null; meanSeconds: number | null }) {
  const level = confidenceLevel(confidence);
  if (past.count === 0) return t('Confidence {level}: no earlier races of {name} to check yet.', { level, name: firstName });
  return t('Confidence {level}: in the {count} earlier races of {name} the forecast was off by {amount} on average ({percent}).', {
    level,
    name: firstName,
    count: String(past.count),
    amount: formatDurationUnits(past.meanSeconds ?? 0),
    percent: formatPercent(past.meanGap),
  });
}

/** "איך מחושב החיזוי" + "איך נמדד הדיוק": the copy of the i button. */
export function RaceForecastExplainer() {
  const how = [
    [t('The data.'), t('Runs of the last 12 weeks from Garmin, with laps and heart rate, the max heart rate from the profile and the personal records.')],
    [t('One fitness measure (VDOT).'), t("Jack Daniels' measure. A VDOT is computed from each run, and the race time comes from the blended VDOT.")],
    [t('Three sources.'), t('Records and efforts at race intensity (30%), key sessions: fast blocks of 8m and more, by pace and heart rate (50%), and all steady runs at moderate heart rate (20%). A source with little data gets less weight. When the sources disagree, the forecast leans to the careful side.')],
    [t('Readiness for the distance.'), t('The average km of 8 weeks and the longest run of 10 weeks, against what the distance needs. Partial readiness adds up to 8% to the time, and each missed week adds 0.5%.')],
    [t('Range and confidence.'), t('The range follows the gap between the sources and the amount of data. Confidence grows as races where the forecast hit add up.')],
  ];
  const accuracy = [
    t('The forecast is locked the day before the race and does not change after it.'),
    t('Gap is the difference between the forecast and the result, in percent of the result.'),
    t('Within the range: the result landed between the conservative and the ambitious time.'),
    t("Each race result of the last 12 months calibrates the athlete's next forecasts: the gap counts up to 4%, a newer race weighs more, and the share grows from half (one race) to three quarters (three races and more)."),
    t('Not taken into account: weather, course and tapering before the race.'),
  ];
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <section className="flex min-w-0 flex-col gap-2">
        <h3 className="g-label m-0">{t('How the forecast is computed')}</h3>
        {how.map(([lead, text]) => (
          <p key={lead} className="t-small m-0"><strong>{lead}</strong> {text}</p>
        ))}
      </section>
      <section className="flex min-w-0 flex-col gap-2">
        <h3 className="g-label m-0">{t('How the accuracy is measured')}</h3>
        <ul className="m-0 flex list-disc flex-col gap-1 ps-5 t-small">
          {accuracy.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </section>
    </div>
  );
}
