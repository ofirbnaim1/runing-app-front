import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../ui/utils';
import { getRovingIndex } from './glass-utils.ts';

export type SegmentOption<T extends string> = {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
};

export type SegmentedControlProps<T extends string> = {
  options: ReadonlyArray<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the group, e.g. "Workout status". */
  ariaLabel: string;
  className?: string;
};

/**
 * Pill segmented control with radio-group semantics: one tab stop, arrow keys / Home / End
 * move and select, the selected option has aria-checked="true".
 */
export function SegmentedControl<T extends string>({ options, value, onChange, ariaLabel, className }: SegmentedControlProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const focusIndex = selectedIndex >= 0 ? selectedIndex : 0;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = getRovingIndex(index, event.key, options.length, (candidate) => Boolean(options[candidate]?.disabled));
    if (next === null) {
      return;
    }
    event.preventDefault();
    refs.current[next]?.focus();
    onChange(options[next].value);
  };

  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('g-seg', className)} data-glass="segmented">
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={index === focusIndex ? 0 : -1}
            disabled={option.disabled}
            className="g-seg-option"
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {option.icon ? <span aria-hidden="true" className="[&_svg]:h-4 [&_svg]:w-4">{option.icon}</span> : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
