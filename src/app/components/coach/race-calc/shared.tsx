import { type ReactNode } from 'react';
import { t } from '../../../i18n/i18n.ts';
import type { RaceCalculatorResponseDto } from '../../../api/race-calculator';
import { HALF_MARATHON_KM, MARATHON_KM, RACE_DISTANCES, formatClock, formatPaceClock } from '../../../utils/raceCalculator.ts';
import type { RunnerState } from './useRunnerPredictions';

export type TargetKey = '5k' | '10k' | '15k' | 'half' | 'marathon';
export type DistanceChoice = TargetKey | 'custom';

export const TARGETS: ReadonlyArray<{ key: TargetKey; km: number }> = [
  { key: '5k', km: 5 },
  { key: '10k', km: 10 },
  { key: '15k', km: 15 },
  { key: 'half', km: HALF_MARATHON_KM },
  { key: 'marathon', km: MARATHON_KM },
];

export type Runner = { id: string; name: string; state: RunnerState };

export function distanceLabel(key: string) {
  const match = RACE_DISTANCES.find((item) => item.key === key);
  return match ? t(match.label) : key;
}

export function targetKm(key: TargetKey) {
  return TARGETS.find((item) => item.key === key)?.km ?? 0;
}

/** Predicted time and pace of one runner at the target distance, from the backend equivalents. */
export function predictionAt(state: RunnerState, key: TargetKey) {
  if (state.status !== 'ready') return null;
  const hit = state.response.equivalents.find((item) => item.key === key);
  return hit ? { seconds: hit.timeSeconds, pace: hit.paceSecondsPerKm } : null;
}

export function Num({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span dir="ltr" className={`g-num inline-block ${className}`}>{children}</span>;
}

export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="g-field min-w-0">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint ? <span className="g-small g-muted">{hint}</span> : null}
    </div>
  );
}

export function RunnerStatusCell({ state }: { state: RunnerState }) {
  if (state.status === 'loading') return <span className="g-small g-muted">{t('Calculating...')}</span>;
  if (state.status === 'novdot') return <span className="g-small g-muted">{t('No VDOT yet')}</span>;
  if (state.status === 'error') return <span className="g-small text-missed" role="alert">{state.message}</span>;
  return null;
}

export function EquivalentTimes({ response }: { response: RaceCalculatorResponseDto }) {
  return (
    <ul className="m-0 grid min-w-0 list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4" aria-label={t('Equivalent race times')}>
      {response.equivalents.map((item) => (
        <li key={item.key} className="g-tile flex min-w-0 flex-col items-start gap-0.5 p-3">
          <span className="g-small g-muted">{distanceLabel(item.key)}</span>
          <Num className="g-mid">{formatClock(item.timeSeconds)}</Num>
          <span className="g-small g-sub"><Num>{formatPaceClock(item.paceSecondsPerKm)}</Num> {t('/km')}</span>
        </li>
      ))}
    </ul>
  );
}
