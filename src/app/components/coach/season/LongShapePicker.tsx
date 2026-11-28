import type { KeyboardEvent } from 'react';
import type { SeasonLongSegment } from '../../../api/planning-contracts.ts';
import { t } from '../../../i18n/i18n.ts';
import {
  LONG_PACES_BY_SHAPE,
  LONG_SHAPES,
  defaultLongPace,
  hasFastPart,
  longPaceHeading,
  longPaceLabel,
  longPreviewText,
  longShapeLabel,
  shapeStrip,
  stripHeight,
  type LongPaces,
  type LongShape,
  type StripPart,
} from '../../../utils/longRunShapes.ts';
import { defaultSegments, segmentsPreviewText, segmentsStrip, sizeSegments } from '../../../utils/longSegments.ts';
import { longSegmentsCode, longShapeLibraryName } from '../../coach-board/season-long-shapes.ts';
import { ChoiceChips } from '../../glass';
import { getRovingIndex } from '../../glass/glass-utils';
import { LongSegmentsCard } from './LongSegmentsCard';

// The long run by its shape (2026-11-21): tiles with a pace strip (width = km, height = speed), then the pace of a
// shape with a fast part, then its segments (2026-11-28: km and pace of each one), then the long as the athlete runs it.

export type LongShapeValue = {
  shape: string | null;
  pace: string | null;
  paceOther?: string | null;
  other?: string | null;
  strides?: boolean;
  fastKm?: number | null;
  fastKmTo?: number | null;
  /** The coach's own segments; none = the shape's default (or, in a week, the block's). */
  segments?: SeasonLongSegment[] | null;
};

export type LongShapeWeekLine = { key: string; label: string; text: string; light: boolean };

type Mode = 'block' | 'week' | 'light';

const INHERIT = 'inherit';
const TILE_KM = 18;

function Strip({ shape, pace, km, fastKm, strides, className, parts: given }: { shape: string; pace: string | null; km: number; fastKm?: number | null; strides?: boolean; className?: string; parts?: StripPart[] }) {
  const parts = (given ?? shapeStrip(shape, pace, km, fastKm, strides)).filter((part) => part.km > 0);
  return (
    <span className={className ?? 'g-lshape-strip'} aria-hidden="true">
      {parts.map((part, index) => (
        <span key={index} className="g-lshape-bar" data-level={part.level} style={{ flexGrow: part.km, height: `${Math.round(stripHeight(part.level) * 100)}%` }} />
      ))}
    </span>
  );
}

function ShapeTiles({ value, options, onPick, raceKm, label }: { value: string; options: string[]; onPick: (shape: string) => void; raceKm?: number | null; label: string }) {
  const index = Math.max(0, options.indexOf(value));
  const keyDown = (event: KeyboardEvent<HTMLButtonElement>, at: number) => {
    const next = getRovingIndex(at, event.key, options.length, () => false);
    if (next === null) return;
    event.preventDefault();
    onPick(options[next]);
    (event.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className="g-lshape-tiles" data-testid="long-shape-tiles">
      {options.map((shape, at) => {
        const drawn = shape !== INHERIT && shape !== 'other';
        return (
          <button
            key={shape}
            type="button"
            role="radio"
            aria-checked={shape === value}
            tabIndex={at === index ? 0 : -1}
            className="g-lshape-tile"
            data-shape={shape}
            onClick={() => onPick(shape)}
            onKeyDown={(event) => keyDown(event, at)}
          >
            {drawn
              ? <Strip shape={shape} pace={defaultLongPace(shape, raceKm)} km={TILE_KM} strides={shape === 'easy'} />
              : <span className="g-lshape-strip g-lshape-strip-empty" aria-hidden="true">{shape === 'other' ? '+' : '↺'}</span>}
            <span className="g-lshape-name">{shape === INHERIT ? t('From the block') : shape === 'other' ? `+ ${t('Other')}` : longShapeLabel(shape)}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The shape, the pace and the segments of a long run. "block" sets them once for the block, with its weeks beside
 * (desktop) or folded under (phone); "week" can leave each on the block's; "light" picks the shape only.
 */
export function LongShapePicker({
  mode,
  value,
  onChange,
  raceKm,
  sampleKm,
  paces,
  weeks,
  isDesktop,
  inheritedPace,
  inheritedSegments,
  sampleStep,
}: {
  mode: Mode;
  value: LongShapeValue;
  onChange: (patch: Partial<LongShapeValue>) => void;
  raceKm?: number | null;
  /** The long's km the preview is drawn for: the block's longest week, or this week's. */
  sampleKm?: number | null;
  paces?: LongPaces | null;
  weeks?: LongShapeWeekLine[];
  isDesktop?: boolean;
  /** The week's shape and pace when they follow the block: for the preview. */
  inheritedPace?: { shape: string | null; pace: string | null };
  /** The block's segments sized for this week, when the week runs the block's shape. */
  inheritedSegments?: SeasonLongSegment[] | null;
  /** Where the sample week stands in the block's normal weeks (1 = the last), for a segment that grows. */
  sampleStep?: number | null;
}) {
  const shapes: string[] = mode === 'block' ? [...LONG_SHAPES] : mode === 'week' ? [INHERIT, ...LONG_SHAPES.filter((shape) => shape !== 'other')] : LONG_SHAPES.filter((shape) => shape !== 'other');
  const tile = value.shape ?? (mode === 'week' ? INHERIT : '');
  const shape = value.shape ?? inheritedPace?.shape ?? null;
  const pacesOf = (LONG_PACES_BY_SHAPE[shape as LongShape] ?? []).filter((pace) => mode === 'block' || pace !== 'other');
  const fits = (item: string | null | undefined) => (item && pacesOf.includes(item) ? item : null);
  const pace = fits(value.pace) ?? (mode === 'week' ? fits(inheritedPace?.pace) : null) ?? defaultLongPace(shape, raceKm);
  const withPace = mode !== 'light' && hasFastPart(shape);
  const km = sampleKm && sampleKm > 0 ? sampleKm : TILE_KM;
  // The segments: the coach's own, else the block's for a week on the block's shape and pace, else the shape's.
  const own = value.segments?.length ? value.segments : null;
  const fromBlock = mode === 'week' && !value.pace && (value.shape == null || value.shape === inheritedPace?.shape) && inheritedSegments?.length ? inheritedSegments : null;
  const strides = shape === 'easy' && Boolean(value.strides);
  const base = mode === 'light' || !shape || shape === 'other' ? null : own ?? fromBlock ?? defaultSegments(shape, pace, km, value.fastKm);
  const custom = own ?? fromBlock;
  const step = mode === 'block' ? sampleStep ?? 1 : null;
  const sized = custom ? sizeSegments(custom, km, step) : null;
  const code = sized ? longSegmentsCode(sized, strides) : '';
  const library = !sized && shape && shape !== 'other' ? longShapeLibraryName({ shape, pace, km, fastKm: value.fastKm, strides: value.strides }) : '';

  const pick = (next: string) => {
    if (next === INHERIT) onChange({ shape: null, pace: null, segments: null });
    else onChange({ shape: next, pace: next === value.shape ? value.pace : null, ...(next === value.shape ? {} : { segments: null }) });
  };

  const picker = (
    <div className="flex min-w-0 flex-col gap-3">
      <ShapeTiles value={tile} options={shapes} onPick={pick} raceKm={raceKm} label={t('Long run')} />
      {shape === 'other' && mode === 'block' ? (
        <input className="g-glist-input g-season-other" aria-label={t('Long run')} placeholder={t('Your words')} maxLength={80} value={value.other ?? ''} onChange={(event) => onChange({ other: event.target.value })} />
      ) : null}
      {shape === 'easy' && mode === 'block' ? (
        <ChoiceChips
          ariaLabel={t('Strides')}
          options={[{ value: 'no', label: t('No Strides') }, { value: 'yes', label: t('+ Strides') }]}
          value={value.strides ? 'yes' : 'no'}
          onChange={(next) => onChange({ strides: next === 'yes' })}
        />
      ) : null}
      {withPace ? (
        <div className="g-season-alternates" data-testid="long-pace">
          <span className="g-small g-muted">{longPaceHeading(shape)}</span>
          <ChoiceChips
            ariaLabel={longPaceHeading(shape)}
            options={[
              ...(mode === 'week' ? [{ value: INHERIT, label: t('From the block') }] : []),
              ...pacesOf.map((item) => ({ value: item, label: longPaceLabel(item) })),
            ]}
            value={mode === 'week' && !value.pace ? INHERIT : pace ?? ''}
            onChange={(next) => onChange({ pace: next === INHERIT ? null : next, segments: null })}
          />
          {pace === 'other' ? (
            <input className="g-glist-input g-season-other" aria-label={longPaceHeading(shape)} placeholder={t('Your words')} maxLength={80} value={value.paceOther ?? ''} onChange={(event) => onChange({ paceOther: event.target.value })} />
          ) : null}
        </div>
      ) : null}
      {base ? (
        <LongSegmentsCard
          segments={base}
          origin={own ? 'own' : fromBlock ? 'block' : 'default'}
          sampleKm={km}
          step={step}
          paces={paces ?? null}
          grows={mode === 'block'}
          isDesktop={Boolean(isDesktop)}
          onChange={(segments) => onChange({ segments })}
        />
      ) : null}
      {shape && shape !== 'other' && mode !== 'light' ? (
        <div className="g-lshape-preview" data-testid="long-preview">
          <Strip shape={shape} pace={pace} km={km} fastKm={value.fastKm} strides={value.strides} parts={sized ? segmentsStrip(sized) : undefined} className="g-lshape-strip g-lshape-strip-wide" />
          <bdi className="g-lshape-preview-text">{(sized ? segmentsPreviewText(sized, paces ?? null, strides) : longPreviewText(shape, pace, km, value.fastKm, paces ?? null, Boolean(value.strides))).replace(/ \(/g, '‏ (')}</bdi>
          {library ? <span className="g-small g-muted">{t('From the Library: {name}', { name: library.replace(/@\S+/g, (part) => `⁦${part}⁩`) })}</span> : null}
          {code ? <span className="g-small g-muted">{t('Workout code: {code}', { code: `⁦${code}⁩` })}</span> : null}
        </div>
      ) : null}
    </div>
  );

  if (!weeks?.length) return picker;
  const list = (
    <ol className="g-lshape-weeks" data-testid="long-weeks">
      {weeks.map((week) => (
        <li key={week.key} data-light={week.light || undefined}>
          <span className="g-lshape-week-label">{week.label}</span>
          <bdi className="g-lshape-week-text">{week.text}</bdi>
        </li>
      ))}
    </ol>
  );
  return isDesktop ? (
    <div className="g-lshape-split">
      {picker}
      <aside className="g-lshape-side" aria-label={t('The long run in every week of the block')}>
        <span className="g-small g-muted">{t('The long run in every week of the block')}</span>
        {list}
      </aside>
    </div>
  ) : (
    <div className="flex min-w-0 flex-col gap-3">
      {picker}
      <details className="g-lshape-fold">
        <summary>{t('The long run in every week of the block')}</summary>
        {list}
      </details>
    </div>
  );
}
