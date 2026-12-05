import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { parseBoardCellKey } from './board-grid';
import type { DragPayload, DropTarget } from './board-drop';
import { decideDragStart, edgeScrollStep, LONG_PRESS_MS } from './drag-gesture';

// B15: drag-and-drop on the coach board with plain pointer events (mouse, pen and touch), no
// library. Drop targets are elements with `data-board-cell="<athleteId>|<yyyy-MM-dd>"`, found
// under the pointer with elementFromPoint. Touch drags start after a long press; until then the
// board scrolls normally. Escape cancels a drag.

export type BoardDragState = {
  payload: DragPayload;
  x: number;
  y: number;
  target: DropTarget | null;
};

type Pending = {
  payload: DragPayload;
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  startedAt: number;
  x: number;
  y: number;
  timer: ReturnType<typeof setTimeout> | null;
  active: boolean;
};

export type UseBoardDragOptions = {
  onDrop: (payload: DragPayload, target: DropTarget | null) => void;
  scrollRef?: RefObject<HTMLElement | null>;
  disabled?: boolean;
};

function targetAt(x: number, y: number): DropTarget | null {
  if (typeof document === 'undefined') return null;
  const element = document.elementFromPoint(x, y);
  const cell = element instanceof Element ? element.closest('[data-board-cell]') : null;
  const target = parseBoardCellKey(cell?.getAttribute('data-board-cell'));
  if (!target) return null;
  // Right on a workout of that day: its id rides along (a drop on an easy run merges the two).
  const chipId = element instanceof Element ? element.closest('[data-board-chip]')?.getAttribute('data-board-chip') : null;
  // Right on a week-proposal suggestion: a ghost dropped there merges into it.
  const ghostId = element instanceof Element ? element.closest('[data-board-ghost]')?.getAttribute('data-board-ghost') : null;
  if (ghostId) return { ...target, ghostId };
  return chipId ? { ...target, chipId } : target;
}

export function useBoardDrag({ onDrop, scrollRef, disabled = false }: UseBoardDragOptions) {
  const [drag, setDrag] = useState<BoardDragState | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const suppressClickRef = useRef(false);
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;
  const cleanupRef = useRef<(() => void) | null>(null);

  const finish = useCallback(() => {
    const pending = pendingRef.current;
    if (pending?.timer) clearTimeout(pending.timer);
    pendingRef.current = null;
    cleanupRef.current?.();
    cleanupRef.current = null;
    if (typeof document !== 'undefined') document.body.style.userSelect = '';
    setDrag(null);
  }, []);

  useEffect(() => finish, [finish]);

  const activate = useCallback((pending: Pending) => {
    pending.active = true;
    if (pending.timer) clearTimeout(pending.timer);
    pending.timer = null;
    if (typeof document !== 'undefined') document.body.style.userSelect = 'none';
    setDrag({ payload: pending.payload, x: pending.x, y: pending.y, target: targetAt(pending.x, pending.y) });
  }, []);

  const begin = useCallback((payload: DragPayload, event: ReactPointerEvent<HTMLElement>) => {
    if (disabled) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    finish();
    const pending: Pending = {
      payload,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      startX: event.clientX,
      startY: event.clientY,
      startedAt: Date.now(),
      x: event.clientX,
      y: event.clientY,
      timer: null,
      active: false,
    };
    pendingRef.current = pending;
    if (pending.pointerType === 'touch') {
      pending.timer = setTimeout(() => {
        if (pendingRef.current === pending && !pending.active) activate(pending);
      }, LONG_PRESS_MS);
    }

    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pending.pointerId || pendingRef.current !== pending) return;
      pending.x = moveEvent.clientX;
      pending.y = moveEvent.clientY;
      if (!pending.active) {
        const decision = decideDragStart({
          pointerType: pending.pointerType,
          dx: pending.x - pending.startX,
          dy: pending.y - pending.startY,
          elapsedMs: Date.now() - pending.startedAt,
        });
        if (decision === 'cancel') {
          finish();
          return;
        }
        if (decision === 'wait') return;
        activate(pending);
        return;
      }
      moveEvent.preventDefault();
      const scroller = scrollRef?.current;
      if (scroller) {
        const rect = scroller.getBoundingClientRect();
        const step = edgeScrollStep(pending.x, rect.left, rect.right);
        if (step) scroller.scrollLeft += step;
      }
      setDrag({ payload: pending.payload, x: pending.x, y: pending.y, target: targetAt(pending.x, pending.y) });
    };
    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pending.pointerId || pendingRef.current !== pending) return;
      const wasActive = pending.active;
      const target = wasActive ? targetAt(upEvent.clientX, upEvent.clientY) : null;
      finish();
      if (!wasActive) return;
      // The click that follows a drop must not open the chip menu.
      suppressClickRef.current = true;
      setTimeout(() => { suppressClickRef.current = false; }, 0);
      onDropRef.current(pending.payload, target);
    };
    const onCancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId === pending.pointerId) finish();
    };
    const onKey = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape' && pending.active) finish();
    };
    // While a touch drag runs the page must not scroll under the finger.
    const onTouchMove = (touchEvent: TouchEvent) => {
      if (pending.active && touchEvent.cancelable) touchEvent.preventDefault();
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    cleanupRef.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }, [activate, disabled, finish, scrollRef]);

  /** True right after a drop: the click handler of the dragged element should do nothing. */
  const consumeDropClick = useCallback(() => {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  }, []);

  /** Read synchronously by touch listeners, before React re-renders. */
  const isActive = useCallback(() => pendingRef.current?.active === true, []);

  return { drag, begin, cancel: finish, consumeDropClick, isActive };
}

/**
 * Registers a non-passive touchmove listener on a draggable element before any touch starts, so
 * a long-press drag can stop the board from scrolling (listeners added mid-gesture may be ignored).
 */
export function useTouchDragGuard<T extends HTMLElement>(isDragging: () => boolean) {
  const ref = useRef<T | null>(null);
  const isDraggingRef = useRef(isDragging);
  isDraggingRef.current = isDragging;
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const onTouchMove = (event: TouchEvent) => {
      if (isDraggingRef.current() && event.cancelable) event.preventDefault();
    };
    element.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => element.removeEventListener('touchmove', onTouchMove);
  }, []);
  return ref;
}
