// "Cards from the screen" (athlete share): the athlete picks cards of their own run page — map, planned vs
// actual, the pace/HR chart, segments, zones, or the whole page — and gets them as one image, stacked under the
// run's title, exactly as they look on screen.
import { useEffect, useMemo, useState } from 'react';
import { Copy, Download, Images, Share2 } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { ACTIVITY_ANCHOR_EVENT, ACTIVITY_SECTION_IDS } from '../workouts/activity-anchors';
import { paintRouteMaps, skipMapNode } from './mapCapture';
import { SCREEN_CARDS, orderedScreenCards, stackLayout, toggleScreenCard, type ScreenCardKey } from './screenCards';

type Props = {
  title: string;
  dateText: string;
  fileBase: string;
  onSaved: (text: string) => void;
  onError: (text: string) => void;
};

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

async function captureCards(keys: ScreenCardKey[], title: string, dateText: string): Promise<Blob> {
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

export function ShareScreenCards({ title, dateText, fileBase, onSaved, onError }: Props) {
  // The cards this run's page really shows (an unplanned run has no planned-vs-actual, a treadmill run no map).
  // Read after mount, so the page under the dialog is in the DOM.
  const [available, setAvailable] = useState<ScreenCardKey[]>([]);
  const [selected, setSelected] = useState<ScreenCardKey[]>([]);
  useEffect(() => {
    const found = SCREEN_CARDS.map((card) => card.key).filter((key) => cardElement(key));
    setAvailable(found);
    const first = (['planned', 'chart', 'page'] as const).find((key) => found.includes(key));
    setSelected(first ? [first] : []);
  }, []);
  const [busy, setBusy] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const previewUrl = useMemo(() => (blob ? URL.createObjectURL(blob) : ''), [blob]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const picked = orderedScreenCards(selected, available);
  const fileName = `${fileBase}-cards.png`;
  const file = useMemo(() => (blob ? new File([blob], fileName, { type: 'image/png' }) : null), [blob, fileName]);
  const canNativeShare = Boolean(file && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }));
  const canCopy = typeof ClipboardItem !== 'undefined' && typeof navigator !== 'undefined' && Boolean(navigator.clipboard?.write);

  const toggle = (key: ScreenCardKey) => {
    setBlob(null);
    setSelected((current) => toggleScreenCard(current, key));
  };

  const create = async () => {
    if (picked.length === 0 || busy) return;
    setBusy(true);
    try {
      setBlob(await captureCards(picked, title, dateText));
    } catch {
      onError(t('Could not capture the cards. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (!file) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    onSaved(t('Image saved'));
  };
  const share = () => {
    if (!file) return;
    if (!canNativeShare) { save(); return; }
    navigator.share({ files: [file], title }).catch((err: unknown) => {
      if ((err as { name?: string })?.name === 'AbortError') return;
      onError(t('Could not share the image. Try saving it instead.'));
    });
  };
  const copy = () => {
    if (!blob) return;
    navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      .then(() => onSaved(t('Image copied')))
      .catch(() => onError(t('Could not copy the image.')));
  };

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="share-screen-cards">
      <p className="m-0 text-sm text-g-muted">{t('Choose the cards to share. They come out as one image, as they look on your screen.')}</p>
      <div role="group" aria-label={t('Cards from the screen')} className="flex flex-wrap gap-2">
        {SCREEN_CARDS.filter((card) => available.includes(card.key)).map((card) => (
          <button
            key={card.key}
            type="button"
            className="g-chip g-filter-chip"
            aria-pressed={selected.includes(card.key)}
            onClick={() => toggle(card.key)}
            data-testid={`share-card-${card.key}`}
          >
            {t(card.label)}
          </button>
        ))}
      </div>

      {previewUrl ? (
        <div className="flex min-w-0 justify-center">
          <img src={previewUrl} alt={t('Share preview')} className="block max-h-[46dvh] max-w-full rounded-xl object-contain" data-testid="share-cards-preview" />
        </div>
      ) : null}

      {blob ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="g-btn g-btn-accent min-w-0 flex-1" onClick={share} data-testid="share-cards-submit">
            <Share2 aria-hidden="true" />
            {t('Share')}
          </button>
          <button type="button" className="g-btn" onClick={save} aria-label={t('Save image')} title={t('Save image')}><Download aria-hidden="true" /></button>
          {canCopy ? <button type="button" className="g-btn" onClick={copy} aria-label={t('Copy image')} title={t('Copy image')}><Copy aria-hidden="true" /></button> : null}
        </div>
      ) : (
        <button type="button" className="g-btn g-btn-accent" disabled={picked.length === 0 || busy} onClick={() => void create()} data-testid="share-cards-create">
          <Images aria-hidden="true" />
          {busy ? t('Preparing image...') : t('Create image')}
        </button>
      )}
    </div>
  );
}
