import { Check, Delete, Timer, X } from 'lucide-react';
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactElement } from 'react';
import { createPortal } from 'react-dom';

import { getIconSemanticClass } from '../design/iconSemantics';
import { SheetTrayContext } from './ui/bottom-sheet';
import { t } from '../i18n/i18n.ts';
import {
  durationDigits,
  durationTextFromDigits,
  parseDurationText,
  pushDurationDigit,
  stepDurationPart,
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

/** True on touch devices, where the field opens the keypad instead of the keyboard. */
function useCoarsePointer(): boolean {
  return useSyncExternalStore(
    subscribeCoarse,
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(COARSE_QUERY).matches,
    () => false,
  );
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'back'] as const;
const PARTS: (keyof DurationParts)[] = ['hours', 'minutes', 'seconds'];

/** The digits as the keypad shows them: h:mm:ss, with the zeros not typed yet dimmed. */
function KeypadDisplay({ digits }: { digits: string }) {
  const padded = digits.padStart(5, '0');
  const chars = `${padded.slice(0, -4)}:${padded.slice(-4, -2)}:${padded.slice(-2)}`.split('');
  // Count the typed characters from the right; a colon between typed digits counts as typed.
  let typed = 0;
  for (let index = chars.length - 1, left = digits.length; index >= 0 && left > 0; index -= 1) {
    typed += 1;
    if (chars[index] !== ':') left -= 1;
  }
  return (
    <div className="g-num flex items-baseline justify-center text-4xl font-semibold tracking-tight" dir="ltr" aria-hidden="true">
      {chars.map((char, index) => (
        <span key={index} className={index < chars.length - typed ? 'text-white/25' : 'text-g-text'}>{char}</span>
      ))}
    </div>
  );
}

/** Where part 0 (hours), 1 (minutes) or 2 (seconds) sits in "h:mm:ss". */
function partBounds(text: string, part: number): [number, number] | null {
  const pieces = text.split(':');
  if (pieces.length !== 3) return null;
  const start = pieces.slice(0, part).reduce((sum, piece) => sum + piece.length + 1, 0);
  return [start, start + pieces[part].length];
}

/** The part a caret position falls in. */
function partAt(text: string, caret: number): number {
  return Math.min(2, text.slice(0, caret).split(':').length - 1);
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
  /** A live line under the keypad's time (the pace a goal time asks for); the range warning takes its place. */
  note?: string;
};

/**
 * Hours : minutes : seconds field. Digits fill from the right like a phone timer: 4 5 3 0 is 45:30 and
 * 1 4 5 0 0 is 1:45:00, so there is nothing to scroll and no colon to type. On a phone the field opens the
 * app's own keypad, so no iOS keyboard covers the sheet. With a mouse the field is typeable, the arrow keys
 * change the part under the caret, and the timer button opens the same keypad.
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
  note = '',
}: DurationFieldProps) {
  const inputId = useId();
  const panelId = useId();
  const errorId = useId();
  const coarse = useCoarsePointer();
  // Inside a phone sheet the keypad docks in the sheet's tray (under the scrolling body, like a keyboard), so
  // opening and closing it never changes the list's height and nothing moves under a finger.
  const tray = useContext(SheetTrayContext);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // After an arrow key the changed part stays selected, so the next arrow moves the same part.
  const selectPartRef = useRef<number | null>(null);
  // The part that already got its first typed digit.
  const partTypedRef = useRef<number | null>(null);
  const digits = durationDigits(value);
  const text = durationTextFromDigits(digits);
  // 0:75:00 is kept as typed (the next digit may fix it) but cannot be confirmed.
  const outOfRange = Boolean(digits) && parseDurationText(text) == null;

  // A tap outside closes the keypad only once that tap is complete (click), never on pointerdown: closing
  // early collapsed the list under the finger, so the row or button being tapped moved 160–240px before
  // pointerup and the tap landed on nothing or on something else (2026-11-04 recurring owner bug).
  useEffect(() => {
    if (!open) return undefined;
    const onClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [open]);

  // Under the field (computer) the keypad can open below the fold of a dialog: bring it into view before
  // paint, in one step. A smooth scroll moved the keys for a quarter of a second after they could be tapped.
  useLayoutEffect(() => {
    if (open && !tray) panelRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open, tray]);

  useLayoutEffect(() => {
    const part = selectPartRef.current;
    const input = inputRef.current;
    selectPartRef.current = null;
    if (part == null || !input || document.activeElement !== input) return;
    const bounds = partBounds(text, part);
    if (bounds) input.setSelectionRange(bounds[0], bounds[1]);
  }, [text]);

  const press = (key: string) => onChange(durationTextFromDigits(pushDurationDigit(digits, key)));
  const setFromText = (typed: string) => onChange(durationTextFromDigits(durationDigits(typed)));

  // The part the selection covers exactly (after a click or an arrow), or 'all' when the whole time is selected.
  const selectedPart = (): number | 'all' | null => {
    const input = inputRef.current;
    if (!input || document.activeElement !== input || !text) return null;
    const { selectionStart: start, selectionEnd: end } = input;
    if (start == null || end == null || start === end) return null;
    if (start === 0 && end === text.length) return 'all';
    const part = [0, 1, 2].find((index) => {
      const bounds = partBounds(text, index);
      return bounds?.[0] === start && bounds[1] === end;
    });
    return part ?? null;
  };

  // A selected part takes two digits of its own: 5 then 0 makes the minutes 50, then the seconds are selected.
  const typeIntoPart = (part: number, digit: number) => {
    const current = parseDurationText(text);
    if (!current) return false;
    const key = PARTS[part];
    const max = part === 0 ? 23 : 59;
    const second = partTypedRef.current === part ? current[key] * 10 + digit : null;
    const done = second != null && second <= max;
    partTypedRef.current = done ? null : part;
    const next = withDurationPart(text, key, done ? second : digit);
    const nextPart = done ? Math.min(2, part + 1) : part;
    // The same time again renders nothing, so move the selection here.
    if (next === text) {
      const bounds = partBounds(text, nextPart);
      if (bounds) inputRef.current?.setSelectionRange(bounds[0], bounds[1]);
    } else {
      selectPartRef.current = nextPart;
      onChange(next);
    }
    return true;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const part = selectedPart();
    if (/^\d$/.test(event.key)) {
      event.preventDefault();
      if (part === 'all') onChange(durationTextFromDigits(pushDurationDigit('', event.key)));
      else if (part == null || !typeIntoPart(part, Number(event.key))) press(event.key);
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      if (part === 'all') onChange('');
      else if (part != null) {
        partTypedRef.current = null;
        selectPartRef.current = part;
        onChange(withDurationPart(text, PARTS[part], 0));
      } else press('back');
    } else if (event.key === 'Delete' && clearable) {
      event.preventDefault();
      onChange('');
    } else if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && event.target === inputRef.current) {
      event.preventDefault();
      const caret = inputRef.current.selectionStart ?? text.length;
      // Empty field: the arrows start on the minutes, the part most goal times are about.
      const stepPart = text ? partAt(text, caret) : 1;
      partTypedRef.current = null;
      selectPartRef.current = stepPart;
      onChange(stepDurationPart(text, PARTS[stepPart], (event.shiftKey ? 10 : 1) * (event.key === 'ArrowUp' ? 1 : -1)));
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (!outOfRange) setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className={`w-full min-w-0 max-w-full space-y-1.5 ${className}`.trim()} onKeyDown={onKeyDown}>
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
          ref={inputRef}
          id={inputId}
          // No dir="ltr": the field follows the page so the paddings sit under the timer and Clear overlays
          // (h:mm:ss reads the same either way).
          type="text"
          value={text}
          // Touch: no keyboard, the keypad is the input. Mouse: digits fill from the right.
          readOnly={coarse}
          inputMode={coarse ? 'none' : 'numeric'}
          autoComplete="off"
          placeholder={placeholder}
          aria-invalid={invalid || outOfRange || undefined}
          aria-describedby={[describedBy, outOfRange ? errorId : null].filter(Boolean).join(' ') || undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={coarse ? () => setOpen(true) : undefined}
          // Mouse: a click selects the part under it, so typing or the arrows change just that part.
          onMouseUp={coarse ? undefined : (event) => {
            const input = event.currentTarget;
            if (!text || input.selectionStart !== input.selectionEnd) return;
            const bounds = partBounds(text, partAt(text, input.selectionStart ?? text.length));
            partTypedRef.current = null;
            if (bounds) input.setSelectionRange(bounds[0], bounds[1]);
          }}
          onPaste={(event) => {
            event.preventDefault();
            setFromText(event.clipboardData.getData('text'));
          }}
          onChange={(event) => setFromText(event.target.value)}
          className={`g-input g-num h-11 w-full min-w-0 max-w-full box-border ps-10 ${clearable && value ? 'pe-16' : 'pe-4'} text-start text-base md:text-sm`}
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

      {outOfRange && !open ? <p id={errorId} className="g-small text-g-bad">{t('Minutes and seconds go up to 59')}</p> : null}
      {note && !outOfRange && !open ? <p className="g-small g-muted m-0" data-testid="duration-field-note"><bdi>{note}</bdi></p> : null}

      {open ? renderPanel(
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label={label}
          // A drag that starts on the keypad must not move the sheet.
          data-vaul-no-drag=""
          data-docked={tray ? 'true' : undefined}
          className={`g-duration-pad flex w-full min-w-0 flex-col gap-3 ${tray ? 'g-duration-pad-docked' : 'g-glass rounded-g-lg p-3 max-lg:scroll-mb-28 md:max-w-[18rem]'}`}
          data-testid="duration-picker"
        >
          <KeypadDisplay digits={digits} />
          {/* Its own reserved line: a message above the keypad moved every key a row down mid-typing (⌫ hit 9 on iPhone). */}
          {/* The same line carries the live note (the goal's average pace), so the keys never move. */}
          <p id={errorId} className={`g-small h-5 text-center ${outOfRange ? 'text-g-bad' : 'text-g-muted'}`} aria-live="polite" data-testid="duration-picker-error">
            {outOfRange ? t('Minutes and seconds go up to 59') : note ? <bdi data-testid="duration-picker-note">{note}</bdi> : ''}
          </p>
          <div className="grid grid-cols-3 gap-2" dir="ltr">
            {KEYPAD_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => press(key)}
                aria-label={key === 'back' ? t('Delete digit') : key}
                className={`g-tile g-num flex h-12 touch-manipulation select-none items-center justify-center rounded-g-sm text-xl transition-colors active:bg-white/[0.14] md:h-10 md:text-lg ${key === 'back' || key === '00' ? 'text-g-muted' : 'text-g-text'}`}
              >
                {key === 'back' ? <Delete aria-hidden="true" className="h-5 w-5" /> : key}
              </button>
            ))}
          </div>
          <div className="flex min-w-0 items-center justify-between gap-2">
            {/* Clear only clears: closing as well collapsed the keypad under the finger. */}
            <button type="button" className="g-btn" onClick={() => onChange('')}>{t('Clear')}</button>
            <button type="button" className="g-btn g-btn-accent" disabled={outOfRange} onClick={() => setOpen(false)}>
              <Check aria-hidden="true" />
              {t('Confirm')}
            </button>
          </div>
        </div>,
      ) : null}
    </div>
  );

  function renderPanel(panel: ReactElement) {
    return tray ? createPortal(panel, tray) : panel;
  }
}
