import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { t } from '../../i18n/i18n.ts';

// The athletes column of the board: the coach drags its edge to widen or narrow it, and the lines under the
// name wrap to fit. The width is remembered in this browser.

export const NAME_COLUMN_KEY = 'rc.coachBoard.nameColumnWidth';
export const NAME_COLUMN_MIN = 128;
export const NAME_COLUMN_MAX = 420;
export const NAME_COLUMN_DEFAULT = 192;

export function clampNameColumn(width: number): number {
  if (!Number.isFinite(width)) return NAME_COLUMN_DEFAULT;
  return Math.round(Math.min(NAME_COLUMN_MAX, Math.max(NAME_COLUMN_MIN, width)));
}

function readWidth(): number {
  try {
    const value = Number(window.localStorage.getItem(NAME_COLUMN_KEY));
    return value > 0 ? clampNameColumn(value) : NAME_COLUMN_DEFAULT;
  } catch {
    return NAME_COLUMN_DEFAULT;
  }
}

export function useNameColumnWidth() {
  const [width, setWidthState] = useState<number>(() => (typeof window === 'undefined' ? NAME_COLUMN_DEFAULT : readWidth()));
  const setWidth = useCallback((next: number) => {
    const value = clampNameColumn(next);
    setWidthState(value);
    try { window.localStorage.setItem(NAME_COLUMN_KEY, String(value)); } catch { /* Private mode: the width is not remembered. */ }
  }, []);
  return { width, setWidth };
}

/** The drag edge on the column's end side (left in Hebrew). Arrows move it too; a double click resets it. */
export function NameColumnResizer({ width, onChange }: { width: number; onChange: (width: number) => void }) {
  const drag = useRef<{ startX: number; startWidth: number; rtl: boolean } | null>(null);
  const begin = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, startWidth: width, rtl: getComputedStyle(event.currentTarget).direction === 'rtl' };
  };
  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state) return;
    const delta = event.clientX - state.startX;
    onChange(state.startWidth + (state.rtl ? -delta : delta));
  };
  const end = () => { drag.current = null; };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('Athletes column width')}
      aria-valuemin={NAME_COLUMN_MIN}
      aria-valuemax={NAME_COLUMN_MAX}
      aria-valuenow={width}
      tabIndex={0}
      className="absolute inset-y-0 -end-1.5 z-30 w-3 cursor-col-resize touch-none after:absolute after:inset-y-2 after:start-1/2 after:w-0.5 after:-translate-x-1/2 after:rounded-full after:bg-g-hair after:transition-colors after:content-[''] hover:after:bg-g-accent focus-visible:outline-none focus-visible:after:bg-g-accent"
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={() => onChange(NAME_COLUMN_DEFAULT)}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
        const wider = (event.key === 'ArrowLeft') === rtl;
        onChange(width + (wider ? 16 : -16));
      }}
      data-testid="board-name-resizer"
    />
  );
}
