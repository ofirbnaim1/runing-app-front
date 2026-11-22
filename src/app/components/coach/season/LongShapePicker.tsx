import { useState, type KeyboardEvent } from 'react';
import { t } from '../../../i18n/i18n.ts';
import {
  FAST_KM_OPTIONS,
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
} from '../../../utils/longRunShapes.ts';
import { parseKm } from '../../../utils/seasonPlan.ts';
import { longShapeLibraryName } from '../../coach-board/season-long-shapes.ts';
import { ChoiceChips } from '../../glass';
import { getRovingIndex } from '../../glass/glass-utils';

// The long run by its shape (2026-11-21): tiles with a pace strip (width = km, height = speed), then the pace and the
// fast km for a shape with a fast part, then the long as the athlete will run it.

export type LongShapeValue = {
  shape: string | null;
  pace: string | null;
  paceOther?: string | null;
  other?: string | null;
  strides?: boolean;
  fastKm?: number | null;
  fastKmTo?: number | null;
};

export type LongShapeWeekLine = { key: string; label: string; text: string; light: boolean };

type Mode = 'block' | 'week' | 'light';

const INHERIT = 'inherit';
const TILE_KM = 18;

function Strip({ shape, pace, km, fastKm, strides, className }: { shape: string; pace: string | null; km: number; fastKm?: number | null; strides?: boolean; className?: string }) {
  const parts = shapeStrip(shape, pace, km, fastKm, strides).filter((part) => part.km > 0);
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

function FastKmChips({ value, onChange, grows }: { value: LongShapeValue; onChange: (patch: Partial<LongShapeValue>) => void; grows: boolean }) {
  const from = value.fastKm ?? null;
  const to = value.fastKmTo ?? null;
  const growing = grows && from != null && to != null && to !== from;
  const fixed = from != null && !growing && (FAST_KM_OPTIONS as readonly number[]).includes(from);
  const [typing, setTyping] = useState(from != null && !growing && !fixed);
  const [fromText, setFromText] = useState(from != null ? String(from) : '');
  const [toText, setToText] = useState(to != null ? String(to) : '');
  const chosen = growing ? 'grow' : typing ? 'other' : fixed ? String(from) : '';
  const options = [
    ...FAST_KM_OPTIONS.map((km) => ({ value: String(km), label: t('{km} km', { km }) })),
    ...(grows ? [{ value: 'grow', label: growing ? t('Grows: {from} to {to}', { from: from!, to: to! }) : t('Grows') }] : []),
    { value: 'other', label: t('Other') },
  ];
  const pick = (next: string) => {
    if (next === 'grow') {
      const start = from ?? FAST_KM_OPTIONS[0];
      const end = to && to !== start ? to : start + 2;
      setTyping(false);
      setFromText(String(start));
      setToText(String(end));
      onChange({ fastKm: start, fastKmTo: end });
    } else if (next === 'other') {
      setTyping(true);
    } else {
      setTyping(false);
      onChange({ fastKm: Number(next), fastKmTo: null });
    }
  };
  return (
    <div className="g-season-alternates" data-testid="long-fast-km">
      <span className="g-small g-muted">{t('Fast km each week')}</span>
      <ChoiceChips ariaLabel={t('Fast km each week')} options={options} value={chosen} onChange={pick} />
      {growing ? (
        <div className="g-lshape-range">
          <label className="g-small g-muted">{t('Fast km from')}
            <input className="g-glist-input g-lshape-km" inputMode="decimal" aria-label={t('Fast km from')} value={fromText} onChange={(event) => { setFromText(event.target.value); const km = parseKm(event.target.value); if (km) onChange({ fastKm: km, fastKmTo: to }); }} />
          </label>
          <label className="g-small g-muted">{t('Fast km to')}
            <input className="g-glist-input g-lshape-km" inputMode="decimal" aria-label={t('Fast km to')} value={toText} onChange={(event) => { setToText(event.target.value); const km = parseKm(event.target.value); if (km) onChange({ fastKm: from, fastKmTo: km }); }} />
          </label>
          <span className="g-small g-muted">{t('km')}</span>
        </div>
      ) : null}
      {typing ? (
        <div className="g-lshape-range">
          <input className="g-glist-input g-lshape-km" inputMode="decimal" aria-label={t('Fast km each week')} placeholder={t('km')} value={fromText} onChange={(event) => { setFromText(event.target.value); onChange({ fastKm: parseKm(event.target.value), fastKmTo: null }); }} />
          <span className="g-small g-muted">{t('km')}</span>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The shape, the pace and the fast km of a long run. "block" sets them once for the block, with its weeks beside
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
}) {
  const shapes: string[] = mode === 'block' ? [...LONG_SHAPES] : mode === 'week' ? [INHERIT, ...LONG_SHAPES.filter((shape) => shape !== 'other')] : LONG_SHAPES.filter((shape) => shape !== 'other');
  const tile = value.shape ?? (mode === 'week' ? INHERIT : '');
  const shape = value.shape ?? inheritedPace?.shape ?? null;
  const pacesOf = (LONG_PACES_BY_SHAPE[shape as LongShape] ?? []).filter((pace) => mode === 'block' || pace !== 'other');
  const fits = (item: string | null | undefined) => (item && pacesOf.includes(item) ? item : null);
  const pace = fits(value.pace) ?? (mode === 'week' ? fits(inheritedPace?.pace) : null) ?? defaultLongPace(shape, raceKm);
  const withPace = mode !== 'light' && hasFastPart(shape);
  const withKm = withPace && pace !== 'hills' && pace !== 'other';
  const km = sampleKm && sampleKm > 0 ? sampleKm : TILE_KM;
  const library = shape && shape !== 'other' ? longShapeLibraryName({ shape, pace, km, fastKm: value.fastKm, strides: value.strides }) : '';

  const pick = (next: string) => {
    if (next === INHERIT) onChange({ shape: null, pace: null });
    else onChange({ shape: next, pace: next === value.shape ? value.pace : null });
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
            onChange={(next) => onChange({ pace: next === INHERIT ? null : next })}
          />
          {pace === 'other' ? (
            <input className="g-glist-input g-season-other" aria-label={longPaceHeading(shape)} placeholder={t('Your words')} maxLength={80} value={value.paceOther ?? ''} onChange={(event) => onChange({ paceOther: event.target.value })} />
          ) : null}
        </div>
      ) : null}
      {withKm ? <FastKmChips key={mode} value={value} onChange={onChange} grows={mode === 'block'} /> : null}
      {shape && shape !== 'other' && mode !== 'light' ? (
        <div className="g-lshape-preview" data-testid="long-preview">
          <Strip shape={shape} pace={pace} km={km} fastKm={value.fastKm} strides={value.strides} className="g-lshape-strip g-lshape-strip-wide" />
          <bdi className="g-lshape-preview-text">{longPreviewText(shape, pace, km, value.fastKm, paces ?? null, Boolean(value.strides)).replace(/ \(/g, '‏ (')}</bdi>
          {library ? <span className="g-small g-muted">{t('From the Library: {name}', { name: library.replace(/@\S+/g, (part) => `⁦${part}⁩`) })}</span> : null}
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
