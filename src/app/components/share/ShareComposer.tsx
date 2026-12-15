import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Copy, Download, ImagePlus, Share2 } from 'lucide-react';
import type { WorkoutDetailsDto, WorkoutStreamDto } from '../../api/contracts';
import { fetchClubBranding, fetchWorkoutStreams } from '../../api/runcompare';
import { useSession } from '../../session-provider';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog';
import { extractRouteSamples } from '../../utils/streamOverlay';
import { t } from '../../i18n/i18n.ts';
import { ChoiceChips } from '../glass';
import { ShareScreenCards } from './ShareScreenCards';
import { DEFAULT_SCREEN_BRAND, SCREEN_BRANDS, type ScreenBrandKind } from './screenBrand';
import { hidesSaveButton, savesThroughShareSheet } from './saveImage';
import { DEFAULT_FRAMING, SHARE_SIZES, type PhotoFraming } from './shareCardModel';
import { ensureShareFonts, loadShareImage, SHARE_GRADIENTS, type ShareBackground, type ShareImage } from './shareCardRender';
import { hasMainCard, shareTitle, type MainSet, type StripBar } from './runSummaryModel';
import {
  carouselImages, contentBox, DEFAULT_SUMMARY_LOOK, drawSummaryImage, paceText, renderSummaryBlob,
  DEFAULT_SUMMARY_BRAND, SUMMARY_BRANDS, SUMMARY_LAYERS, SUMMARY_STAT_KEYS, SUMMARY_STATS_MAX, SUMMARY_STYLES,
  type SummaryBrand, type SummaryCardData, type SummaryImageKind, type SummaryLayer, type SummaryLook, type SummaryStatKey, type SummaryStyle,
} from './summaryCardRender';
import { formatShareDistance as shareKm, formatShareDuration, formatSharePace } from './shareCardModel';

type BgKind = 'night' | 'photo' | 'gradient' | 'transparent';
/**
 * What to share (owner 2026-12-11): the run summary, the main part, a 4:5 carousel, or cards of the run page itself
 * ("from the screen"). The map is a layer of the summary, not a mode of its own (sketch 659upLcN…).
 */
type ShareMode = 'summary' | 'main' | 'carousel' | 'screen';
/** Story 9:16, post 4:5, or a transparent sticker cropped to its content (summary only). */
type ShareFormat = 'story' | 'post' | 'sticker';
type ShareTab = 'bg' | 'layers' | 'stats' | 'style';

/** The run summary card's model, from the run page (one source for the page and the images). */
export type ShareSummary = { strip: ReadonlyArray<StripBar>; main: MainSet | null; route: ReadonlyArray<{ lat: number; lon: number }> };

const BRANDING_REFETCH_MS = 8 * 60 * 1000; // the logo URL is presigned for about 10 minutes
/** The sharer's last layout, so the next run opens the way they shared the last one. One browser only. */
const LOOK_KEY = 'rc-share-look-v1';

const STAT_LABEL: Record<SummaryStatKey, string> = { distance: 'Distance', time: 'Time', pace: 'Avg pace', hr: 'Avg HR', mainPace: 'Main part pace' };
const STYLE_LABEL: Record<SummaryStyle, string> = { card: 'Card style', minimal: 'Minimal', row: 'Row style', big: 'Big number' };
const BRAND_LABEL: Record<SummaryBrand, string> = { disc: 'Brand sticker', crest: 'Brand crest', bib: 'Brand bib', giant: 'Brand giant seal' };
const SCREEN_BRAND_LABEL: Record<ScreenBrandKind, string> = { sheet: 'Screen brand sheet', tab: 'Screen brand tab', signature: 'Screen brand signature' };
const LAYER_LABEL:Record<SummaryLayer, string> = { map: 'Map', card: 'Data card', strip: 'Structure strip', title: 'Workout name' };

function loadLook(): SummaryLook {
  try {
    const raw = JSON.parse(localStorage.getItem(LOOK_KEY) || 'null') as Partial<SummaryLook> | null;
    if (!raw) return DEFAULT_SUMMARY_LOOK;
    const stats = (raw.stats ?? []).filter((key): key is SummaryStatKey => SUMMARY_STAT_KEYS.includes(key as SummaryStatKey)).slice(0, SUMMARY_STATS_MAX);
    return {
      style: SUMMARY_STYLES.includes(raw.style as SummaryStyle) ? raw.style as SummaryStyle : DEFAULT_SUMMARY_LOOK.style,
      // Only known layers: an older saved look still carries `date`, which the summary no longer has.
      layers: Object.fromEntries(SUMMARY_LAYERS.map((layer) => [layer, typeof raw.layers?.[layer] === 'boolean' ? raw.layers[layer] : DEFAULT_SUMMARY_LOOK.layers[layer]])) as SummaryLook['layers'],
      stats: stats.length > 0 ? stats : DEFAULT_SUMMARY_LOOK.stats,
      ink: raw.ink === 'dark' ? 'dark' : 'light',
      brand: SUMMARY_BRANDS.includes(raw.brand as SummaryBrand) ? raw.brand as SummaryBrand : DEFAULT_SUMMARY_BRAND,
      screenBrand: SCREEN_BRANDS.includes(raw.screenBrand as ScreenBrandKind) ? raw.screenBrand as ScreenBrandKind : DEFAULT_SCREEN_BRAND,
      mapPlace: raw.mapPlace === 'behind' ? 'behind' : 'top',
    };
  } catch { return DEFAULT_SUMMARY_LOOK; }
}

interface ShareComposerProps {
  workout: WorkoutDetailsDto;
  athleteEmail: string | null | undefined;
  title: string;
  dateText: string;
  summary?: ShareSummary;
}

/** Header action: opens the share composer sheet. */
export function ShareRunButton({ variant = 'button', ...props }: ShareComposerProps & { variant?: 'button' | 'link' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={variant === 'link' ? 'g-meta-action shrink-0' : 'g-btn g-btn-sm'} onClick={() => setOpen(true)} data-testid="share-run-button">
        <Share2 aria-hidden="true" />
        {t('Share')}
      </button>
      {open ? <ShareComposer {...props} open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** An on/off row of the Layers tab. */
function LayerToggle({ label, on, disabled, onToggle, testId }: { label: string; on: boolean; disabled?: boolean; onToggle: () => void; testId: string }) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onToggle} data-testid={testId}
      className="g-share-toggle flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-[var(--g-hair)] bg-[var(--g-glass-1,rgba(255,255,255,0.05))] px-3 text-start text-sm disabled:opacity-60">
      <span>{label}</span>
      <span aria-hidden="true" className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? 'bg-[var(--g-accent-strong)]' : 'bg-[var(--g-hair)]'}`}>
        <span className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white transition-all ${on ? 'end-[3px]' : 'start-[3px]'}`} />
      </span>
    </button>
  );
}

function ShareComposer({ workout, athleteEmail, title, dateText, summary, open, onOpenChange }: ShareComposerProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [mode, setMode] = useState<ShareMode>('summary');
  const [format, setFormat] = useState<ShareFormat>('story');
  const [look, setLook] = useState<SummaryLook>(loadLook);
  const [tab, setTab] = useState<ShareTab>('bg');
  const [page, setPage] = useState(0);
  const [bgKind, setBgKind] = useState<BgKind>('night');
  const [blobs, setBlobs] = useState<Blob[]>([]);
  const [gradient, setGradient] = useState(0);
  const [image, setImage] = useState<ShareImage | null>(null);
  const [framing, setFraming] = useState<PhotoFraming>(DEFAULT_FRAMING);
  const [stream, setStream] = useState<WorkoutStreamDto | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [stickerAspect, setStickerAspect] = useState(0.75);
  const { authContext } = useSession();
  const sharerName = authContext?.user?.fullName?.trim() || authContext?.user?.displayName?.trim() || '';
  const [brandName, setBrandName] = useState('');
  const [logo, setLogo] = useState<ShareImage | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; pan: PhotoFraming } | null>(null);
  const swipeRef = useRef<number | null>(null);

  useEffect(() => { let alive = true; void ensureShareFonts().then(() => alive && setFontsReady(true)); return () => { alive = false; }; }, []);
  useEffect(() => { try { localStorage.setItem(LOOK_KEY, JSON.stringify(look)); } catch { /* storage blocked: the look is just not remembered */ } }, [look]);

  useEffect(() => {
    if (!athleteEmail || !workout.activityId) return undefined;
    let cancelled = false;
    fetchWorkoutStreams(athleteEmail, workout.activityId).then((next) => { if (!cancelled) setStream(next); }).catch(() => { /* the image still works without a route */ });
    return () => { cancelled = true; };
  }, [athleteEmail, workout.activityId]);

  // Club branding: fetched fresh each time the composer opens and again before the presigned logo URL expires.
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const load = () => {
      fetchClubBranding().then(async (branding) => {
        if (cancelled) return;
        setBrandName(branding.clubName?.trim() || '');
        setLogoFailed(false);
        const url = branding.clubLogoUrl?.trim();
        if (!url) { setLogo(null); return; }
        try {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.src = url;
          await img.decode();
          if (!cancelled) setLogo(img);
        } catch { if (!cancelled) setLogo(null); /* no CORS-safe logo: the club name alone is shown */ }
      }).catch(() => { if (!cancelled) { setBrandName(''); setLogo(null); } });
    };
    load();
    const timer = window.setInterval(load, BRANDING_REFETCH_MS);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [open]);

  const background = useMemo<ShareBackground>(() => {
    if (bgKind === 'photo' && image) return { kind: 'photo', image, framing };
    if (bgKind === 'transparent') return { kind: 'transparent' };
    if (bgKind === 'night') return { kind: 'night' };
    return { kind: 'gradient', index: gradient };
  }, [bgKind, image, framing, gradient]);

  const main = summary?.main ?? null;
  const canMain = hasMainCard(main);
  const images = useMemo<SummaryImageKind[]>(() => (
    mode === 'main' ? [{ kind: 'main' }] : mode === 'carousel' ? carouselImages(main) : [{ kind: 'summary' }]
  ), [mode, main]);
  // A sticker is the summary only; a carousel is a feed post, always 4:5.
  const sticker = mode === 'summary' && format === 'sticker';
  const imageSize = mode === 'carousel' || format === 'post' ? SHARE_SIZES.post : SHARE_SIZES.story;
  const shownPage = Math.min(page, images.length - 1);
  const activeLook = useMemo<SummaryLook>(() => ({ ...look, sticker }), [look, sticker]);

  const summaryData = useMemo<SummaryCardData>(() => {
    const routeSamples = summary?.route?.length ? summary.route : extractRouteSamples(stream, 400);
    const paceValue = formatSharePace(workout.avgPace);
    const mainSub = main
      ? [
        `${shareKm(main.distanceKm).replace(/\.?0+$/, '')} ${t('km')}`,
        `${paceText(main.avgPaceSeconds)} ${t('/km')}`,
      ].join(' · ')
      : '';
    const distance = shareKm(workout.totalDistanceKm);
    const time = formatShareDuration(workout.totalTimeSeconds);
    return {
      title: shareTitle(title, main),
      subtitle: dateText,
      distance: distance || '—',
      values: {
        distance: distance ? { label: t('Distance'), value: distance } : null,
        time: time ? { label: t('Time'), value: time } : null,
        // The whole-run pace as Garmin gives it (avgPace), like the run page; never time / distance.
        pace: paceValue ? { label: t('Avg pace'), value: paceValue } : null,
        hr: workout.avgHr > 0 ? { label: t('Avg HR'), value: String(Math.round(workout.avgHr)) } : null,
        mainPace: main && main.avgPaceSeconds > 0 ? { label: t('Main part pace'), value: paceText(main.avgPaceSeconds) } : null,
      },
      strip: summary?.strip ?? [],
      main,
      mainSub,
      trace: { routeSamples, series: [] },
      brand: { name: brandName || sharerName, logo: logoFailed ? null : logo },
      labels: {
        km: t('km'), time: t('Time'), pace: t('Pace'), hr: t('Heart rate (short)'),
        warmup: t('Warm-up'), cooldown: t('Cool-down'), strides: t('Strides'), mainPart: t('The main part'), reps: t('Reps (count)'), avg: t('Average'), fastest: t('Fastest rep'),
        target: t('Target'), faster: t('faster than target'), slower: t('slower than target'), length: t('Length'),
      },
    };
  }, [workout, title, dateText, main, summary, stream, brandName, sharerName, logo, logoFailed]);
  const available = SUMMARY_STAT_KEYS.filter((key) => summaryData.values[key] != null);

  // Live preview (cheap, synchronous). A sticker is drawn full size off screen and shown cropped, as it is shared.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !fontsReady || mode === 'screen') return;
    const options = { size: imageSize, background, image: images[shownPage], data: summaryData, look: activeLook };
    const cssWidth = canvas.clientWidth || 300;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (sticker) {
      const full = document.createElement('canvas');
      full.width = imageSize.width; full.height = imageSize.height;
      const fctx = full.getContext('2d');
      if (!fctx) return;
      drawSummaryImage(fctx, options);
      const box = contentBox(fctx, full.width, full.height);
      const ratio = Math.min(1, (cssWidth * dpr) / box.w);
      canvas.width = Math.round(box.w * ratio); canvas.height = Math.round(box.h * ratio);
      canvas.getContext('2d')?.drawImage(full, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height);
      setStickerAspect(box.w / box.h);
      return;
    }
    const ratio = Math.min(1, (cssWidth * dpr) / imageSize.width);
    canvas.width = Math.round(imageSize.width * ratio);
    canvas.height = Math.round(imageSize.height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawSummaryImage(ctx, options);
  }, [imageSize, background, fontsReady, open, images, shownPage, summaryData, activeLook, sticker, mode]);

  // Pre-render the PNGs so the Share tap can call navigator.share synchronously (iOS needs the user gesture).
  useEffect(() => {
    if (!fontsReady || mode === 'screen') return undefined;
    setBlobs([]);
    let cancelled = false;
    const timer = window.setTimeout(() => {
      Promise.all(images.map((kind) => renderSummaryBlob({ size: imageSize, background, image: kind, data: summaryData, look: activeLook })))
        .then((next) => { if (!cancelled) setBlobs(next); })
        .catch(() => {
          if (cancelled) return;
          // A logo from another origin without CORS taints the canvas and the export throws: retry with the club name only.
          if (logo && !logoFailed) { setLogoFailed(true); return; }
          setMessage({ kind: 'error', text: t('Could not create the image.') });
        });
    }, 220);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [imageSize, background, fontsReady, logo, logoFailed, mode, images, summaryData, activeLook]);

  const fileName = `run-${(workout.localDate || workout.activityDate || workout.date || 'run').slice(0, 10)}.png`;
  const files = useMemo(() => blobs.map((one, i) => new File([one], blobs.length > 1 ? fileName.replace(/\.png$/, `-${i + 1}.png`) : fileName, { type: 'image/png' })), [blobs, fileName]);
  const file = files[0] ?? null;
  const blob = blobs[0] ?? null;
  const canNativeShare = Boolean(files.length > 0 && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files }));
  const canCopy = blobs.length === 1 && typeof ClipboardItem !== 'undefined' && typeof navigator !== 'undefined' && Boolean(navigator.clipboard?.write);
  const savedText = () => (files.length > 1 ? t('{count} images saved', { count: files.length }) : t('Image saved'));

  const onShare = () => {
    if (!file) return;
    setMessage(null);
    if (canNativeShare) {
      navigator.share({ files, title }).catch((err: unknown) => {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setMessage({ kind: 'error', text: t('Could not share the image. Try saving it instead.') });
      });
      return;
    }
    files.forEach((one) => saveBlob(one, one.name));
    setMessage({ kind: 'ok', text: savedText() });
  };
  const onSave = () => {
    if (!file) return;
    // iPhone: a download opens the file viewer and never reaches Photos; the share sheet holds "Save Image".
    if (savesThroughShareSheet(canNativeShare)) { onShare(); return; }
    files.forEach((one) => saveBlob(one, one.name));
    setMessage({ kind: 'ok', text: savedText() });
  };
  const onCopy = () => {
    if (!blob) return;
    navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      .then(() => setMessage({ kind: 'ok', text: t('Image copied') }))
      .catch(() => setMessage({ kind: 'error', text: t('Could not copy the image.') }));
  };

  const onPickFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    if (!picked.type.startsWith('image/')) { setMessage({ kind: 'error', text: t('Choose an image file.') }); return; }
    try {
      // The photo is drawn on the device only; it is never uploaded.
      const next = await loadShareImage(picked);
      setImage(next); setFraming(DEFAULT_FRAMING); setBgKind('photo'); setMessage(null);
      if (format === 'sticker') setFormat('story');
    } catch {
      setMessage({ kind: 'error', text: t('Could not open this photo.') });
    }
  };

  const pageCount = mode === 'carousel' ? images.length : 1;
  const step = useCallback((delta: number) => setPage((v) => (v + delta + pageCount) % pageCount), [pageCount]);
  const chooseMode = (next: ShareMode) => {
    setMode(next); setPage(0); setMessage(null);
    if (next !== 'summary' && format === 'sticker') setFormat('story');
    if (next !== 'summary' && (tab === 'layers' || tab === 'stats')) setTab('bg');
  };
  const toggleLayer = (layer: SummaryLayer) => setLook((current) => {
    const layers = { ...current.layers, [layer]: !current.layers[layer] };
    // The image always holds something: the map and the card are never both off.
    if (!layers.map && !layers.card) return current;
    return { ...current, layers };
  });
  const toggleStat = (key: SummaryStatKey) => setLook((current) => {
    if (current.stats.includes(key)) return current.stats.length > 1 ? { ...current, stats: current.stats.filter((one) => one !== key) } : current;
    return current.stats.length >= SUMMARY_STATS_MAX ? current : { ...current, stats: [...current.stats, key] };
  });

  // Photo: drag pans. Carousel: a horizontal swipe changes the image.
  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (bgKind === 'photo' && !sticker) dragRef.current = { x: e.clientX, y: e.clientY, pan: framing };
    else swipeRef.current = e.clientX;
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || bgKind !== 'photo' || !image) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const full = Math.max(imageSize.width / rect.width, 1);
    const cover = Math.max(imageSize.width / image.width, imageSize.height / image.height) * framing.zoom;
    const overflowX = Math.max(image.width * cover - imageSize.width, 1);
    const overflowY = Math.max(image.height * cover - imageSize.height, 1);
    const dx = (e.clientX - drag.x) * full; const dy = (e.clientY - drag.y) * full;
    setFraming({ ...drag.pan, panX: Math.max(-1, Math.min(1, drag.pan.panX + (dx / overflowX) * 2)), panY: Math.max(-1, Math.min(1, drag.pan.panY + (dy / overflowY) * 2)) });
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    dragRef.current = null;
    const start = swipeRef.current; swipeRef.current = null;
    if (start !== null && pageCount > 1 && Math.abs(e.clientX - start) > 40) step(e.clientX < start ? 1 : -1);
  };

  const aspect = sticker ? stickerAspect : imageSize.width / imageSize.height;
  const modeOptions: Array<{ value: ShareMode; label: string }> = [
    { value: 'summary', label: t('Summary') },
    ...(canMain ? [{ value: 'main' as const, label: t('The main part') }] : []),
    ...(canMain ? [{ value: 'carousel' as const, label: t('Carousel') }] : []),
    { value: 'screen', label: t('From the screen') },
  ];
  const tabs: Array<{ value: ShareTab; label: string }> = [
    { value: 'bg', label: t('Background') },
    ...(mode === 'summary' ? [{ value: 'layers' as const, label: t('Layers') }, { value: 'stats' as const, label: t('Numbers') }] : []),
    { value: 'style', label: t('Style') },
  ];
  const swatch = 'h-11 w-11 shrink-0 rounded-full border-2 transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';
  // Phone: one tab at a time under the preview. Desktop: every group open in the side column.
  const paneClass = (value: ShareTab) => `${tab === value ? 'flex' : 'hidden'} lg:flex min-w-0 flex-col gap-2`;
  const paneTitle = (label: string) => <h3 className="m-0 hidden t-small font-semibold text-g-muted lg:block">{label}</h3>;
  const transparentBg = sticker || bgKind === 'transparent';
  // Four ways to carry the club on the image; the sharer picks, for everything shared (owner 2026-12-15).
  const brandPicker = (
    <div className="flex min-w-0 flex-col gap-2" data-testid="share-brand">
      <h3 className="m-0 t-small font-semibold text-g-muted">{t('Branding')}</h3>
      <ChoiceChips ariaLabel={t('Branding')} value={look.brand ?? DEFAULT_SUMMARY_BRAND} onChange={(brand) => setLook((current) => ({ ...current, brand }))}
        options={SUMMARY_BRANDS.map((brand) => ({ value: brand, label: t(BRAND_LABEL[brand]) }))} />
    </div>
  );
  // The cards from the screen have their own three brandings (owner 2026-12-15: the summary's four do not suit them).
  const screenBrandPicker = (
    <div className="flex min-w-0 flex-col gap-2" data-testid="share-screen-brand">
      <h3 className="m-0 t-small font-semibold text-g-muted">{t('Branding')}</h3>
      <ChoiceChips ariaLabel={t('Branding')} value={look.screenBrand ?? DEFAULT_SCREEN_BRAND} onChange={(screenBrand) => setLook((current) => ({ ...current, screenBrand }))}
        options={SCREEN_BRANDS.map((kind) => ({ value: kind, label: t(SCREEN_BRAND_LABEL[kind]) }))} />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-1rem)] gap-3 overflow-y-auto p-4 sm:max-w-md lg:max-w-4xl" data-testid="share-composer">
        {/* The close button sits in the title row (it overlapped the first chip row, owner 2026-12-11). */}
        <DialogTitle className="flex min-h-11 items-center pe-12">{t('Share run')}</DialogTitle>
        <DialogDescription className="sr-only">{t('Create an image of your run to share')}</DialogDescription>

        <ChoiceChips ariaLabel={t('What to share')} value={mode} onChange={chooseMode} options={modeOptions} className="g-share-modes flex-nowrap overflow-x-auto [&_.g-choice]:shrink-0 [&_.g-choice]:whitespace-nowrap" />

        {mode === 'screen' ? (
          <ShareScreenCards
            title={title}
            dateText={dateText}
            fileBase={fileName.replace(/\.png$/, '')}
            onSaved={(text) => setMessage({ kind: 'ok', text })}
            onError={(text) => setMessage({ kind: 'error', text })}
            brand={{ kind: look.screenBrand ?? DEFAULT_SCREEN_BRAND, club: summaryData.brand }}
            brandPicker={screenBrandPicker}
          />
        ) : (
        <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start lg:gap-6">
          <div className="flex min-w-0 flex-col gap-2 lg:sticky lg:top-0 lg:order-2" data-testid="share-preview-column">
            <div className="flex items-center justify-center gap-2">
              {pageCount > 1 ? <button type="button" className="g-btn g-btn-sm" aria-label={t('Previous image')} onClick={() => step(-1)}><ChevronRight aria-hidden="true" /></button> : null}
              <div className="relative min-w-0 flex-1" style={{ maxWidth: `min(100%, calc(42dvh * ${aspect}))` }}>
                <canvas
                  ref={canvasRef}
                  role="img"
                  aria-label={t('Share preview')}
                  className="block w-full rounded-xl"
                  style={{ aspectRatio: String(aspect), touchAction: bgKind === 'photo' && !sticker ? 'none' : 'pan-y', backgroundImage: transparentBg ? 'repeating-conic-gradient(#8884 0% 25%, #fff2 0% 50%)' : undefined, backgroundSize: '20px 20px', backgroundColor: transparentBg ? '#444' : '#111' }}
                  onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
                  data-testid="share-canvas"
                />
              </div>
              {pageCount > 1 ? <button type="button" className="g-btn g-btn-sm" aria-label={t('Next image')} onClick={() => step(1)}><ChevronLeft aria-hidden="true" /></button> : null}
            </div>
            {pageCount > 1 ? (
              <div className="flex justify-center gap-1.5" role="group" aria-label={t('Images')} data-testid="share-pages">
                {Array.from({ length: pageCount }, (_, i) => (
                  <button key={i} type="button" aria-label={t('Image {n} of {total}', { n: i + 1, total: pageCount })} aria-pressed={shownPage === i} onClick={() => setPage(i)} className="flex h-6 w-6 items-center justify-center">
                    <span className={`block h-2 rounded-full transition-all ${shownPage === i ? 'w-5 bg-[var(--g-accent-strong)]' : 'w-2 bg-[var(--g-hair)]'}`} />
                  </button>
                ))}
              </div>
            ) : null}
            {bgKind === 'photo' && image && !sticker ? (
              <>
                <label className="flex items-center gap-3 text-sm">
                  <span className="shrink-0">{t('Zoom')}</span>
                  <input type="range" min={1} max={3} step={0.05} value={framing.zoom} onChange={(e) => setFraming((f) => ({ ...f, zoom: Number(e.target.value) }))} className="min-w-0 flex-1" aria-describedby="share-drag-hint" />
                </label>
                <p id="share-drag-hint" className="m-0 text-center text-xs text-g-muted">{t('Drag the photo to reposition it')}</p>
              </>
            ) : null}
          </div>

          <div className="flex min-w-0 flex-col gap-3 lg:order-1" data-testid="share-controls">
            <div role="tablist" aria-label={t('Share options')} className="flex gap-1 rounded-xl border border-[var(--g-hair)] p-1 lg:hidden" data-testid="share-tabs">
              {tabs.map((one) => (
                <button key={one.value} type="button" role="tab" aria-selected={tab === one.value} onClick={() => setTab(one.value)}
                  className={`min-h-10 flex-1 rounded-lg text-sm ${tab === one.value ? 'bg-[var(--g-hair)] text-g-text' : 'text-g-muted'}`} data-testid={`share-tab-${one.value}`}>{one.label}</button>
              ))}
            </div>

            <div className={paneClass('bg')} data-testid="share-pane-bg">
              {paneTitle(t('Background'))}
              {sticker ? <p className="m-0 t-small text-g-muted" data-testid="share-sticker-note">{t('Sticker: transparent, cropped to its content')}</p> : (
                <div role="group" aria-label={t('Background')} className="flex items-center gap-2 overflow-x-auto py-1">
                  <button type="button" className={`${swatch} flex items-center justify-center border-[var(--g-hair)] ${bgKind === 'photo' ? 'ring-2 ring-[var(--g-accent-strong)]' : ''}`} aria-label={image ? t('Change photo') : t('Choose a photo')} title={image ? t('Change photo') : t('Choose a photo')} onClick={() => fileRef.current?.click()} data-testid="share-bg-photo">
                    <ImagePlus aria-hidden="true" className="h-5 w-5" />
                  </button>
                  <input ref={fileRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onPickFile} data-testid="share-photo-input" />
                  <button type="button" aria-label={t('Night background')} title={t('Night background')} aria-pressed={bgKind === 'night'} onClick={() => setBgKind('night')} className={`${swatch} ${bgKind === 'night' ? 'border-[var(--g-accent-strong)] scale-110' : 'border-[var(--g-hair)]'}`} style={{ background: 'radial-gradient(circle at 85% 10%, rgba(185,148,245,0.7), transparent 60%), radial-gradient(circle at 10% 95%, rgba(242,201,138,0.5), transparent 55%), #14111b' }} data-testid="share-bg-night" />
                  {SHARE_GRADIENTS.map((g, i) => (
                    <button key={g.id} type="button" aria-label={t('Gradient background {n}', { n: i + 1 })} aria-pressed={bgKind === 'gradient' && gradient === i} onClick={() => { setGradient(i); setBgKind('gradient'); }} className={`${swatch} ${bgKind === 'gradient' && gradient === i ? 'border-[var(--g-accent-strong)] scale-110' : 'border-transparent'}`} style={{ background: `linear-gradient(135deg, ${g.stops[0]}, ${g.stops[1]} 50%, ${g.stops[2]})` }} />
                  ))}
                  <button type="button" aria-label={t('Transparent sticker for stories')} title={t('Transparent sticker')} aria-pressed={bgKind === 'transparent'} onClick={() => setBgKind('transparent')} className={`${swatch} ${bgKind === 'transparent' ? 'border-[var(--g-accent-strong)] scale-110' : 'border-[var(--g-hair)]'}`} style={{ backgroundImage: 'repeating-conic-gradient(#999 0% 25%, #eee 0% 50%)', backgroundSize: '12px 12px' }} />
                </div>
              )}
              <ChoiceChips ariaLabel={t('Text color')} value={look.ink} onChange={(ink) => setLook((current) => ({ ...current, ink }))}
                options={[{ value: 'light', label: t('White text') }, { value: 'dark', label: t('Dark text') }]} />
            </div>

            {mode === 'summary' ? (
              <div className={paneClass('layers')} data-testid="share-pane-layers">
                {paneTitle(t('Layers'))}
                {SUMMARY_LAYERS.map((layer) => {
                  const inCard = layer === 'strip' || layer === 'title';
                  const lastOne = (layer === 'map' && !look.layers.card) || (layer === 'card' && !look.layers.map);
                  return (
                    <Fragment key={layer}>
                      <LayerToggle label={t(LAYER_LABEL[layer])} on={look.layers[layer]} testId={`share-layer-${layer}`}
                        disabled={(inCard && !look.layers.card) || (lastOne && look.layers[layer])} onToggle={() => toggleLayer(layer)} />
                      {/* The map above the numbers, or across the whole image behind them (owner 2026-12-11). */}
                      {layer === 'map' && look.layers.map && look.layers.card ? (
                        <ChoiceChips ariaLabel={t('Map position')} value={look.mapPlace ?? 'top'} onChange={(mapPlace) => setLook((current) => ({ ...current, mapPlace }))}
                          options={[{ value: 'top', label: t('Map above the numbers') }, { value: 'behind', label: t('Map behind the numbers') }]}
                          className="flex-nowrap [&_.g-choice]:shrink-0 [&_.g-choice]:whitespace-nowrap" />
                      ) : null}
                    </Fragment>
                  );
                })}
              </div>
            ) : null}

            {mode === 'summary' ? (
              <div className={paneClass('stats')} data-testid="share-pane-stats">
                {paneTitle(t('Numbers'))}
                <p className="m-0 t-small text-g-muted">{t('Up to {count} numbers', { count: SUMMARY_STATS_MAX })}</p>
                <div role="group" aria-label={t('Numbers')} className="flex flex-wrap gap-2">
                  {available.map((key) => {
                    const on = look.stats.includes(key);
                    return (
                      <button key={key} type="button" aria-pressed={on} onClick={() => toggleStat(key)} disabled={!on && look.stats.length >= SUMMARY_STATS_MAX}
                        className={`g-btn g-btn-sm ${on ? 'g-btn-accent' : ''}`} data-testid={`share-stat-${key}`}>{t(STAT_LABEL[key])}</button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className={paneClass('style')} data-testid="share-pane-style">
              {mode === 'summary' ? (
                <>
                  {paneTitle(t('Style'))}
                  <ChoiceChips ariaLabel={t('Style')} value={look.style} onChange={(style) => setLook((current) => ({ ...current, style }))}
                    options={SUMMARY_STYLES.map((style) => ({ value: style, label: t(STYLE_LABEL[style]) }))} />
                </>
              ) : null}
              {brandPicker}
              {paneTitle(t('Format'))}
              {mode === 'carousel' ? (
                <p className="m-0 t-small text-g-muted" data-testid="share-carousel-note">{t('{count} images · post 4:5', { count: images.length })}</p>
              ) : (
                <ChoiceChips ariaLabel={t('Format')} value={format} onChange={setFormat}
                  options={[
                    { value: 'story' as const, label: t('Story 9:16') },
                    { value: 'post' as const, label: t('Post 4:5') },
                    ...(mode === 'summary' ? [{ value: 'sticker' as const, label: t('Sticker') }] : []),
                  ]} />
              )}
            </div>

            <div className="flex flex-wrap gap-2 border-t border-[var(--g-hair)] pt-3">
              <button type="button" className="g-btn g-btn-accent min-w-0 flex-1" disabled={!file} onClick={onShare} data-testid="share-submit">
                <Share2 aria-hidden="true" />
                {file ? t('Share') : t('Preparing image...')}
              </button>
              {hidesSaveButton() ? null : <button type="button" className="g-btn" disabled={!file} onClick={onSave} aria-label={t('Save image')} title={t('Save image')}><Download aria-hidden="true" /></button>}
              {canCopy ? <button type="button" className="g-btn" disabled={!blob} onClick={onCopy} aria-label={t('Copy image')} title={t('Copy image')}><Copy aria-hidden="true" /></button> : null}
            </div>
          </div>
        </div>
        )}
        <p role="status" aria-live="polite" className={`m-0 min-h-5 text-center text-sm ${message?.kind === 'error' ? 'text-red-500' : 'text-g-muted'}`}>{message?.text ?? ''}</p>
      </DialogContent>
    </Dialog>
  );
}
