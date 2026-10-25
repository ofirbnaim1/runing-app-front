import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
import { ChipRow } from './BlockBuilder';
import {
  SHAPE_MAX_PART,
  SHAPE_MIN_FAST,
  SHAPE_NAME_LIMIT,
  SHAPE_PART_SECONDS,
  SHAPE_SEGMENT_LIMIT,
  nextSegment,
  parsePattern,
  partText,
  patternText,
  roundSummary,
  shapeScale,
  type ShapeSegment,
} from './fartlek-shapes';
import { axis, s, tokenSeconds, type ParamToken } from './workout-catalog.ts';

// "+ צורה חדשה" / "✎ עריכה" / "שכפול ושינוי" / "שמירה כצורה": a club fartlek shape. The coach types the pattern
// ("3′/1′ · 2′/1′ · 30″/1′") or builds it with the pills; both stay in sync. A shape is only the pattern: the duration
// (whole rounds) and the pace are picked in the matrix when it is scheduled. On a phone it is a bottom sheet.

type Props = {
  title: string;
  initialName: string;
  initial: ReadonlyArray<ShapeSegment>;
  onSave: (name: string, segments: ShapeSegment[]) => Promise<void>;
  onClose: () => void;
};

const fastAxis = axis('fast', 'Fast part', 'time', SHAPE_PART_SECONDS.map(s), { min: SHAPE_MIN_FAST, max: SHAPE_MAX_PART });
const floatAxis = axis('float', 'Float part', 'time', ['x0', ...SHAPE_PART_SECONDS.map(s)], { min: 5, max: SHAPE_MAX_PART });
const partSeconds = (token: ParamToken) => (token === 'x0' ? 0 : tokenSeconds(token));
const partToken = (seconds: number): ParamToken => (seconds > 0 ? s(seconds) : 'x0');

export function FartlekShapeEditor({ title, initialName, initial, onSave, onClose }: Props) {
  const [name, setName] = useState(initialName);
  const [segments, setSegments] = useState<ShapeSegment[]>(() => (initial.length ? initial.map((one) => ({ ...one })) : [nextSegment([])]));
  const [text, setText] = useState(() => patternText(initial.length ? initial : [nextSegment([])]));
  const [textOk, setTextOk] = useState(true);
  const [open, setOpen] = useState<{ index: number; part: 'fast' | 'float' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const summary = roundSummary(segments);
  const scale = shapeScale(segments);
  const tallest = Math.max(...segments.map((one) => one.fastSeconds), 1);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const replace = (next: ShapeSegment[]) => {
    setSegments(next);
    setText(patternText(next));
    setTextOk(true);
  };
  const type = (value: string) => {
    setText(value);
    const parsed = parsePattern(value);
    setTextOk(Boolean(parsed));
    if (parsed) setSegments(parsed);
  };
  const setPart = (index: number, part: 'fast' | 'float', seconds: number) =>
    replace(segments.map((one, at) => (at === index ? { ...one, [part === 'fast' ? 'fastSeconds' : 'floatSeconds']: seconds } : one)));
  const remove = (index: number) => {
    replace(segments.filter((_, at) => at !== index));
    setOpen(null);
  };
  const addFast = () => {
    replace([...segments, nextSegment(segments)]);
    setOpen({ index: segments.length, part: 'fast' });
  };
  const last = segments.at(-1);
  const addFloat = () => {
    if (!last || last.floatSeconds > 0) return;
    setPart(segments.length - 1, 'float', 60);
    setOpen({ index: segments.length - 1, part: 'float' });
  };

  const trimmed = name.replace(/\s+/g, ' ').trim();
  const canSave = !busy && trimmed.length > 0 && segments.length > 0 && textOk;
  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(trimmed, segments);
    } catch {
      setError(t('The shape was not saved. Try again.'));
      setBusy(false);
    }
  };

  return (
    <div className="g-ps-layer" data-testid="shape-editor">
      <button type="button" className="g-ps-backdrop" aria-label={t('Close')} onClick={onClose} />
      <section className="g-lf g-ps g-fs" role="dialog" aria-modal="true" aria-labelledby="g-fs-title">
        <div className="g-lf-sheet-grab" aria-hidden />
        <header className="g-ps-head">
          <div className="min-w-0">
            <h2 id="g-fs-title" className="g-lf-pane-title">{title} <span className="g-ps-type" dir="ltr">FRT</span></h2>
            <p className="g-lf-pane-sub">{t('Only the pattern: the duration and the pace are picked when it is scheduled')}</p>
          </div>
          <button type="button" className="g-lf-icon-btn" aria-label={t('Close')} onClick={onClose}><X size={16} /></button>
        </header>

        <label className="g-fs-field">
          <span className="g-lf-chip-label">{t('Shape name')}</span>
          <input
            className="g-fs-input"
            value={name}
            maxLength={SHAPE_NAME_LIMIT}
            placeholder={t('For example: descending ladder')}
            onChange={(event) => setName(event.target.value)}
            data-testid="shape-name"
          />
        </label>

        <label className="g-fs-field">
          <span className="g-lf-chip-label">{t('Pattern')}</span>
          <input
            className={cn('g-fs-input g-fs-pattern', !textOk && 'is-bad')}
            dir="ltr"
            value={text}
            spellCheck={false}
            aria-invalid={!textOk}
            onChange={(event) => type(event.target.value)}
            data-testid="shape-pattern"
          />
          <span className={cn('g-fs-hint', !textOk && 'is-bad')}>
            {textOk ? t('fast/float, parts separated by ·  e.g. 3′/1′ · 2′/1′ · 30″') : t('The pattern does not read yet: fast/float, parts separated by ·')}
          </span>
        </label>

        <div className="g-fs-preview" aria-hidden data-testid="shape-preview">
          {segments.map((one, index) => (
            <span key={index} className="g-fs-pair">
              <b className="g-fs-bar is-fast" style={{ flexGrow: one.fastSeconds, height: `${Math.round(40 + (60 * one.fastSeconds) / tallest)}%` }} />
              {one.floatSeconds > 0 ? <b className="g-fs-bar is-float" style={{ flexGrow: one.floatSeconds }} /> : null}
            </span>
          ))}
        </div>

        <ol className="g-fs-pills" data-testid="shape-pills">
          {segments.map((one, index) => (
            <li key={index} className="g-fs-seg">
              <button
                type="button"
                className={cn('g-fs-pill is-fast g-num', open?.index === index && open.part === 'fast' && 'is-on')}
                onClick={() => setOpen(open?.index === index && open.part === 'fast' ? null : { index, part: 'fast' })}
              >
                {partText(one.fastSeconds)} {t('Fast pill')}
              </button>
              {one.floatSeconds > 0 ? (
                <button
                  type="button"
                  className={cn('g-fs-pill is-float g-num', open?.index === index && open.part === 'float' && 'is-on')}
                  onClick={() => setOpen(open?.index === index && open.part === 'float' ? null : { index, part: 'float' })}
                >
                  {partText(one.floatSeconds)} {t('Easy pill')}
                </button>
              ) : null}
              {segments.length > 1 ? (
                <button type="button" className="g-lf-icon-btn g-fs-remove" aria-label={t('Remove part')} onClick={() => remove(index)}><X size={12} /></button>
              ) : null}
            </li>
          ))}
        </ol>
        {open && segments[open.index] ? (
          <div className="g-fs-picker">
            <ChipRow
              axis={open.part === 'fast' ? fastAxis : floatAxis}
              value={partToken(open.part === 'fast' ? segments[open.index].fastSeconds : segments[open.index].floatSeconds)}
              label={open.part === 'fast' ? t('Fast part') : t('Float part')}
              onPick={(token) => setPart(open.index, open.part, partSeconds(token))}
            />
          </div>
        ) : null}
        <div className="g-fs-adds">
          <button type="button" className="g-ps-add" disabled={segments.length >= SHAPE_SEGMENT_LIMIT} onClick={addFast} data-testid="shape-add-fast"><Plus size={15} /> {t('Fast pill')}</button>
          <button type="button" className="g-ps-add" disabled={!last || last.floatSeconds > 0} onClick={addFloat} data-testid="shape-add-float"><Plus size={15} /> {t('Easy pill')}</button>
        </div>

        <p className="g-ps-sum g-num" data-testid="shape-summary">
          <span>{t('One round')}: <b>{partText(summary.round)}</b></span>
          <span>{t('Fast pill')}: <b>{partText(summary.fast)}</b></span>
          <span>{t('Easy pill')}: <b>{partText(summary.float)}</b></span>
        </p>
        <p className="g-fs-scale" data-testid="shape-scale">
          {t('The duration repeats the pattern in whole rounds')}: <span className="g-num" dir="ltr">{scale.map((one) => partText(one.seconds)).join(' · ')}</span>
        </p>
        {error ? <p className="g-fs-error" role="alert">{error}</p> : null}

        <div className="g-lf-actions g-ps-actions">
          <button type="button" className="g-btn" disabled={busy} onClick={onClose}>{t('Cancel')}</button>
          <button type="button" className="g-btn g-btn-accent" disabled={!canSave} onClick={() => void save()} data-testid="shape-save">{t('Save the shape for the club')}</button>
        </div>
      </section>
    </div>
  );
}
