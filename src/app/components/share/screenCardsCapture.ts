// The capture behind "Cards from the screen": picks the run page's cards out of the live DOM and stacks them,
// under the run's title and date, into one PNG. It reads the globals `document`/`window`, so inside the coach's
// athlete view frame (preview/athleteViewRealm.ts) it captures the athlete's page exactly as the athlete sees it;
// the parent window reaches it there through `__rcScreenCards`.
import { ACTIVITY_ANCHOR_EVENT, ACTIVITY_SECTION_IDS } from '../workouts/activity-anchors';
import { paintRouteMaps, skipMapNode } from './mapCapture';
import { SCREEN_CARDS, stackLayout, type ScreenCardKey } from './screenCards';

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

export async function captureCards(keys: ScreenCardKey[], title: string, dateText: string): Promise<Blob> {
  const { toCanvas } = await import('html-to-image');
  if (keys.includes('segments')) {
    // A folded segments card opens itself on its anchor, so the image shows its rows and not only its title.
    window.dispatchEvent(new CustomEvent(ACTIVITY_ANCHOR_EVENT, { detail: ACTIVITY_SECTION_IDS.segments }));
    await nextFrame();
    await new Promise((resolve) => window.setTimeout(resolve, 160));
  }
  const elements = keys.map(cardElement).filter((element): element is HTMLElement => Boolean(element));
  if (elements.length === 0) throw new Error('no-cards');
  const sizes = elements.map((element) => ({ width: element.offsetWidth, height: element.offsetHeight }));
  const layout = stackLayout(sizes);
  const background = pageBackground();
  const canvases: HTMLCanvasElement[] = [];
  // Sticky headers (the segments columns) go back in place: the copy would keep them stuck mid-card over the rows.
  document.documentElement.dataset.capturing = 'true';
  try {
    for (const [index, element] of elements.entries()) {
      const skip = SCREEN_CARDS.find((card) => card.key === keys[index])?.skipSelector;
      const canvas = await toCanvas(element, {
        pixelRatio: layout.ratio,
        backgroundColor: background,
        filter: (node) => !(node instanceof HTMLElement && (node.dataset.captureSkip === 'true' || (skip ? node.matches(skip) : false) || skipMapNode(node))),
      });
      // The map's pixels go in straight from its canvas (see mapCapture.ts), unless this card leaves the map out.
      const cardContext = canvas.getContext('2d');
      if (cardContext && !(skip && element.querySelector(skip)?.querySelector('.g-route-map'))) {
        await paintRouteMaps(cardContext, element, layout.ratio, toCanvas);
      }
      canvases.push(canvas);
    }
  } finally {
    delete document.documentElement.dataset.capturing;
  }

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
