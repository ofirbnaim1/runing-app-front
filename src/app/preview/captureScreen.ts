// Runs inside the athlete view realm (see athleteViewRealm.ts): the parent window calls
// frame.contentWindow.__rcCaptureScreen(mode) and gets back a canvas of what the athlete sees.
// "viewport" = exactly the visible screen at the current scroll; "page" = the whole scroll, top to bottom.
// Fixed and stuck sticky elements (top bar, bottom tabs, sticky headers) are pinned in the live DOM to where
// they show on screen for the moment of the capture, then restored: a DOM clone renders at scroll 0 and would
// otherwise put them in the wrong place.
import { toCanvas } from 'html-to-image';

export type CaptureMode = 'viewport' | 'page';

export type CaptureScreenFn = (mode: CaptureMode) => Promise<HTMLCanvasElement>;

declare global {
  interface Window {
    __rcCaptureScreen?: CaptureScreenFn;
  }
}

// Canvas limits differ per browser; 16k tall is safe everywhere that matters.
const MAX_CANVAS_SIDE = 16000;
const VIEWPORT_PIXEL_RATIO = 2;

type Restore = () => void;

function pinElement(element: HTMLElement, docTop: number, rect: DOMRect): Restore {
  const previous = element.style.cssText;
  element.style.position = 'absolute';
  element.style.margin = '0';
  element.style.left = `${rect.left + window.scrollX}px`;
  element.style.top = `${docTop}px`;
  element.style.right = 'auto';
  element.style.bottom = 'auto';
  element.style.width = `${rect.width}px`;
  element.style.height = `${rect.height}px`;
  element.style.transform = 'none';
  // Absolute is relative to the nearest positioned ancestor: take that ancestor's document offset back out.
  const parent = element.offsetParent as HTMLElement | null;
  if (parent && parent !== document.body && parent !== document.documentElement) {
    const parentRect = parent.getBoundingClientRect();
    element.style.left = `${rect.left - parentRect.left - parent.clientLeft}px`;
    element.style.top = `${docTop - (parentRect.top + window.scrollY) - parent.clientTop}px`;
  }
  return () => {
    element.style.cssText = previous;
  };
}

function pinStuckSticky(element: HTMLElement, rect: DOMRect): Restore | null {
  const previous = element.style.cssText;
  element.style.position = 'relative';
  element.style.top = '0px';
  const natural = element.getBoundingClientRect().top;
  const offset = rect.top - natural;
  if (Math.abs(offset) < 0.5) {
    element.style.cssText = previous;
    return null;
  }
  element.style.top = `${offset}px`;
  return () => {
    element.style.cssText = previous;
  };
}

function pinOverlays(mode: CaptureMode, fullHeight: number): Restore[] {
  const restores: Restore[] = [];
  const viewportHeight = window.innerHeight;
  const scrollY = window.scrollY;
  const fixed: Array<{ element: HTMLElement; rect: DOMRect }> = [];
  const sticky: Array<{ element: HTMLElement; rect: DOMRect }> = [];
  for (const node of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
    const position = window.getComputedStyle(node).position;
    if (position === 'fixed') fixed.push({ element: node, rect: node.getBoundingClientRect() });
    else if (position === 'sticky' && mode === 'viewport') sticky.push({ element: node, rect: node.getBoundingClientRect() });
  }
  // Measure everything first, then change: pinning one element must not move the next one's reading.
  for (const { element, rect } of sticky) {
    const restore = pinStuckSticky(element, rect);
    if (restore) restores.push(restore);
  }
  for (const { element, rect } of fixed) {
    if (rect.width === 0 || rect.height === 0) continue;
    const bottomAnchored = rect.top > viewportHeight / 2;
    const docTop = mode === 'viewport'
      ? scrollY + rect.top
      : bottomAnchored ? fullHeight - (viewportHeight - rect.top) : rect.top;
    restores.push(pinElement(element, docTop, rect));
  }
  return restores;
}

function pageBackground(): string {
  const body = window.getComputedStyle(document.body).backgroundColor;
  if (body && body !== 'rgba(0, 0, 0, 0)' && body !== 'transparent') return body;
  return window.getComputedStyle(document.documentElement).backgroundColor || '#0b0d12';
}

export async function captureScreen(mode: CaptureMode): Promise<HTMLCanvasElement> {
  // The body, not <html>: cloning <html> drags <head> into the SVG and the browser refuses to draw it.
  const root = document.body;
  const width = document.documentElement.clientWidth || window.innerWidth;
  const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
  const fullHeight = Math.max(document.documentElement.scrollHeight, root.scrollHeight, viewportHeight);
  const scrollY = window.scrollY;
  const pixelRatio = Math.min(VIEWPORT_PIXEL_RATIO, MAX_CANVAS_SIDE / fullHeight);
  const restores = pinOverlays(mode, fullHeight);
  let full: HTMLCanvasElement;
  try {
    full = await toCanvas(root, {
      width,
      height: fullHeight,
      canvasWidth: width,
      canvasHeight: fullHeight,
      pixelRatio,
      backgroundColor: pageBackground(),
      // The page itself must not scroll inside the clone, and must not keep the live margin.
      style: { overflow: 'hidden', height: `${fullHeight}px`, margin: '0' },
      filter: (node) => !(node instanceof HTMLElement && node.dataset.captureSkip === 'true'),
    });
  } finally {
    for (const restore of restores.reverse()) restore();
  }
  if (mode === 'page') return full;

  const out = document.createElement('canvas');
  out.width = Math.round(width * pixelRatio);
  out.height = Math.round(viewportHeight * pixelRatio);
  const context = out.getContext('2d');
  if (!context) return full;
  context.drawImage(full, 0, Math.round(scrollY * pixelRatio), out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

export function exposeCaptureScreen() {
  window.__rcCaptureScreen = captureScreen;
}
