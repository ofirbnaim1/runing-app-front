import { Activity, Gauge, HeartPulse } from 'lucide-react';
import type { AthleteTrainingProfileDto } from '../../api/contracts';
import { GlassEmptyState, GlassLoadingState } from '../glass';
import {
  describeVdotSource,
  describeZoneMethod,
  formatVdotValue,
  mapPaceTableForDisplay,
  mapZonesForDisplay,
} from '../../utils/trainingProfile';

export type TrainingProfileState =
  | { status: 'loading' }
  | { status: 'ready'; data: AthleteTrainingProfileDto }
  | { status: 'error'; message: string };

type TrainingProfileSectionProps = {
  state: TrainingProfileState;
  /** Anchor of the heart-rate inputs, used by the empty-state link. */
  inputsHref?: string;
};

/** D5 training section of the athlete Profile: HR zones card and the VDOT pace table. */
export function TrainingProfileSection({ state, inputsHref = '#running-details' }: TrainingProfileSectionProps) {
  return (
    <section id="training" aria-labelledby="training-title" className="flex min-w-0 flex-col gap-3 scroll-mt-24" tabIndex={-1}>
      <h2 id="training-title" className="g-label m-0">Training zones &amp; paces</h2>
      {state.status === 'loading' ? (
        <GlassLoadingState label="Loading training zones..." variant="inline" />
      ) : state.status === 'error' ? (
        <p className="g-hint m-0" role="status">{state.message}</p>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
          <HrZonesCard data={state.data} inputsHref={inputsHref} />
          <PaceTableCard data={state.data} inputsHref={inputsHref} />
        </div>
      )}
    </section>
  );
}

function HrZonesCard({ data, inputsHref }: { data: AthleteTrainingProfileDto; inputsHref: string }) {
  const rows = mapZonesForDisplay(data);
  const method = data.zones?.method;
  const maxHrUsed = data.zones?.maxHrUsed;

  if (rows.length === 0) {
    return (
      <GlassEmptyState
        icon={<HeartPulse />}
        title="No heart-rate zones yet"
        description="Add your max HR, resting HR or LTHR to see your five training zones."
        action={<a className="g-btn g-btn-sm" href={inputsHref}>Add heart-rate details</a>}
      />
    );
  }

  return (
    <article className="g-glass g-card g-pad-md flex min-w-0 flex-col gap-4" aria-labelledby="hr-zones-title">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id="hr-zones-title" className="g-h3 m-0 flex items-center gap-2">
            <HeartPulse className="h-4 w-4 text-g-accent" aria-hidden="true" />
            Heart-rate zones
          </h3>
          {typeof maxHrUsed === 'number' ? (
            <span className="g-small g-muted">Based on max HR <span className="g-num">{maxHrUsed}</span> bpm</span>
          ) : null}
        </div>
        <span className="g-badge g-badge-neutral g-badge-plain">{describeZoneMethod(method)}</span>
      </div>

      <div className="g-zones h-2.5" aria-hidden="true">
        {rows.map((row) => <span key={row.zone} className={row.colorClass} style={{ flex: '1 1 0' }} />)}
      </div>

      <ul className="m-0 flex list-none flex-col p-0 g-list" aria-label="Heart-rate zones">
        {rows.map((row) => (
          <li key={row.zone} className="flex min-w-0 items-center justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2.5">
              <span className={`g-dot ${row.colorClass}`} aria-hidden="true" />
              <span className="truncate text-g-text">
                <span className="g-num text-g-muted">Z{row.zone}</span> {row.name}
              </span>
            </span>
            <span className="g-num shrink-0 text-g-text-2">{row.range}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

function PaceTableCard({ data, inputsHref }: { data: AthleteTrainingProfileDto; inputsHref: string }) {
  const vdot = formatVdotValue(data.vdot);
  const rows = mapPaceTableForDisplay(data);
  const source = describeVdotSource(data.vdot);

  if (!vdot) {
    return (
      <GlassEmptyState
        icon={<Gauge />}
        title="No VDOT yet"
        description="Add a recent race result or your comfortable pace to get your training paces."
        action={<a className="g-btn g-btn-sm" href={inputsHref}>Add running details</a>}
      />
    );
  }

  return (
    <article className="g-glass g-card g-pad-md flex min-w-0 flex-col gap-4" aria-labelledby="vdot-title">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id="vdot-title" className="g-h3 m-0 flex items-center gap-2">
            <Activity className="h-4 w-4 text-g-accent" aria-hidden="true" />
            VDOT training paces
          </h3>
          {source ? <span className="g-small g-muted">{source}</span> : null}
        </div>
        <span className="flex items-baseline gap-1.5">
          <span className="g-num g-mid text-g-text">{vdot}</span>
          <span className="g-unit">VDOT{data.vdot?.isProvisional ? ' · estimate' : ''}</span>
        </span>
      </div>

      {rows.length > 0 ? (
        <div className="g-table-scroll">
          <table className="g-table w-full">
            <caption className="sr-only">Training paces from VDOT {vdot}</caption>
            <thead>
              <tr>
                <th scope="col">Pace</th>
                <th scope="col">Target</th>
                <th scope="col">Zone</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.code}-${row.name}`}>
                  <th scope="row" className="whitespace-nowrap border-g-hair-soft py-[13px] text-start text-[13.5px] font-medium normal-case tracking-normal text-g-text">
                    <span className="g-num text-g-muted">{row.code}</span> {row.name}
                  </th>
                  <td className="g-num whitespace-nowrap">{row.pace}</td>
                  <td>
                    {row.zoneLabel ? (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-g-text-2">
                        <span className={`g-dot ${row.zoneColorClass ?? ''}`} aria-hidden="true" />
                        {row.zoneLabel}
                      </span>
                    ) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="g-small g-muted m-0">No pace table for this VDOT.</p>
      )}
    </article>
  );
}
