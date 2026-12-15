// "Cards from the screen" (athlete share): the athlete picks cards of their own run page — map, planned vs
// actual, the pace/HR chart, segments, zones, or the whole page — and gets them as one image, stacked under the
// run's title, exactly as they look on screen. The coach gets the same picker over the athlete's run page, from
// the conversation (see workouts/AthleteScreenCapture.tsx), with "Attach to message" first.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Copy, Download, Images, Paperclip, Share2 } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { hidesSaveButton, savesThroughShareSheet } from './saveImage';
import { SCREEN_CARDS, orderedScreenCards, toggleScreenCard, type ScreenCardKey } from './screenCards';
import { availableScreenCards, captureCardCanvases, captureCards, setScreenCardsHeading, type CapturedCards, type ScreenCardsSource } from './screenCardsCapture';
import { renderScreenShare, type ScreenBrand } from './screenBrand';
import { ensureShareFonts } from './shareCardRender';

/** The athlete's cards are taken at three device pixels per CSS pixel: the frame lays them 960 wide. */
export const SCREEN_SHARE_RATIO = 3;
/** A wider card (the desktop's) is taken at a phone width, so its text reads in the image. */
export const SCREEN_SHARE_CARD_WIDTH = 600;

type Props = {
  title: string;
  dateText: string;
  fileBase: string;
  onSaved: (text: string) => void;
  onError: (text: string) => void;
  /** Cards of another page (the athlete's, in the coach's view frame); this page by default. */
  source?: ScreenCardsSource;
  /** The coach's conversation: "Attach to message" leads, Share/Save/Copy stay beside it. */
  onAttach?: (blob: Blob) => void;
  /** The athlete's share: the cards framed on the night background with the club's branding the sharer picked. */
  brand?: ScreenBrand;
  /** The branding chips, shown under the cards' chips. */
  brandPicker?: ReactNode;
};

/** Rendered by the run page: names the image's title and date line (the coach's capture reads them in the frame). */
export function ScreenCardsHeading({ title, dateText }: { title: string; dateText: string }) {
  useEffect(() => {
    setScreenCardsHeading(title, dateText);
    return () => setScreenCardsHeading('', '');
  }, [dateText, title]);
  return null;
}

export function ShareScreenCards({ title, dateText, fileBase, onSaved, onError, source, onAttach, brand, brandPicker }: Props) {
  // The cards this run's page really shows (an unplanned run has no planned-vs-actual, a treadmill run no map).
  // Read after mount, so the page under the dialog is in the DOM.
  const [available, setAvailable] = useState<ScreenCardKey[]>([]);
  const [selected, setSelected] = useState<ScreenCardKey[]>([]);
  useEffect(() => {
    const found = source ? source.available() : availableScreenCards();
    setAvailable(found);
    const first = (['planned', 'chart', 'page'] as const).find((key) => found.includes(key));
    setSelected(first ? [first] : []);
    // Read once: the source is fixed for as long as the picker is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [busy, setBusy] = useState(false);
  // The athlete's cards as taken (framed again whenever the branding changes), or the coach's plain stack.
  const [captured, setCaptured] = useState<CapturedCards | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const brandKind = brand?.kind;
  const club = brand?.club;
  useEffect(() => {
    if (!captured || !brandKind || !club) return undefined;
    let live = true;
    const cards = captured.cards.map((card) => ({ image: card.canvas, radius: card.radius }));
    ensureShareFonts()
      .then(() => renderScreenShare(cards, { title, dateText, brand: { kind: brandKind, club } }))
      .then((out) => { if (live) setBlob(out); })
      .catch(() => { if (live) onError(t('Could not capture the cards. Try again.')); });
    return () => { live = false; };
    // onError is the composer's message setter; a new function each render must not redraw the image.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [captured, brandKind, club, title, dateText]);
  const previewUrl = useMemo(() => (blob ? URL.createObjectURL(blob) : ''), [blob]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const picked = orderedScreenCards(selected, available);
  const fileName = `${fileBase}-cards.png`;
  const file = useMemo(() => (blob ? new File([blob], fileName, { type: 'image/png' }) : null), [blob, fileName]);
  const canNativeShare = Boolean(file && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }));
  const canCopy = typeof ClipboardItem !== 'undefined' && typeof navigator !== 'undefined' && Boolean(navigator.clipboard?.write);

  const toggle = (key: ScreenCardKey) => {
    setCaptured(null);
    setBlob(null);
    setSelected((current) => toggleScreenCard(current, key));
  };

  const create = async () => {
    if (picked.length === 0 || busy) return;
    setBusy(true);
    try {
      if (source) setBlob(await source.capture(picked));
      else if (brand) setCaptured(await captureCardCanvases(picked, SCREEN_SHARE_RATIO, SCREEN_SHARE_CARD_WIDTH));
      else setBlob(await captureCards(picked, title, dateText));
    } catch {
      onError(t('Could not capture the cards. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (!file) return;
    // iPhone: a download opens the file viewer and never reaches Photos; the share sheet holds "Save Image".
    if (savesThroughShareSheet(canNativeShare)) { share(); return; }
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
      <p className="m-0 text-sm text-g-muted">{onAttach
        ? t("Choose cards from the athlete's run page. They come out as one image, exactly as the athlete sees them.")
        : t('Choose the cards to share. They come out as one image, as they look on your screen.')}</p>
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

      {brandPicker}

      {previewUrl ? (
        <div className="flex min-w-0 justify-center">
          <img src={previewUrl} alt={t('Share preview')} className="block max-h-[46dvh] max-w-full rounded-xl object-contain" data-testid="share-cards-preview" />
        </div>
      ) : null}

      {blob && onAttach ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="g-btn g-btn-accent min-w-0 flex-1" onClick={() => onAttach(blob)} data-testid="share-cards-attach">
            <Paperclip aria-hidden="true" />
            {t('Attach to message')}
          </button>
          <button type="button" className="g-btn" onClick={share} aria-label={t('Share')} title={t('Share')} data-testid="share-cards-submit"><Share2 aria-hidden="true" /></button>
          {hidesSaveButton() ? null : <button type="button" className="g-btn" onClick={save} aria-label={t('Save image')} title={t('Save image')}><Download aria-hidden="true" /></button>}
          {canCopy ? <button type="button" className="g-btn" onClick={copy} aria-label={t('Copy image')} title={t('Copy image')}><Copy aria-hidden="true" /></button> : null}
        </div>
      ) : blob ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="g-btn g-btn-accent min-w-0 flex-1" onClick={share} data-testid="share-cards-submit">
            <Share2 aria-hidden="true" />
            {t('Share')}
          </button>
          {hidesSaveButton() ? null : <button type="button" className="g-btn" onClick={save} aria-label={t('Save image')} title={t('Save image')}><Download aria-hidden="true" /></button>}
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
