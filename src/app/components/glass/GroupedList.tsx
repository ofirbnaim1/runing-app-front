import { useId, useLayoutEffect, useRef, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../ui/utils';
import { getRovingIndex } from './glass-utils.ts';
import { revealOpenRow } from './sheet-scroll.ts';

// The grouped-list language of every edit sheet: milky cards of rows, label at the start and value at the
// end; a row opens in place to edit. Styling lives in glass.css (g-glist*).

export type GroupedSectionProps = {
  title?: ReactNode;
  /** One short line under the card. */
  note?: ReactNode;
  children: ReactNode;
  className?: string;
  'data-testid'?: string;
};

export function GroupedSection({ title, note, children, className, 'data-testid': testId }: GroupedSectionProps) {
  const titleId = useId();
  return (
    <section className={cn('g-glist-sec', className)} aria-labelledby={title ? titleId : undefined} data-testid={testId}>
      {title ? <h3 id={titleId} className="g-glist-title">{title}</h3> : null}
      <div className="g-milky g-glist">{children}</div>
      {note ? <p className="g-glist-note">{note}</p> : null}
    </section>
  );
}

export type GroupedRowProps = {
  label: ReactNode;
  /** The current value; `placeholder` shows (muted) when it is empty. */
  value?: ReactNode;
  placeholder?: ReactNode;
  /** Quiet text next to the value, e.g. "In 11 weeks" or "4:37 /km". */
  hint?: ReactNode;
  /** A small chip after the label, e.g. "Waiting for your coach". */
  badge?: ReactNode;
  /** A line under the row (a pending proposal, a note). */
  note?: ReactNode;
  error?: string;
  open: boolean;
  onToggle: () => void;
  /** The editor shown when the row is open. */
  children: ReactNode;
  'data-testid'?: string;
};

/** A row that opens in place. The header is a button (aria-expanded); the editor sits under it. */
export function GroupedRow({ label, value, placeholder, hint, badge, note, error, open, onToggle, children, 'data-testid': testId }: GroupedRowProps) {
  const panelId = useId();
  const errorId = useId();
  const empty = value == null || value === '';
  // A row that opens is read from its top: when the row open above it closes, or its editor runs past the bottom,
  // the sheet scrolls to it instead of leaving the coach below it.
  const itemRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);
  useLayoutEffect(() => {
    if (open && !wasOpen.current) revealOpenRow(itemRef.current);
    wasOpen.current = open;
  }, [open]);
  return (
    <div ref={itemRef} className="g-glist-item" data-open={open ? 'true' : undefined} data-invalid={error ? 'true' : undefined} data-testid={testId}>
      <button type="button" className="g-glist-row" aria-expanded={open} aria-controls={panelId} aria-describedby={error ? errorId : undefined} onClick={onToggle}>
        <span className="g-glist-label">
          {label}
          {badge}
        </span>
        <span className="g-glist-value">
          {hint ? <span className="g-glist-hint">{hint}</span> : null}
          <span className={empty ? 'g-glist-empty' : 'g-num'}>{empty ? placeholder ?? '—' : value}</span>
          <ChevronDown className="g-glist-chev" aria-hidden="true" />
        </span>
      </button>
      {note && !open ? <p className="g-glist-row-note">{note}</p> : null}
      {error && !open ? <p id={errorId} className="g-glist-error" role="alert">{error}</p> : null}
      {open ? (
        <div id={panelId} className="g-glist-panel">
          {children}
          {note ? <p className="g-glist-row-note m-0">{note}</p> : null}
          {error ? <p id={errorId} className="g-glist-error m-0" role="alert">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

export type GroupedInputRowProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  /** A unit after the input, e.g. "bpm". */
  unit?: ReactNode;
  badge?: ReactNode;
  note?: ReactNode;
  error?: string;
  'data-testid'?: string;
};

/** A row edited right where it is (a name, a number): the input sits in the value slot. */
export function GroupedInputRow({ label, value, onChange, unit, badge, note, error, 'data-testid': testId, className, ...input }: GroupedInputRowProps) {
  const inputId = useId();
  const errorId = useId();
  return (
    <div className="g-glist-item" data-invalid={error ? 'true' : undefined} data-testid={testId}>
      <div className="g-glist-row g-glist-row-input">
        <label htmlFor={inputId} className="g-glist-label">
          {label}
          {badge}
        </label>
        <span className="g-glist-value">
          <input
            id={inputId}
            {...input}
            value={value}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => onChange(event.target.value)}
            className={cn('g-glist-input', className)}
          />
          {unit ? <span className="g-glist-unit">{unit}</span> : null}
        </span>
      </div>
      {note ? <p className="g-glist-row-note">{note}</p> : null}
      {error ? <p id={errorId} className="g-glist-error" role="alert">{error}</p> : null}
    </div>
  );
}

export type ChoiceOption<T extends string> = { value: T; label: ReactNode; hint?: ReactNode };

export type ChoiceChipsProps<T extends string> = {
  options: ReadonlyArray<ChoiceOption<T>>;
  /** '' selects nothing. */
  value: T | '';
  onChange: (value: T) => void;
  ariaLabel: string;
  /** chips: a wrapping row of pills. cards: small cards with a hint line (priority, audience). */
  variant?: 'chips' | 'cards';
  className?: string;
};

/** A radio group of chips or small cards: one tab stop, arrow keys move and select. Never a native select. */
export function ChoiceChips<T extends string>({ options, value, onChange, ariaLabel, variant = 'chips', className }: ChoiceChipsProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const focusIndex = selectedIndex >= 0 ? selectedIndex : 0;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = getRovingIndex(index, event.key, options.length, () => false);
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
    onChange(options[next].value);
  };

  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn(variant === 'cards' ? 'g-choice-cards' : 'g-choice-chips', className)}>
      {options.map((option, index) => (
        <button
          key={option.value}
          ref={(element) => { refs.current[index] = element; }}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={index === focusIndex ? 0 : -1}
          className="g-choice"
          onClick={() => onChange(option.value)}
          onKeyDown={(event) => handleKeyDown(event, index)}
        >
          <span className="g-choice-label">{option.label}</span>
          {variant === 'cards' && option.hint ? <span className="g-choice-hint">{option.hint}</span> : null}
        </button>
      ))}
    </div>
  );
}

export type MultiChoiceChipsProps<T extends string> = {
  options: ReadonlyArray<ChoiceOption<T>>;
  value: readonly T[];
  onToggle: (value: T) => void;
  ariaLabel: string;
  className?: string;
};

/** ChoiceChips for picking several: each chip is its own toggle. */
export function MultiChoiceChips<T extends string>({ options, value, onToggle, ariaLabel, className }: MultiChoiceChipsProps<T>) {
  return (
    <div role="group" aria-label={ariaLabel} className={cn('g-choice-chips', className)}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={value.includes(option.value)} className="g-choice" onClick={() => onToggle(option.value)}>
          <span className="g-choice-label">{option.label}</span>
        </button>
      ))}
    </div>
  );
}

/** The left side of a sheet footer: "One change" / "Missing: name". */
export function SheetFooterStatus({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'warn' }) {
  return <span className="g-sheet-status" data-tone={tone} aria-live="polite">{children}</span>;
}
