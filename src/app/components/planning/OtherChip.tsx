import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import { t, tk } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
import { MAX_VDOT_PERCENT, MIN_VDOT_PERCENT } from './vdot-targets.ts';
import { otherToken, tokenNumber, type CatalogAxis, type ParamToken } from './workout-catalog.ts';

// The "אחר" chip at the end of every axis: a typed value (80′ of fartlek, 9 reps, a 4:05 pace) that becomes one more
// row, column or chip value. Out-of-range values are refused with the axis bounds.

type Unit = 'm' | 'km' | 's' | 'min' | 'count' | 'walk' | 'stand' | 'pace' | 'percent';

function unitsOf(axis: CatalogAxis): Unit[] {
  const values = axis.values.map(tokenNumber);
  switch (axis.kind) {
    case 'distance':
      return values.some((value) => value >= 1000) ? ['km', 'm'] : ['m', 'km'];
    case 'time':
      return values.some((value) => value >= 300) ? ['min', 's'] : ['s', 'min'];
    case 'rest':
      // A measured recovery (200 m jog) is typed in meters or km; a timed one in seconds or minutes.
      return axis.values.some((token) => token.startsWith('d')) ? ['m', 'km'] : ['s', 'min', 'walk', 'stand'];
    case 'anchor':
      return ['pace'];
    case 'offset':
      return ['s', 'percent'];
    default:
      return ['count'];
  }
}

const UNIT_LABELS: Record<Unit, string> = {
  m: tk('m'),
  km: tk('km'),
  s: 's',
  min: 'm',
  count: '×',
  walk: tk('Walk'),
  stand: tk('Stand'),
  pace: tk('/km'),
  percent: '%',
};
/** Seconds and minutes read "s" / "m" in English, like the watch; only the word units are translated (minutes never turn into "מ'", the meters sign). */
const LITERAL_UNITS: ReadonlySet<Unit> = new Set(['s', 'min', 'count', 'percent']);
const unitLabel = (unit: Unit) => (LITERAL_UNITS.has(unit) ? UNIT_LABELS[unit] : t(UNIT_LABELS[unit]));

/** "4:05" or "245" seconds per km. */
function paceSeconds(text: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : Number(text);
}

function boundsText(axis: CatalogAxis): string {
  if (!axis.other) return '';
  const { min, max } = axis.other;
  const clock = (value: number) => `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
  switch (axis.kind) {
    case 'distance':
      return t('{min}–{max} m', { min, max });
    case 'rest':
      if (axis.values.some((token) => token.startsWith('d'))) return t('{min}–{max} m', { min, max });
      return t('{min}–{max} seconds', { min, max });
    case 'time':
      return t('{min}–{max} seconds', { min, max });
    case 'anchor':
      return `${clock(min)}–${clock(max)}`;
    case 'offset':
      return `${min}s–+${max}s · ${MIN_VDOT_PERCENT}%–${MAX_VDOT_PERCENT}%`;
    default:
      return `${min}–${max}`;
  }
}

export function OtherChip({ axis, onAdd, className }: { axis: CatalogAxis; onAdd: (token: ParamToken) => void; className?: string }) {
  const units = unitsOf(axis);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [unit, setUnit] = useState<Unit>(units[0]);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  if (!axis.other) return null;

  const close = () => {
    setOpen(false);
    setText('');
    setError('');
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = unit === 'pace' ? paceSeconds(text) : Number(text.replace(',', '.'));
    const token = otherToken(axis, value, unit);
    if (!token) {
      setError(t('Between {range}', { range: boundsText(axis) }));
      return;
    }
    onAdd(token);
    close();
  };

  if (!open) {
    return (
      <button type="button" className={cn('g-lf-chip g-lf-other', className)} onClick={() => setOpen(true)} data-testid={`other-${axis.key}`}>
        {t('Other')}
      </button>
    );
  }
  return (
    <form className={cn('g-lf-other-form', className)} onSubmit={submit} onKeyDown={(event) => event.key === 'Escape' && close()}>
      <input
        ref={input}
        className="g-lf-other-input g-num"
        inputMode={unit === 'pace' || axis.kind === 'offset' ? 'text' : 'decimal'}
        dir="ltr"
        value={text}
        placeholder={unit === 'pace' ? '4:05' : unit === 'percent' ? '95' : axis.kind === 'offset' ? '-5' : ''}
        aria-label={t('Other value: {axis}', { axis: t(axis.label) })}
        aria-invalid={Boolean(error)}
        onChange={(event) => {
          setText(event.target.value);
          setError('');
        }}
      />
      {units.length > 1 ? (
        <span className="g-lf-other-units" role="radiogroup" aria-label={t('Unit')}>
          {units.map((one) => (
            <button key={one} type="button" role="radio" aria-checked={unit === one} className={cn(unit === one && 'is-on')} onClick={() => setUnit(one)}>
              {unitLabel(one)}
            </button>
          ))}
        </span>
      ) : (
        <span className="g-lf-other-unit">{unitLabel(unit)}</span>
      )}
      <button type="submit" className="g-lf-icon-btn" aria-label={t('Add')}><Check size={14} /></button>
      <button type="button" className="g-lf-icon-btn" aria-label={t('Cancel')} onClick={close}><X size={14} /></button>
      {error ? <span className="g-lf-other-error" role="alert">{error}</span> : null}
    </form>
  );
}
