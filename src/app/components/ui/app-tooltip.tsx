import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { placeTip } from './app-tooltip-place';

// One hover bubble for the whole app. Every `title` (and `data-tip`) shows in the app's own skin instead of
// the operating system's yellow box: the title moves aside while the pointer is on the element (so the
// native one never opens) and comes back when it leaves. `data-tip-rich` carries a JSON TipRich for a bubble
// with a heading and on/off rows (the coach roster's notifications bell). Computers only: a phone has no hover.

export interface TipRichRow { label: string; on: boolean; value: string }
/** `lines`: plain sentences under the heading (the board's week warnings), one per row. */
export interface TipRich { title: string; rows?: TipRichRow[]; lines?: string[]; note?: string; tone?: 'on' | 'partial' | 'off' }

type Tip = { text: string } | { rich: TipRich };

const SELECTOR = '[title],[data-tip],[data-tip-rich]';
const SHOW_DELAY_MS = 320;
const WARM_WINDOW_MS = 400; // moving from one tip to the next shows the next one at once

function parseRich(raw: string | null): TipRich | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as TipRich;
    return value && typeof value.title === 'string' ? value : null;
  } catch {
    return null;
  }
}

/** Reads the element's tip and moves a native title aside so the browser never draws its own. */
function takeTip(el: Element): Tip | null {
  const rich = parseRich(el.getAttribute('data-tip-rich'));
  const title = el.getAttribute('title');
  if (title !== null) {
    el.removeAttribute('title');
    el.setAttribute('data-tip-title', title);
  }
  if (rich) return { rich };
  const text = (title ?? el.getAttribute('data-tip-title') ?? el.getAttribute('data-tip') ?? '').trim();
  return text ? { text } : null;
}

function giveBack(el: Element) {
  const title = el.getAttribute('data-tip-title');
  if (title === null) return;
  el.removeAttribute('data-tip-title');
  if (!el.hasAttribute('title')) el.setAttribute('title', title);
}

function canHover() {
  return typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
}

export function AppTooltip() {
  const [state, setState] = useState<{ tip: Tip; anchor: Element } | null>(null);
  const [pos, setPos] = useState<ReturnType<typeof placeTip> | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const current = useRef<Element | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const lastHide = useRef(0);
  const shown = useRef(false);

  useEffect(() => {
    if (!canHover()) return;
    let observer: MutationObserver | null = null;

    const hide = () => {
      window.clearTimeout(timer.current);
      observer?.disconnect();
      observer = null;
      const el = current.current;
      if (el) giveBack(el);
      if (el && shown.current) lastHide.current = Date.now();
      shown.current = false;
      current.current = null;
      setState(null);
      setPos(null);
    };

    const open = (el: Element) => {
      const tip = takeTip(el);
      if (!tip) return;
      current.current = el;
      // React may write the title back while the pointer is still on it: move it aside again.
      observer = new MutationObserver(() => {
        if (el.hasAttribute('title') || el.hasAttribute('data-tip-rich')) {
          const next = takeTip(el);
          if (next && shown.current) setState({ tip: next, anchor: el });
        }
      });
      observer.observe(el, { attributes: true, attributeFilter: ['title', 'data-tip', 'data-tip-rich'] });
      const show = () => {
        if (current.current !== el || !el.isConnected) return;
        shown.current = true;
        setState({ tip, anchor: el });
      };
      window.clearTimeout(timer.current);
      if (Date.now() - lastHide.current < WARM_WINDOW_MS) show();
      else timer.current = window.setTimeout(show, SHOW_DELAY_MS);
    };

    const onOver = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      const el = (event.target as Element | null)?.closest?.(SELECTOR) ?? null;
      if (el === current.current) return;
      if (current.current) hide();
      if (el) open(el);
    };
    const onOut = (event: PointerEvent) => {
      const el = current.current;
      if (!el) return;
      const to = event.relatedTarget as Node | null;
      if (to && el.contains(to)) return;
      hide();
    };
    const onFocus = (event: FocusEvent) => {
      const target = event.target as Element | null;
      if (!target?.matches?.(':focus-visible')) return;
      const el = target.closest(SELECTOR);
      if (!el || el === current.current) return;
      if (current.current) hide();
      open(el);
    };
    const onBlur = () => { if (current.current) hide(); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && current.current) hide(); };
    const onDown = () => { if (current.current) hide(); };

    document.addEventListener('pointerover', onOver, true);
    document.addEventListener('pointerout', onOut, true);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('focusin', onFocus, true);
    document.addEventListener('focusout', onBlur, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onDown, true);
    window.addEventListener('blur', onDown);
    return () => {
      hide();
      document.removeEventListener('pointerover', onOver, true);
      document.removeEventListener('pointerout', onOut, true);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('focusin', onFocus, true);
      document.removeEventListener('focusout', onBlur, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onDown, true);
      window.removeEventListener('blur', onDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (!state || !bubble.current) return;
    const r = state.anchor.getBoundingClientRect();
    const b = bubble.current.getBoundingClientRect();
    setPos(placeTip(
      { left: r.left, top: r.top, width: r.width, height: r.height },
      { width: b.width, height: b.height },
      { width: window.innerWidth, height: window.innerHeight },
    ));
  }, [state]);

  if (!state || typeof document === 'undefined') return null;
  const { tip } = state;
  const dir = document.documentElement.dir || 'rtl';
  return createPortal(
    <div
      ref={bubble}
      role="tooltip"
      dir={dir}
      data-testid="app-tooltip"
      className={`g-tip${'rich' in tip ? ' is-rich' : ''}${pos ? ` is-${pos.side} is-shown` : ''}`}
      style={pos ? { left: pos.left, top: pos.top, ['--tip-arrow' as string]: `${pos.arrow}px` } : { left: -9999, top: -9999 }}
    >
      {'text' in tip ? tip.text : <RichBody rich={tip.rich} />}
    </div>,
    document.body,
  );
}

function RichBody({ rich }: { rich: TipRich }) {
  return (
    <>
      <div className={`g-tip-head${rich.tone ? ` is-${rich.tone}` : ''}`}>{rich.title}</div>
      {rich.rows && rich.rows.length > 0 && (
        <ul className="g-tip-rows">
          {rich.rows.map((row) => (
            <li key={row.label} className={row.on ? 'is-on' : 'is-off'}>
              <span className="g-tip-dot" aria-hidden="true" />
              <span className="g-tip-label">{row.label}</span>
              <span className="g-tip-value">{row.value}</span>
            </li>
          ))}
        </ul>
      )}
      {rich.lines && rich.lines.length > 0 && (
        <ul className="g-tip-lines">
          {rich.lines.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
      {rich.note && <div className="g-tip-note">{rich.note}</div>}
    </>
  );
}
