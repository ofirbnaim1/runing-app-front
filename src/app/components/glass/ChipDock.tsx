import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../ui/utils';
import { getRovingIndex } from './glass-utils.ts';
import { FixedLayer } from '../shell/FixedLayer';

export type ChipDockItem<T extends string> = {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
};

export type ChipDockProps<T extends string> = {
  items: ReadonlyArray<ChipDockItem<T>>;
  value: T;
  onChange: (value: T) => void;
  /** Accessible name, e.g. "Date range". */
  ariaLabel: string;
  /** Trailing element, e.g. a round "+" g-icon-btn g-btn-accent button. */
  action?: ReactNode;
  /**
   * inline (default) sits in the page flow. floating pins it bottom-centre like the mocks:
   * above the mobile nav dock, 28px from the bottom over the desktop panel. Add bottom padding
   * to the page (about 6rem) so the last content is not hidden behind it.
   */
  placement?: 'inline' | 'floating';
  size?: 'md' | 'sm';
  className?: string;
};

/** Floating pill of filter chips (single choice, radio-group semantics). */
export function ChipDock<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  action,
  placement = 'inline',
  size = 'md',
  className,
}: ChipDockProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = items.findIndex((item) => item.value === value);
  const focusIndex = selectedIndex >= 0 ? selectedIndex : 0;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = getRovingIndex(index, event.key, items.length, (candidate) => Boolean(items[candidate]?.disabled));
    if (next === null) {
      return;
    }
    event.preventDefault();
    refs.current[next]?.focus();
    onChange(items[next].value);
  };

  const dock = (
    <div
      className={cn('g-glass g-chips', placement === 'floating' ? 'g-dock-floating' : 'self-start', className)}
      data-glass="chip-dock"
    >
      <div role="radiogroup" aria-label={ariaLabel} className="flex items-center gap-1">
        {items.map((item, index) => {
          const checked = item.value === value;
          return (
            <button
              key={item.value}
              ref={(element) => {
                refs.current[index] = element;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={index === focusIndex ? 0 : -1}
              disabled={item.disabled}
              className={cn('g-chip', size === 'sm' && 'g-chip-sm')}
              onClick={() => onChange(item.value)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              {item.icon ? <span aria-hidden="true" className="[&_svg]:h-4 [&_svg]:w-4">{item.icon}</span> : null}
              {item.label}
            </button>
          );
        })}
      </div>
      {action ? <div className="flex shrink-0 items-center">{action}</div> : null}
    </div>
  );
  return placement === 'floating' ? <FixedLayer>{dock}</FixedLayer> : dock;
}
