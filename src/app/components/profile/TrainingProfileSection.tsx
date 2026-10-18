import { useId, useState } from 'react';
import { Activity, ChevronDown, Gauge, HeartPulse } from 'lucide-react';
import type { AthleteTrainingProfileDto } from '../../api/contracts';
import { GlassEmptyState, GlassLoadingState } from '../glass';
import {
  describePaceSource,
  describeZoneMethod,
  mapPaceTableForDisplay,
  mapZonesForDisplay,
} from '../../utils/trainingProfile';
import { readCardOpen, writeCardOpen } from '../../utils/collapsibleState';
import { t } from '../../i18n/i18n.ts';

export type TrainingProfileState =
  | { status: 'loading' }
  | { status: 'ready'; data: AthleteTrainingProfileDto }
  | { status: 'error'; message: string };

type TrainingProfileSectionProps = {
  state: TrainingProfileState;
  /** Anchor of the heart-rate inputs, used by the empty-state link. */
  inputsHref?: string;
  /** Profile screen: the section folds away (closed by default, remembered). Default off. */
  collapsible?: boolean;
};

/** D5 training section of the athlete Profile: HR zones card and the training pace table. */
export function TrainingProfileSection({ state, inputsHref = '#running-details', collapsible = false }: TrainingProfileSectionProps) {
  const uid = useId();
  const bodyId = `${uid}-body`;
  const [open, setOpen] = useState(() => !collapsible || readCardOpen('profile.training', false));
  const expanded = !collapsible || open;
  const toggle = () => { const next = !expanded; setOpen(next); writeCardOpen('profile.training', next); };
  return (
    <section id="training" aria-labelledby="training-title" className="flex min-w-0 flex-col gap-3 scroll-mt-24" tabIndex={-1}>
      <h2 id="training-title" className="g-label m-0">
        {collapsible ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={bodyId}
            onClick={toggle}
            className="g-label flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-between gap-3 border-0 bg-transparent p-0 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--g-accent)]"
          >
            <span>{t('Training zones & paces')}</span>
            <ChevronDown aria-hidden="true" className={`h-5 w-5 shrink-0 text-g-muted transition-transform ${expanded ? 'rotate-180' : ''}`} />
          </button>
        ) : t('Training zones & paces')}
      </h2>
      <div id={bodyId} hidden={!expanded} className="flex min-w-0 flex-col gap-3">
      {state.status === 'loading' ? (
        <GlassLoadingState label={t('Loading training zones...')} variant="inline" />
      ) : state.status === 'error' ? (
        <p className="g-hint m-0" role="status">{state.message}</p>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
          <HrZonesCard data={state.data} inputsHref={inputsHref} />
          <PaceTableCard data={state.data} inputsHref={inputsHref} />
        </div>
      )}
      </div>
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
        title={t('No heart-rate zones yet')}
        description={t('Add your max HR, resting HR or LTHR to see your five training zones.')}
        action={<a className="g-btn g-btn-sm" href={inputsHref}>{t('Add heart-rate details')}</a>}
      />
    );
  }

  return (
    <article className="g-glass g-card g-pad-md flex min-w-0 flex-col gap-4" aria-labelledby="hr-zones-title">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id="hr-zones-title" className="g-h3 m-0 flex items-center gap-2">
            <HeartPulse className="h-4 w-4 text-g-accent" aria-hidden="true" />
            {t('Heart-rate zones')}
          </h3>
          {typeof maxHrUsed === 'number' ? (
            <span className="g-small g-muted">{t('Based on max HR {value} bpm', { value: maxHrUsed })}</span>
          ) : null}
        </div>
        <span className="g-badge g-badge-neutral g-badge-plain">{describeZoneMethod(method)}</span>
      </div>

      <div className="g-zones h-2.5" aria-hidden="true">
        {rows.map((row) => <span key={row.zone} className={row.colorClass} style={{ flex: '1 1 0' }} />)}
      </div>

      <ul className="m-0 flex list-none flex-col p-0 g-list" aria-label={t('Heart-rate zones')}>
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
  // Athletes see their training paces only; the underlying fitness number is coach-only.
  const rows = mapPaceTableForDisplay(data);
  const paceSource = describePaceSource(data);

  if (rows.length === 0) {
    return (
      <GlassEmptyState
        icon={<Gauge />}
        title={t('No training paces yet')}
        description={t('Add a recent race result or your threshold pace to get your training paces.')}
        action={<a className="g-btn g-btn-sm" href={inputsHref}>{t('Add running details')}</a>}
      />
    );
  }

  return (
    <article className="g-glass g-card g-pad-md flex min-w-0 flex-col gap-4" aria-labelledby="paces-title">
      <div className="flex min-w-0 flex-col gap-1">
        <h3 id="paces-title" className="g-h3 m-0 flex items-center gap-2">
          <Activity className="h-4 w-4 text-g-accent" aria-hidden="true" />
          {t('Training paces')}
        </h3>
        <span className="g-small g-muted">{t('Your paces for easy runs, tempo and intervals.')}</span>
        {paceSource ? <span className="g-small g-muted" data-testid="pace-source">{paceSource}</span> : null}
      </div>

      <div className="g-table-scroll">
        <table className="g-table w-full">
          <caption className="sr-only">{t('Training paces')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('Pace')}</th>
              <th scope="col">{t('Target')}</th>
              <th scope="col">{t('Zone')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.code}-${row.name}`}>
                <th scope="row" className="whitespace-nowrap border-g-hair-soft py-[13px] text-start text-[13.5px] font-medium normal-case tracking-normal text-g-text">
                  <span className="g-num text-g-muted">{row.code}</span> {row.name}
                </th>
                <td dir="ltr" className="g-num whitespace-nowrap text-end">{row.pace}</td>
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
    </article>
  );
}
