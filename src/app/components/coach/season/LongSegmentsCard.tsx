import { useState } from 'react';
import type { SeasonLongSegment } from '../../../api/planning-contracts.ts';
import { t } from '../../../i18n/i18n.ts';
import { clock, type LongPaces } from '../../../utils/longRunShapes.ts';
import {
  MAX_PACE_SEC,
  MIN_PACE_SEC,
  SEGMENT_PACES,
  SURGE_SECONDS,
  averagePace,
  durationText,
  overKm,
  paceSeconds,
  parseClock,
  segmentKind,
  segmentKm,
  segmentLevel,
  segmentName,
  segmentPaceLabel,
  segmentSeconds,
  segmentsSeconds,
  sizeSegments,
} from '../../../utils/longSegments.ts';
import { ChoiceChips } from '../../glass';

// The long run segment by segment (2026-11-28): each segment with its km and pace (an anchor at the athlete's clock,
// or the coach's own), the filler that takes the rest of the week's long, repeats and surges, add and remove, and in
// the block a segment that grows across its weeks. Phone: a segment's pace opens on tap. Computer: always open.

const MAX_SEGMENTS = 12;
const OWN = 'own';
const PACE_STEP = 5;

export type SegmentsOrigin = 'default' | 'block' | 'own';

const tenth = (value: number) => Math.round(value * 10) / 10;

function Stepper({ value, step, min, max, label, unit, onChange }: { value: number; step: number; min: number; max: number; label: string; unit?: string; onChange: (value: number) => void }) {
  const set = (next: number) => onChange(Math.max(min, Math.min(max, tenth(next))));
  return (
    <span className="g-lseg-stepper" role="group" aria-label={label}>
      <span className="g-lseg-label" aria-hidden="true">{label}</span>
      <button type="button" aria-label={`${label}: ${t('Less')}`} disabled={value <= min} onClick={() => set(value - step)}>−</button>
      <output dir="ltr">{tenth(value)}{unit ? <small>{unit}</small> : null}</output>
      <button type="button" aria-label={`${label}: ${t('More')}`} disabled={value >= max} onClick={() => set(value + step)}>+</button>
    </span>
  );
}

function PaceField({ pace, paceSec, paces, label, onChange }: { pace: string; paceSec?: number | null; paces: LongPaces | null; label: string; onChange: (pace: string, paceSec: number | null) => void }) {
  const own = paceSec != null;
  const [text, setText] = useState(own ? clock(paceSec) : '');
  const options = [
    ...SEGMENT_PACES.map((item) => {
      const sec = paceSeconds(item, null, paces);
      return { value: item, label: sec ? `${segmentPaceLabel(item)} ${clock(sec)}` : segmentPaceLabel(item) };
    }),
    { value: OWN, label: t('My pace') },
  ];
  const setOwn = (sec: number) => {
    const next = Math.max(MIN_PACE_SEC, Math.min(MAX_PACE_SEC, sec));
    setText(clock(next));
    onChange(pace, next);
  };
  return (
    <div className="g-lseg-pace">
      <ChoiceChips
        ariaLabel={label}
        options={options}
        value={own ? OWN : pace}
        onChange={(next) => (next === OWN ? setOwn(paceSeconds(pace, null, paces) ?? 360) : onChange(next, null))}
      />
      {own ? (
        <span className="g-lseg-own">
          <span className="g-lseg-stepper" role="group" aria-label={t('My pace')}>
            <button type="button" aria-label={t('{sec} seconds slower', { sec: PACE_STEP })} onClick={() => setOwn(paceSec + PACE_STEP)}>−</button>
            <input
              className="g-glist-input g-lseg-clock"
              dir="ltr"
              inputMode="numeric"
              aria-label={t('My pace, minutes and seconds per km')}
              value={text}
              onChange={(event) => { setText(event.target.value); const sec = parseClock(event.target.value); if (sec) onChange(pace, sec); }}
            />
            <button type="button" aria-label={t('{sec} seconds faster', { sec: PACE_STEP })} onClick={() => setOwn(paceSec - PACE_STEP)}>+</button>
          </span>
          <span className="g-small g-muted">{t('per km')}</span>
        </span>
      ) : null}
    </div>
  );
}

function SegmentRow({ segment, shown, paces, grows, isDesktop, removable, onChange, onRemove }: {
  segment: SeasonLongSegment;
  shown: SeasonLongSegment;
  paces: LongPaces | null;
  grows: boolean;
  isDesktop: boolean;
  removable: boolean;
  onChange: (segment: SeasonLongSegment) => void;
  onRemove: () => void;
}) {
  const kind = segmentKind(segment);
  const [paceOpen, setPaceOpen] = useState(false);
  const patch = (next: Partial<SeasonLongSegment>) => onChange({ ...segment, ...next });
  const name = segmentName(segment);
  const sec = paceSeconds(segment.pace, segment.paceSec, paces);
  const paceSummary = `${segmentPaceLabel(segment.pace)}${sec ? ` · ${clock(sec)}` : ''}`;
  const setKind = (next: string) => {
    if (next === kind) return;
    if (next === 'repeats') patch({ kind: 'repeats', reps: 3, km: 1, restKm: 0.5, restPace: 'E', surgeSec: null, kmTo: null, pace: segment.pace === 'E' ? 'HM' : segment.pace });
    else if (next === 'surges') patch({ kind: 'surges', reps: 6, km: 0, restKm: 1, surgeSec: 30, restPace: null, kmTo: null, pace: 'T', paceSec: null });
    else patch({ kind: 'run', reps: null, restKm: null, restPace: null, restPaceSec: null, surgeSec: null, km: Math.max(1, tenth(segmentKm(segment))) });
  };
  const growing = segment.kmTo != null && segment.kmTo > 0;
  const pace = (
    <PaceField
      key={segment.paceSec != null ? 'own' : 'anchor'}
      pace={segment.pace}
      paceSec={segment.paceSec}
      paces={paces}
      label={t('Pace of {name}', { name })}
      onChange={(next, paceSec) => patch({ pace: next, paceSec })}
    />
  );
  return (
    <li className="g-lseg-row" data-level={kind === 'surges' ? 'surge' : segmentLevel(segment.pace)} data-testid="long-segment">
      <div className="g-lseg-head">
        <span className="g-lseg-dot" aria-hidden="true" />
        <span className="g-lseg-name">{name}</span>
        {segment.fill ? <span className="g-lseg-tag">{t('The rest')}</span> : null}
        {segment.paceSec != null ? <span className="g-lseg-tag g-lseg-tag-own">{t('My own')}</span> : null}
        <span className="g-lseg-km" dir="ltr">{t('{km} km', { km: tenth(segmentKm(shown)) })}</span>
        {removable ? <button type="button" className="g-lseg-remove" aria-label={t('Remove {name}', { name })} onClick={onRemove}>✕</button> : null}
      </div>
      {segment.fill ? (
        <p className="g-small g-muted g-lseg-note">{t("What the other segments leave of the week's long run, at least 2 km")}</p>
      ) : (
        <ChoiceChips
          ariaLabel={t('Kind of {name}', { name })}
          options={[{ value: 'run', label: t('Steady segment') }, { value: 'repeats', label: t('Repeats') }, { value: 'surges', label: t('Surges') }]}
          value={kind}
          onChange={setKind}
        />
      )}
      {!segment.fill ? (
        <div className="g-lseg-fields">
          {kind === 'run' ? <Stepper label={t('Distance')} value={segment.km} step={0.5} min={0.5} max={40} unit={t('km')} onChange={(km) => patch({ km })} /> : null}
          {kind === 'repeats' ? (
            <>
              <Stepper label={t('Repeats')} value={segment.reps ?? 1} step={1} min={1} max={40} unit="×" onChange={(reps) => patch({ reps })} />
              <Stepper label={t('Each')} value={segment.km} step={0.5} min={0.5} max={10} unit={t('km')} onChange={(km) => patch({ km })} />
              <Stepper label={t('Rest')} value={segment.restKm ?? 0.5} step={0.5} min={0.5} max={5} unit={t('km')} onChange={(restKm) => patch({ restKm })} />
            </>
          ) : null}
          {kind === 'surges' ? (
            <>
              <Stepper label={t('Surges')} value={segment.reps ?? 1} step={1} min={1} max={40} unit="×" onChange={(reps) => patch({ reps })} />
              <Stepper label={t('One every')} value={segment.restKm ?? 1} step={0.5} min={0.5} max={5} unit={t('km')} onChange={(restKm) => patch({ restKm })} />
            </>
          ) : null}
          {grows && kind !== 'surges' ? (
            <span className="g-lseg-grow">
              <button type="button" className="g-choice g-lseg-grow-toggle" aria-pressed={growing} onClick={() => patch({ kmTo: growing ? null : segment.km + 2 })}>{t('Grows')}</button>
              {growing ? <Stepper label={t('Up to')} value={segment.kmTo!} step={0.5} min={0.5} max={40} unit={t('km')} onChange={(kmTo) => patch({ kmTo })} /> : null}
            </span>
          ) : null}
        </div>
      ) : null}
      {kind === 'surges' ? (
        <ChoiceChips
          ariaLabel={t('Seconds of each surge')}
          options={SURGE_SECONDS.map((item) => ({ value: String(item), label: t('{sec}s', { sec: item }) }))}
          value={String(segment.surgeSec ?? 30)}
          onChange={(next) => patch({ surgeSec: Number(next) })}
        />
      ) : null}
      {isDesktop || paceOpen ? pace : (
        <button type="button" className="g-lseg-pace-open" aria-expanded={false} onClick={() => setPaceOpen(true)}>
          <span className="g-small g-muted">{t('Pace')}</span>
          <bdi>{paceSummary}</bdi>
        </button>
      )}
      {kind === 'repeats' ? (
        <div className="g-lseg-rest">
          <span className="g-small g-muted">{t('Rest pace')}</span>
          <PaceField
            key={segment.restPaceSec != null ? 'own' : 'anchor'}
            pace={segment.restPace ?? 'E'}
            paceSec={segment.restPaceSec}
            paces={paces}
            label={t('Rest pace')}
            onChange={(next, restPaceSec) => patch({ restPace: next, restPaceSec })}
          />
        </div>
      ) : null}
    </li>
  );
}

/** 2026-11-29: under the segments, each one's km and average pace per km, then the whole run's km, pace and time. */
function LongRunSummary({ shown, paces, total, seconds }: { shown: SeasonLongSegment[]; paces: LongPaces | null; total: number; seconds: number | null }) {
  const paceCell = (sec: number | null) => (sec ? <bdi dir="ltr">{clock(sec)}</bdi> : '—');
  return (
    <table className="g-lseg-sum" data-testid="long-segments-summary">
      <caption>{t('Long run summary')}</caption>
      <thead>
        <tr>
          <th scope="col">{t('Segment')}</th>
          <th scope="col">{t('Distance')}</th>
          <th scope="col">{t('Average pace per km')}</th>
        </tr>
      </thead>
      <tbody>
        {shown.map((segment, at) => {
          const km = tenth(segmentKm(segment));
          return (
            <tr key={at} data-level={segmentKind(segment) === 'surges' ? 'surge' : segmentLevel(segment.pace)} data-testid="long-segments-summary-row">
              <th scope="row"><span className="g-lseg-dot" aria-hidden="true" />{segmentName(segment)}</th>
              <td>{t('{km} km', { km })}</td>
              <td>{paceCell(averagePace(segmentSeconds(segment, paces), km))}</td>
            </tr>
          );
        })}
      </tbody>
      <tfoot>
        <tr data-testid="long-segments-summary-total">
          <th scope="row">{t('Whole run')}</th>
          <td>{t('{km} km', { km: total })}</td>
          <td>{paceCell(averagePace(seconds, total))}{seconds ? <span className="g-lseg-sum-time">{durationText(seconds)}</span> : null}</td>
        </tr>
      </tfoot>
    </table>
  );
}

/**
 * The segments of a long run. `segments` is the list as saved (a grown segment with its "up to"); the rows show it
 * sized for `sampleKm`. Any change hands the whole list back; `onChange(null)` returns to the default or the block.
 */
export function LongSegmentsCard({ segments, origin, sampleKm, step, paces, grows, isDesktop, onChange }: {
  segments: SeasonLongSegment[];
  origin: SegmentsOrigin;
  sampleKm: number;
  /** The sample week's step in the block (1 = its last normal week); null = no growth. */
  step: number | null;
  paces: LongPaces | null;
  grows: boolean;
  isDesktop: boolean;
  onChange: (segments: SeasonLongSegment[] | null) => void;
}) {
  const shown = sizeSegments(segments, sampleKm, step);
  const over = overKm(shown, sampleKm);
  const seconds = segmentsSeconds(shown, paces);
  const total = tenth(shown.reduce((sum, segment) => sum + segmentKm(segment), 0));
  const set = (at: number, segment: SeasonLongSegment) => onChange(segments.map((item, index) => (index === at ? segment : item)));
  return (
    <div className="g-lseg" data-testid="long-segments">
      <div className="g-lseg-top">
        <span className="g-lseg-title">{t('Segments')}</span>
        {origin === 'block' ? <span className="g-lseg-tag">{t('From the block')}</span> : null}
        {origin === 'own' && !grows ? <span className="g-lseg-tag g-lseg-tag-own">{t('Changed this week')}</span> : null}
        {origin === 'own' ? <button type="button" className="g-lseg-link" onClick={() => onChange(null)}>{grows ? t('Reset') : t('Back to the block')}</button> : null}
      </div>
      <ol className="g-lseg-list">
        {segments.map((segment, at) => (
          <SegmentRow
            key={at}
            segment={segment}
            shown={shown[at]}
            paces={paces}
            grows={grows}
            isDesktop={isDesktop}
            removable={!segment.fill && segments.length > 1}
            onChange={(next) => set(at, next)}
            onRemove={() => onChange(segments.filter((_, index) => index !== at))}
          />
        ))}
      </ol>
      {segments.length < MAX_SEGMENTS ? (
        <button type="button" className="g-lseg-add" onClick={() => onChange([...segments, { kind: 'run', km: 2, pace: 'E' }])}>{t('+ Add a segment')}</button>
      ) : null}
      <LongRunSummary shown={shown} paces={paces} total={total} seconds={seconds} />
      {over > 0 ? <p className="g-lseg-over" role="status">{t('Short by {km} km', { km: over })}</p> : null}
    </div>
  );
}
