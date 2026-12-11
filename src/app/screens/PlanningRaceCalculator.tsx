import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { t, tk } from '../i18n/i18n.ts';
import { toApiError } from '../api/client';
import { getPlanningAthletes, getPlanningGroups } from '../api/coach';
import { calculateRace } from '../api/race-calculator';
import type { Athlete, AthleteGroup } from '../api/planning-contracts';
import { PageHeader } from '../components/glass';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { getPlanningSession } from '../planning-session';
import { getRovingIndex } from '../components/glass/glass-utils.ts';
import { RACE_DISTANCES, parseClock, parseDistanceKm, type RaceDistanceKey } from '../utils/raceCalculator.ts';
import { useRunnerPredictions, type RunnerState } from '../components/coach/race-calc/useRunnerPredictions';
import { athleteName } from '../components/coach/race-calc/RunnerPicker';
import { WhoCard, type Source } from '../components/coach/race-calc/WhoCard';
import { RacePlanFree } from '../components/coach/race-calc/RacePlanFree';
import { PredictResults } from '../components/coach/race-calc/PredictTab';
import { ConvertTab } from '../components/coach/race-calc/ConvertTab';
import type { Runner, TargetKey } from '../components/coach/race-calc/shared';

type Tab = 'predict' | 'plan' | 'convert';
const TABS: readonly Tab[] = ['predict', 'plan', 'convert'];
const TAB_LABEL: Record<Tab, string> = {
  predict: tk('Prediction'),
  plan: tk('Race plan'),
  convert: tk('Conversion'),
};

const RESULT_ID = '__result__';

export function PlanningRaceCalculator() {
  const [searchParams] = useSearchParams();
  const { clubId } = getPlanningSession();
  const presetAthlete = searchParams.get('athleteId') ?? '';

  const [tab, setTab] = useState<Tab>(() => {
    const requested = searchParams.get('tab');
    return TABS.includes(requested as Tab) ? (requested as Tab) : 'predict';
  });
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  // Free calculator (2026-11-03): anyone, also a friend outside the app; athletes get the forecast instead.
  const [source, setSource] = useState<Source>('result');
  const [target, setTarget] = useState<TargetKey>('half');

  // ---- Athletes and groups ----------------------------------------------------------------
  const [athletes, setAthletes] = useState<Athlete[] | null>(null);
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState<string[]>(presetAthlete ? presetAthlete.split(',').filter(Boolean) : []);

  useEffect(() => {
    if (!clubId) { setAthletes([]); return undefined; }
    let active = true;
    getPlanningAthletes(clubId)
      .then((response) => { if (active) setAthletes((response.items ?? []).filter((athlete) => athlete.status !== 'archived')); })
      .catch((error) => { if (active) { setAthletes([]); setLoadError(toApiError(error).message); } });
    getPlanningGroups(clubId)
      .then((response) => { if (active) setGroups((response.items ?? []).filter((group) => group.status !== 'archived')); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [clubId]);

  const athleteStates = useRunnerPredictions(source === 'athletes' ? selected : []);

  // ---- Reference result (manual source) ---------------------------------------------------
  const [refDistance, setRefDistance] = useState<RaceDistanceKey | 'custom'>('5k');
  const [refCustomKm, setRefCustomKm] = useState('');
  const [refTime, setRefTime] = useState('');
  const [refState, setRefState] = useState<RunnerState>({ status: 'novdot' });
  const [refError, setRefError] = useState('');

  const refRequest = useMemo(() => {
    const seconds = parseClock(refTime);
    const km = refDistance === 'custom' ? parseDistanceKm(refCustomKm) : (RACE_DISTANCES.find((item) => item.key === refDistance)?.meters ?? 0) / 1000;
    if (!seconds || !km) return null;
    // The time field fills from the right, so 4 4 0 0 passes through 0:00:44: no request until the pace is humanly possible.
    if (seconds / km < 100) return null;
    return { distanceMeters: Math.round(km * 1000), timeSeconds: seconds };
  }, [refTime, refDistance, refCustomKm]);
  const refInvalid = source === 'result' && refTime.trim() !== '' && !parseClock(refTime);

  useEffect(() => {
    setRefError('');
    if (source !== 'result' || !refRequest) { setRefState({ status: 'novdot' }); return undefined; }
    let active = true;
    setRefState({ status: 'loading' });
    const timer = window.setTimeout(() => {
      calculateRace(refRequest)
        .then((response) => { if (active) setRefState({ status: 'ready', vdot: response.vdot, vdotSource: '', response }); })
        .catch((error) => { if (active) { setRefState({ status: 'novdot' }); setRefError(toApiError(error).message); } });
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [source, refRequest]);

  // ---- Runners fed to the tabs ------------------------------------------------------------
  const runners: Runner[] = useMemo(() => {
    if (source === 'result') {
      return refRequest ? [{ id: RESULT_ID, name: t('Recent result'), state: refState }] : [];
    }
    return selected.map((id) => {
      const athlete = athletes?.find((item) => item.athleteId === id);
      return { id, name: athlete ? athleteName(athlete) : id, state: athleteStates[id] ?? ({ status: 'loading' } as RunnerState) };
    });
  }, [source, refRequest, refState, selected, athletes, athleteStates]);

  const singleAthlete = source === 'athletes' && selected.length === 1 ? athletes?.find((item) => item.athleteId === selected[0]) : undefined;

  const who = (
    <WhoCard
      source={source}
      resultOnly
      onSourceChange={setSource}
      athletes={athletes}
      groups={groups}
      loadError={loadError}
      selected={selected}
      onSelectedChange={setSelected}
      refDistance={refDistance}
      onRefDistanceChange={setRefDistance}
      refCustomKm={refCustomKm}
      onRefCustomKmChange={setRefCustomKm}
      refTime={refTime}
      onRefTimeChange={setRefTime}
      refInvalid={refInvalid}
      refError={refError}
    />
  );

  const onTabKey = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = getRovingIndex(index, event.key, TABS.length, () => false);
    if (next === null) return;
    event.preventDefault();
    tabRefs.current[next]?.focus();
    setTab(TABS[next]);
  };

  return (
    <div className="g-page-stack flex min-w-0 flex-col px-4 pb-24 pt-safe lg:px-0 lg:pb-0 lg:pt-0">
      <PageHeader
        leading={<PageBackNavigation fallback={{ to: '/planning', label: t('Today') }} allowedOrigins={[{ to: '/planning/athlete-view', label: t('Athlete') }, { to: '/me', label: t('You') }]} />}
        title={t('Race calculator')}
        subtitle={t('Free race calculator: a goal time and a split plan in blocks of 5 km, for anyone.')}
      />

      <div role="tablist" aria-label={t('Race calculator sections')} className="g-seg g-seg-fill g-seg-touch g-seg-tabs">
        {TABS.map((id, index) => (
          <button
            key={id}
            ref={(element) => { tabRefs.current[index] = element; }}
            type="button"
            role="tab"
            id={`rc-tab-${id}`}
            aria-selected={tab === id}
            aria-controls="rc-panel"
            tabIndex={tab === id ? 0 : -1}
            className={`g-seg-option${tab === id ? ' is-on' : ''}`}
            onClick={() => setTab(id)}
            onKeyDown={(event) => onTabKey(event, index)}
          >
            {t(TAB_LABEL[id])}
          </button>
        ))}
      </div>

      <div id="rc-panel" role="tabpanel" aria-labelledby={`rc-tab-${tab}`} className="min-w-0">
        {tab === 'predict' ? (
          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
            {who}
            <PredictResults runners={runners} target={target} onTargetChange={setTarget} />
          </div>
        ) : null}
        {tab === 'plan' ? (
          <RacePlanFree />
        ) : null}
        {tab === 'convert' ? <ConvertTab /> : null}
      </div>
    </div>
  );
}
