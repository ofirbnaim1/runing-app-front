// Route maps in the athlete's "cards from the screen" image. html-to-image copies the map's WebGL canvas into the
// SVG it renders as one big data-URL image, and iOS Safari paints that SVG before the image decodes: the map came
// out empty, with only MapLibre's zoom/compass/relief/fullscreen buttons on it. So the DOM pass leaves the map
// pixels, its buttons and its overlays out (skipMapNode), and paintRouteMaps then draws the pixels straight from
// the map canvas (preserveDrawingBuffer keeps them readable), clipped to the map's rounded frame, puts the pace
// legend and the start/finish markers back on top, and writes the map credit small in the corner.

type CaptureToCanvas = (node: HTMLElement, options: { pixelRatio: number; style?: Partial<CSSStyleDeclaration> }) => Promise<HTMLCanvasElement>;
type Matchable = { matches?: (selector: string) => boolean };

const MAP_FRAME = '.g-route-map';
const MAP_CANVAS = 'canvas.maplibregl-canvas';
/** MapLibre's buttons and its attribution: chrome, not part of the picture. */
const MAP_CHROME = '.maplibregl-control-container';
const MAP_OVERLAYS = '.g-map-legend, .maplibregl-marker';
const DEFAULT_CREDIT = '© OpenStreetMap';

/** Left out of the DOM pass: paintRouteMaps draws these itself (the controls not at all). */
export function skipMapNode(node: unknown): boolean {
  const matches = (node as Matchable | null)?.matches;
  if (typeof matches !== 'function') return false;
  const element = node as Required<Matchable>;
  return element.matches(MAP_CANVAS) || element.matches(MAP_CHROME) || element.matches(MAP_OVERLAYS);
}

/** The credit line under the picture: MapLibre's attribution text on one line, or the OpenStreetMap credit. */
export function mapCreditText(attribution: string | null | undefined): string {
  const text = (attribution ?? '').replace(/\s+/g, ' ').trim();
  return text || DEFAULT_CREDIT;
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

/** Draws every route map inside root onto context, where root's top-left is (0, 0) and one CSS pixel is ratio. */
export async function paintRouteMaps(context: CanvasRenderingContext2D, root: HTMLElement, ratio: number, toCanvas: CaptureToCanvas): Promise<void> {
  const origin = root.getBoundingClientRect();
  const box = (rect: DOMRect) => ({
    x: (rect.left - origin.left) * ratio,
    y: (rect.top - origin.top) * ratio,
    width: rect.width * ratio,
    height: rect.height * ratio,
  });

  for (const frame of Array.from(root.querySelectorAll<HTMLElement>(MAP_FRAME))) {
    const canvas = frame.querySelector<HTMLCanvasElement>(MAP_CANVAS);
    const outer = frame.getBoundingClientRect();
    if (!canvas || outer.width === 0 || outer.height === 0 || frame.closest('[data-capture-skip="true"]')) continue;

    const style = window.getComputedStyle(frame);
    const border = (parseFloat(style.borderTopWidth) || 0) * ratio;
    const radius = (parseFloat(style.borderTopLeftRadius) || 0) * ratio;
    const inner = box(outer);
    context.save();
    roundedRect(context, inner.x + border, inner.y + border, inner.width - border * 2, inner.height - border * 2, radius - border);
    context.clip();

    const pixels = box(canvas.getBoundingClientRect());
    try {
      context.drawImage(canvas, pixels.x, pixels.y, pixels.width, pixels.height);
    } catch {
      // A lost WebGL context: the frame keeps its plain night background.
    }

    // The legend sits on the shell, the markers inside the map; each is small, so the DOM pass draws it reliably.
    const shell = frame.parentElement ?? frame;
    for (const overlay of Array.from(shell.querySelectorAll<HTMLElement>(MAP_OVERLAYS))) {
      const rect = overlay.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0 || overlay.dataset.captureSkip === 'true') continue;
      try {
        // The legend is placed with top/left and MapLibre's markers with a transform: the copy drops both and is
        // drawn at the measured spot instead.
        const image = await toCanvas(overlay, {
          pixelRatio: ratio,
          style: { position: 'static', top: 'auto', left: 'auto', right: 'auto', bottom: 'auto', transform: 'none', margin: '0' },
        });
        const at = box(rect);
        context.drawImage(image, at.x, at.y, at.width, at.height);
      } catch {
        // One overlay that fails to copy is left out, not the whole image.
      }
    }

    // The credit: small, on a dark pill like the legend's, in the bottom corner where MapLibre keeps it.
    const credit = mapCreditText(frame.querySelector('.maplibregl-ctrl-attrib-inner')?.textContent);
    const font = window.getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
    context.font = `500 ${7 * ratio}px ${font}`;
    context.direction = 'ltr';
    context.textAlign = 'right';
    context.textBaseline = 'middle';
    const textWidth = Math.min(context.measureText(credit).width, inner.width * 0.8);
    const pad = 5 * ratio;
    const pillHeight = 13 * ratio;
    const right = inner.x + inner.width - border - 6 * ratio;
    const top = inner.y + inner.height - border - 6 * ratio - pillHeight;
    context.fillStyle = 'rgba(20, 18, 26, 0.62)';
    roundedRect(context, right - textWidth - pad * 2, top, textWidth + pad * 2, pillHeight, pillHeight / 2);
    context.fill();
    context.fillStyle = 'rgba(244, 246, 251, 0.7)';
    context.fillText(credit, right - pad, top + pillHeight / 2, inner.width * 0.8);
    context.restore();
  }
}
