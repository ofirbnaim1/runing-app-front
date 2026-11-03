import { t } from '../../../i18n/i18n.ts';
import type { Athlete, AthleteGroup } from '../../../api/planning-contracts';
import { AppSelect, GlassCard, GlassLoadingState, SegmentedControl } from '../../glass';
import { RACE_DISTANCES, type RaceDistanceKey } from '../../../utils/raceCalculator.ts';
import { RunnerPicker } from './RunnerPicker';
import { Field } from './shared';

export type Source = 'athletes' | 'result';

type Props = {
  source: Source;
  /** Free calculator: a typed result only, no athletes picker. */
  resultOnly?: boolean;
  onSourceChange: (source: Source) => void;
  athletes: Athlete[] | null;
  groups: AthleteGroup[];
  loadError: string;
  selected: readonly string[];
  onSelectedChange: (ids: string[]) => void;
  refDistance: RaceDistanceKey | 'custom';
  onRefDistanceChange: (value: RaceDistanceKey | 'custom') => void;
  refCustomKm: string;
  onRefCustomKmChange: (value: string) => void;
  refTime: string;
  onRefTimeChange: (value: string) => void;
  refInvalid: boolean;
  refError: string;
};

/** Who runs: athletes (one, several or a group) or a single reference result typed in by hand. */
export function WhoCard(props: Props) {
  const { source } = props;
  return (
    <GlassCard as="section" aria-labelledby="rc-who" className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <h2 className="g-h3 m-0" id="rc-who">{props.resultOnly ? t('Reference result') : t('Who runs')}</h2>
        {props.resultOnly ? null : <SegmentedControl
          ariaLabel={t('Prediction source')}
          value={source}
          onChange={props.onSourceChange}
          options={[
            { value: 'athletes', label: t('Athletes') },
            { value: 'result', label: t('Recent result') },
          ]}
        />}
      </div>
      {source === 'athletes' ? (
        props.athletes ? (
          <>
            <RunnerPicker athletes={props.athletes} groups={props.groups} selected={props.selected} onChange={props.onSelectedChange} />
            <p className="g-small g-muted m-0">{t("Each runner is predicted from their own VDOT in the training profile.")}</p>
          </>
        ) : props.loadError ? null : <GlassLoadingState variant="inline" label={t('Loading...')} />
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <Field id="rc-distance" label={t('Reference race')}>
            <AppSelect
              id="rc-distance"
              value={props.refDistance}
              onChange={(value) => props.onRefDistanceChange(value as RaceDistanceKey | 'custom')}
              options={[
                ...RACE_DISTANCES.map((item) => ({ value: item.key, label: t(item.label) })),
                { value: 'custom', label: t('Custom distance') },
              ]}
            />
          </Field>
          {props.refDistance === 'custom' ? (
            <Field id="rc-custom-km" label={t('Distance (km)')}>
              <input id="rc-custom-km" dir="ltr" inputMode="decimal" placeholder="8" value={props.refCustomKm} onChange={(event) => props.onRefCustomKmChange(event.target.value)} />
            </Field>
          ) : null}
          <Field id="rc-time" label={t('Time')} hint={t('mm:ss or h:mm:ss')}>
            <input
              id="rc-time"
              dir="ltr"
              inputMode="numeric"
              autoComplete="off"
              placeholder="19:57"
              value={props.refTime}
              aria-invalid={props.refInvalid}
              onChange={(event) => props.onRefTimeChange(event.target.value)}
            />
          </Field>
        </div>
      )}
      {props.loadError ? <p className="g-small text-missed m-0" role="alert">{props.loadError}</p> : null}
      {props.refInvalid ? <p className="g-small text-missed m-0" role="alert">{t('Enter the time as mm:ss or h:mm:ss.')}</p> : null}
      {props.refError ? <p className="g-small text-missed m-0" role="alert">{props.refError}</p> : null}
    </GlassCard>
  );
}
