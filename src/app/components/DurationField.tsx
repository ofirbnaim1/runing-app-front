import { Check, Timer, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';

import { getIconSemanticClass } from '../design/iconSemantics';
import { t } from '../i18n/i18n.ts';
import {
  DURATION_HOUR_OPTIONS,
  DURATION_SIXTY_OPTIONS,
  parseDurationText,
  withDurationPart,
  type DurationParts,
} from '../utils/durationParts';

const COARSE_QUERY = '(pointer: coarse)';

function subscribeCoarse(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const media = window.matchMedia(COARSE_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/** True on touch devices, where the field opens the picker instead of the keyboard. */
function useCoarsePointer(): boolean {
  return useSyncExternalStore(
    subscribeCoarse,
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(COARSE_QUERY).matches,
    () => false,
  );
}

type WheelProps = {
  label: string;
  options: number[];
  value: number | null;
  onPick: (value: number) => void;
  pad?: boolean;
};

function Wheel({ label, options, value, onPick, pad = false }: WheelProps) {
  const listRef = useRef<HTMLDivElement>(null);
  // A finger is on the list: nothing is picked until it lifts, however long it rests.
  const touchingRef = useRef(false);
  // The list is moving because of center(), not the person: that scroll never picks.
  const programmaticRef = useRef(false);
  const settleRef = useRef<number | undefined>(undefined);
  const mountedRef = useRef(false);
  const latest = useRef({ value, onPick });
  latest.current = { value, onPick };

  const center = (option: number | null, behavior: ScrollBehavior) => {
    const list = listRef.current;
    const item = option == null ? null : list?.querySelector<HTMLElement>(`[data-value="${option}"]`);
    if (!list || !item) return;
    const top = Math.max(0, item.offsetTop - (list.clientHeight - item.offsetHeight) / 2);
    if (Math.abs(list.scrollTop - top) < 1) return;
    programmaticRef.current = true;
    list.scrollTo({ top, behavior });
  };

  // The chosen number always sits in the middle band: on open, after a tap or a scroll, and when the value
  // changes from outside (typing, ±15s). Never under a finger.
  useEffect(() => {
    if (!touchingRef.current) center(value, mountedRef.current ? 'smooth' : 'auto');
    mountedRef.current = true;
  }, [value]);
  useEffect(() => () => window.clearTimeout(settleRef.current), []);

  // Like a phone time picker: once the list stops and no finger is on it, the number in the middle band is
  // picked, so a flick is enough and the band always shows the value.
  const settle = () => {
    window.clearTimeout(settleRef.current);
    settleRef.current = window.setTimeout(() => {
      const list = listRef.current;
      if (!list || touchingRef.current) return;
      if (programmaticRef.current) {
        programmaticRef.current = false;
        return;
      }
      const middle = list.scrollTop + list.clientHeight / 2;
      let nearest: HTMLElement | null = null;
      for (const item of list.querySelectorAll<HTMLElement>('[role="option"]')) {
        if (!nearest || Math.abs(item.offsetTop + item.offsetHeight / 2 - middle) < Math.abs(nearest.offsetTop + nearest.offsetHeight / 2 - middle)) nearest = item;
      }
      if (!nearest) return;
      const next = Number(nearest.dataset.value);
      if (next !== latest.current.value) latest.current.onPick(next);
      else center(next, 'smooth');
    }, 140);
  };
  // The person takes over: a running center() no longer counts as programmatic.
  const grab = () => {
    programmaticRef.current = false;
  };
  const press = () => {
    touchingRef.current = true;
    grab();
    window.clearTimeout(settleRef.current);
  };
  // Lifting the finger without momentum fires no more scroll events, so settle from here too.
  const release = () => {
    touchingRef.current = false;
    settle();
  };
  // A tap scrolls the tapped number into the middle band and picks it.
  const tap = (option: number) => {
    window.clearTimeout(settleRef.current);
    if (option === latest.current.value) center(option, 'smooth');
    else onPick(option);
  };
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
      <span className="g-small g-muted">{label}</span>
      <div className="relative w-full min-w-0">
        <div
          ref={listRef}
          role="listbox"
          aria-label={label}
          // The sheet must not take the drag: the list scrolls and its buttons stay tappable.
          data-vaul-no-drag=""
          onTouchStart={press}
          onTouchEnd={release}
          onTouchCancel={release}
          onWheel={grab}
          onScroll={settle}
          className="g-tile flex h-44 w-full min-w-0 snap-y snap-mandatory flex-col gap-0.5 overflow-y-auto overscroll-contain p-1"
          style={{ scrollbarWidth: 'none' }}
        >
          <div aria-hidden="true" className="h-[3.75rem] shrink-0" />
          {options.map((option) => {
            const selected = option === value;
            return (
              <button
                key={option}
                type="button"
                role="option"
                aria-selected={selected}
                data-value={option}
                onClick={() => tap(option)}
                className={`g-num flex h-11 w-full shrink-0 snap-center items-center justify-center rounded-g-sm bg-transparent text-base transition-colors ${selected ? 'font-semibold text-g-text' : 'text-g-muted'}`}
              >
                <bdi dir="ltr">{pad ? String(option).padStart(2, '0') : option}</bdi>
              </button>
            );
          })}
          <div aria-hidden="true" className="h-[3.75rem] shrink-0" />
        </div>
        {/* The fixed middle band: whatever stops under it is the value. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-1 top-1/2 h-11 -translate-y-1/2 rounded-g-sm border border-[var(--g-accent-strong)]"
          style={{ background: 'color-mix(in srgb, var(--g-accent-strong) 18%, transparent)' }}
        />
      </div>
    </div>
  );
}

export type DurationFieldProps = {
  label: string;
  /** "h:mm:ss" (or "mm:ss"); '' when empty. */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  clearable?: boolean;
  invalid?: boolean;
  className?: string;
  'aria-describedby'?: string;
};

/**
 * Hours : minutes : seconds field in the app's date-field style. On a phone the field opens a picker
 * (three scroll lists), so 3:15:00 is three taps and no keyboard. With a mouse the field is typeable;
 * the timer button opens the same picker.
 */
export function DurationField({
  label,
  value,
  onChange,
  placeholder = '1:45:00',
  clearable = true,
  invalid = false,
  className = '',
  'aria-describedby': describedBy,
}: DurationFieldProps) {
  const inputId = useId();
  const panelId = useId();
  const coarse = useCoarsePointer();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const parts: DurationParts | null = parseDurationText(value);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  // The picker opens under the field, often below the fold of a sheet: bring all of it into view.
  useEffect(() => {
    if (open) panelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open]);

  const pick = (part: keyof DurationParts, next: number) => onChange(withDurationPart(value, part, next));

  return (
    <div ref={rootRef} className={`w-full min-w-0 max-w-full space-y-1.5 ${className}`.trim()}>
      <label htmlFor={inputId} className="g-label block">{label}</label>

      <div className="relative w-full min-w-0 max-w-full">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setOpen((current) => !current)}
          className="absolute inset-y-0 start-0 z-10 flex w-10 items-center justify-center bg-transparent"
          aria-label={t('Choose {label}', { label })}
          aria-expanded={open}
          aria-controls={panelId}
        >
          <Timer aria-hidden="true" className={`h-4 w-4 shrink-0 ${getIconSemanticClass('duration')}`} />
        </button>
        <input
          id={inputId}
          // No dir="ltr": the field follows the page so the paddings sit under the timer and Clear overlays
          // (h:mm:ss reads the same either way).
          type="text"
          value={value}
          // Touch: no keyboard, the picker is the input. Mouse: type as before.
          readOnly={coarse}
          inputMode={coarse ? 'none' : 'numeric'}
          autoComplete="off"
          placeholder={placeholder}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={coarse ? () => setOpen(true) : undefined}
          onChange={(event) => onChange(event.target.value)}
          className={`g-input h-11 w-full min-w-0 max-w-full box-border ps-10 ${clearable && value ? 'pe-16' : 'pe-4'} text-start text-base md:text-sm`}
        />
        {clearable && value ? (
          <button
            type="button"
            onClick={() => onChange('')}
            className="absolute end-1 top-1/2 z-10 inline-flex h-9 -translate-y-1/2 items-center gap-1 rounded-g-sm px-2 text-xs text-g-muted transition-colors hover:bg-white/[0.08] hover:text-g-text"
            aria-label={t('Clear {label}', { label })}
          >
            <X aria-hidden="true" className="h-3 w-3" />
            {t('Clear')}
          </button>
        ) : null}
      </div>

      {open ? (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label={label}
          className="g-glass flex min-w-0 flex-col gap-3 rounded-g-lg p-3"
          data-testid="duration-picker"
        >
          <div className="flex min-w-0 items-start gap-2" dir="ltr">
            <Wheel label={t('Hours')} options={DURATION_HOUR_OPTIONS} value={parts?.hours ?? null} onPick={(next) => pick('hours', next)} />
            <Wheel label={t('Minutes')} options={DURATION_SIXTY_OPTIONS} value={parts?.minutes ?? null} onPick={(next) => pick('minutes', next)} pad />
            <Wheel label={t('Seconds')} options={DURATION_SIXTY_OPTIONS} value={parts?.seconds ?? null} onPick={(next) => pick('seconds', next)} pad />
          </div>
          <div className="flex min-w-0 items-center justify-between gap-2">
            <button type="button" className="g-btn" onClick={() => { onChange(''); setOpen(false); }}>{t('Clear')}</button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => setOpen(false)}>
              <Check aria-hidden="true" />
              {t('Confirm')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
