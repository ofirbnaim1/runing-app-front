// The capture behind "Cards from the screen": picks the run page's cards out of the live DOM and stacks them,
// under the run's title and date, into one PNG. It reads the globals `document`/`window`, so inside the coach's
// athlete view frame (preview/athleteViewRealm.ts) it captures the athlete's page exactly as the athlete sees it;
// the parent window reaches it there through `__rcScreenCards`.
import { ACTIVITY_ANCHOR_EVENT, ACTIVITY_SECTION_IDS } from '../workouts/activity-anchors';
import { paintRouteMaps, skipMapNode } from './mapCapture';
import { SCREEN_CAPTURE_EVENT, SCREEN_CARDS, stackLayout, type ScreenCardKey } from './screenCards';

/** Where the cards come from: this page, or the athlete's page inside the coach's view frame. */
export type ScreenCardsSource = {
  available: () => ScreenCardKey[];
  capture: (keys: ScreenCardKey[]) => Promise<Blob>;
};

declare global {
  interface Window {
    __rcScreenCards?: ScreenCardsSource;
  }
}

function cardElement(key: ScreenCardKey): HTMLElement | null {
  const spec = SCREEN_CARDS.find((card) => card.key === key);
  return spec ? document.querySelector<HTMLElement>(spec.selector) : null;
}

function cssVar(name: string, fallback: string) {
  return window.getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function pageBackground(): string {
  const body = window.getComputedStyle(document.body).backgroundColor;
  if (body && body !== 'rgba(0, 0, 0, 0)' && body !== 'transparent') return body;
  return window.getComputedStyle(document.documentElement).backgroundColor || '#0b0d12';
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** One captured card: its pixels, and its corner radius in those pixels (the frame clips it round). */
export type CapturedCard = { canvas: HTMLCanvasElement; radius: number };
export type CapturedCards = { cards: CapturedCard[]; background: string; ratio: number; sizes: Array<{ width: number; height: number }> };

/** Cards that keep their own width when narrowed: the map (its canvas is copied as drawn) and the whole page. */
const KEEPS_WIDTH: ReadonlyArray<ScreenCardKey> = ['map', 'page'];

/**
 * The picked cards of this page, each on its own canvas, at `preferredRatio` device pixels per CSS pixel. With
 * `narrowTo`, a wider card is laid out at that CSS width while it is taken (a desktop card is about 900 wide, and
 * its text came out tiny in a 1080-wide image, owner 2026-12-15).
 */
export async function captureCardCanvases(keys: ScreenCardKey[], preferredRatio = 2, narrowTo?: number): Promise<CapturedCards> {
  const { toCanvas } = await import('html-to-image');
  if (keys.includes('segments')) {
    // A folded segments card opens itself on its anchor, so the image shows its rows and not only its title.
    window.dispatchEvent(new CustomEvent(ACTIVITY_ANCHOR_EVENT, { detail: ACTIVITY_SECTION_IDS.segments }));
    await nextFrame();
    await new Promise((resolve) => window.setTimeout(resolve, 160));
  }
  const elements = keys.map(cardElement).filter((element): element is HTMLElement => Boolean(element));
  if (elements.length === 0) throw new Error('no-cards');
  // Sticky headers (the segments columns) go back in place: the copy would keep them stuck mid-card over the rows.
  // Controls marked data-capture-skip leave the layout, so each card is measured closed up around what it shows.
  document.documentElement.dataset.capturing = 'true';
  // A chart not yet scrolled into view has not animated in: it stands at full height before it is taken.
  window.dispatchEvent(new Event(SCREEN_CAPTURE_EVENT));
  const background = pageBackground();
  const cards: CapturedCard[] = [];
  // The ratio comes from the cards as they stand (a little tall: the controls are still in), so it is never too high.
  const layout = stackLayout(elements.map((element) => ({ width: element.offsetWidth, height: element.offsetHeight })), preferredRatio);
  const sizes: Array<{ width: number; height: number }> = [];
  try {
    for (const [index, element] of elements.entries()) {
      const skip = SCREEN_CARDS.find((card) => card.key === keys[index])?.skipSelector;
      // What this card leaves out (the chart card's map) leaves its layout too, only while this card is taken.
      const skipped = skip ? Array.from(element.querySelectorAll<HTMLElement>(skip)).filter((node) => node.dataset.captureSkip !== 'true') : [];
      skipped.forEach((node) => { node.dataset.captureSkip = 'true'; });
      const narrow = Boolean(narrowTo && element.offsetWidth > narrowTo && !KEEPS_WIDTH.includes(keys[index]));
      const inlineWidth = element.style.width;
      if (narrow) element.style.width = `${narrowTo}px`;
      let canvas: HTMLCanvasElement;
      try {
        await nextFrame();
        // Charts redraw for their new width on a resize observer.
        if (narrow) await new Promise((resolve) => window.setTimeout(resolve, 250));
        sizes.push({ width: element.offsetWidth, height: element.offsetHeight });
        canvas = await toCanvas(element, {
          pixelRatio: layout.ratio,
          backgroundColor: background,
          filter: (node) => !(node instanceof HTMLElement && (node.dataset.captureSkip === 'true' || (skip ? node.matches(skip) : false) || skipMapNode(node))),
        });
      } catch (error) {
        skipped.forEach((node) => { delete node.dataset.captureSkip; });
        throw error;
      } finally {
        if (narrow) element.style.width = inlineWidth;
      }
      // The map's pixels go in straight from its canvas (see mapCapture.ts), unless this card leaves the map out.
      const cardContext = canvas.getContext('2d');
      const leavesMap = skipped.some((node) => node.querySelector('.g-route-map'));
      skipped.forEach((node) => { delete node.dataset.captureSkip; });
      if (cardContext && !leavesMap) {
        await paintRouteMaps(cardContext, element, layout.ratio, toCanvas);
      }
      const radius = Number.parseFloat(window.getComputedStyle(element).borderTopLeftRadius) || 0;
      cards.push({ canvas, radius: radius * layout.ratio });
    }
  } finally {
    delete document.documentElement.dataset.capturing;
  }
  return { cards, background, ratio: layout.ratio, sizes };
}

export async function captureCards(keys: ScreenCardKey[], title: string, dateText: string): Promise<Blob> {
  const { cards, background, sizes } = await captureCardCanvases(keys);
  const layout = stackLayout(sizes);
  const canvases = cards.map((card) => card.canvas);

  const out = document.createElement('canvas');
  out.width = layout.width;
  out.height = layout.height;
  const context = out.getContext('2d');
  if (!context) throw new Error('no-canvas');
  context.fillStyle = background;
  context.fillRect(0, 0, out.width, out.height);
  const rtl = document.documentElement.dir === 'rtl';
  const font = window.getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
  const { header } = layout;
  context.direction = rtl ? 'rtl' : 'ltr';
  context.textAlign = rtl ? 'right' : 'left';
  context.textBaseline = 'alphabetic';
  const textX = rtl ? header.x + header.width : header.x;
  context.fillStyle = cssVar('--g-text', '#f4f6fb');
  context.font = `700 ${Math.round(19 * layout.ratio)}px ${font}`;
  context.fillText(title, textX, header.y + Math.round(22 * layout.ratio), header.width);
  context.fillStyle = cssVar('--g-muted', '#9aa3b2');
  context.font = `500 ${Math.round(13 * layout.ratio)}px ${font}`;
  context.fillText(dateText, textX, header.y + Math.round(42 * layout.ratio), header.width);
  canvases.forEach((canvas, index) => {
    const item = layout.items[index];
    context.drawImage(canvas, item.x, item.y, item.width, item.height);
  });
  // PNG: it copies to the clipboard and messaging apps keep it as a photo (WebP can turn into a sticker).
  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('no-blob');
  return blob;
}

/** The cards this run's page really shows (an unplanned run has no planned-vs-actual, a treadmill run no map). */
export function availableScreenCards(): ScreenCardKey[] {
  return SCREEN_CARDS.map((card) => card.key).filter((key) => cardElement(key));
}

// The run page registers its title and date line, which head the image.
let heading = { title: '', dateText: '' };

export function setScreenCardsHeading(title: string, dateText: string) {
  heading = { title, dateText };
}

/** Athlete view realm only: lets the coach's window list and capture the cards of the run page shown in the frame. */
export function exposeScreenCards() {
  window.__rcScreenCards = {
    // Nothing until the run page has loaded and named itself, so the coach never sees a half-loaded list.
    available: () => (heading.title ? availableScreenCards() : []),
    capture: (keys) => captureCards(keys, heading.title, heading.dateText),
  };
}
