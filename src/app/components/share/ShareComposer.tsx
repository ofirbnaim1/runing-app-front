import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { BarChart3, ChevronLeft, ChevronRight, Copy, Download, ImagePlus, Share2 } from 'lucide-react';
import type { WorkoutDetailsDto, WorkoutStreamDto } from '../../api/contracts';
import { fetchClubBranding, fetchWorkoutStreams } from '../../api/runcompare';
import { getAthletePlannedWorkoutDetail } from '../../api/coach';
import { useSession } from '../../session-provider';
import { buildWorkoutStructureSegments, condenseStructureSegments } from '../planning/workout-structure';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog';
import { extractRouteSamples } from '../../utils/streamOverlay';
import { t } from '../../i18n/i18n.ts';
import { ChoiceChips } from '../glass';
import { ShareScreenCards } from './ShareScreenCards';
import {
  buildShareStats, DEFAULT_FRAMING, elevationGain, mainSetOf, resolveShareSize, SHARE_SIZES,
  type PhotoFraming, type ShareSizeId,
} from './shareCardModel';
import {
  drawShareCard, ensureShareFonts, loadShareImage, renderShareBlob, SHARE_GRADIENTS, SHARE_TEMPLATE_COUNT,
  type ShareBackground, type ShareCardData, type ShareImage,
} from './shareCardRender';

type BgKind = 'photo' | 'gradient' | 'structure' | 'transparent';
/** card: the designed run card. screen: cards of the run page itself, as they look on screen. */
type ShareMode = 'card' | 'screen';

const BRANDING_REFETCH_MS = 8 * 60 * 1000; // the logo URL is presigned for about 10 minutes

interface ShareComposerProps {
  workout: WorkoutDetailsDto;
  athleteEmail: string | null | undefined;
  title: string;
  dateText: string;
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

function ShareComposer({ workout, athleteEmail, title, dateText, open, onOpenChange }: ShareComposerProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [mode, setMode] = useState<ShareMode>('card');
  const [sizeId, setSizeId] = useState<ShareSizeId>('story');
  const [template, setTemplate] = useState(0);
  const [bgKind, setBgKind] = useState<BgKind>('gradient');
  const [gradient, setGradient] = useState(0);
  const [image, setImage] = useState<ShareImage | null>(null);
  const [framing, setFraming] = useState<PhotoFraming>(DEFAULT_FRAMING);
  const [stream, setStream] = useState<WorkoutStreamDto | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const { authContext } = useSession();
  const clubId = authContext?.activeClub?.clubId?.trim() || authContext?.club?.clubId?.trim() || '';
  const sharerName = authContext?.user?.fullName?.trim() || authContext?.user?.displayName?.trim() || '';
  const [brandName, setBrandName] = useState('');
  const [logo, setLogo] = useState<ShareImage | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [structureBars, setStructureBars] = useState<Array<{ kind: 'easy' | 'work' | 'recovery'; weight: number }>>([]);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; pan: PhotoFraming; moved: boolean } | null>(null);
  const swipeRef = useRef<number | null>(null);
  const size = SHARE_SIZES[sizeId];

  useEffect(() => { let alive = true; void ensureShareFonts().then(() => alive && setFontsReady(true)); return () => { alive = false; }; }, []);

  useEffect(() => {
    if (!athleteEmail || !workout.activityId) return undefined;
    let cancelled = false;
    fetchWorkoutStreams(athleteEmail, workout.activityId).then((next) => { if (!cancelled) setStream(next); }).catch(() => { /* the card still works without a trace */ });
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

  // The planned structure of the workout this run was linked to (for the structure background).
  useEffect(() => {
    const assignedId = workout.assignedWorkoutId?.trim();
    if (!assignedId || !athleteEmail || !clubId) return undefined;
    let cancelled = false;
    getAthletePlannedWorkoutDetail(assignedId, { clubId, athleteEmail })
      .then((planned) => {
        if (cancelled) return;
        const segments = mainSetOf(condenseStructureSegments(buildWorkoutStructureSegments(planned.resolvedSteps ?? [])));
        setStructureBars(segments.map((s) => ({ kind: s.kind, weight: s.weight })));
      })
      .catch(() => { /* the structure background just stays unavailable */ });
    return () => { cancelled = true; };
  }, [workout.assignedWorkoutId, athleteEmail, clubId]);

  const data = useMemo<ShareCardData>(() => {
    const points = stream?.points ?? [];
    const alts = points.map((p) => p.alt);
    const gain = elevationGain(alts);
    const routeSamples = extractRouteSamples(stream, 400);
    let series: number[] = [];
    if (routeSamples.length < 2) {
      const altValues = alts.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (altValues.length >= 2 && Math.max(...altValues) - Math.min(...altValues) >= 3) series = altValues;
      else series = points.filter((p) => typeof p.pace === 'number' && p.pace > 0).map((p) => -(p.pace as number));
      if (series.length > 240) { const step = series.length / 240; series = Array.from({ length: 240 }, (_, i) => series[Math.floor(i * step)]); }
    }
    const percent = workout.compliance?.scorePercent;
    return {
      stats: buildShareStats({ distanceKm: workout.totalDistanceKm, timeSeconds: workout.totalTimeSeconds, avgPace: workout.avgPace, avgHr: workout.avgHr, elevationM: gain }),
      title,
      dateText,
      badge: typeof percent === 'number' && Number.isFinite(percent) && percent > 0 ? t('{percent}% of plan', { percent: Math.round(percent) }) : '',
      routeSamples,
      series,
      labels: {
        distance: t('Distance'), time: t('Time'), pace: t('Avg pace'), hr: t('Avg HR'), elevation: t('Elevation'),
        km: t('km'), perKm: t('/km'), bpm: t('bpm (short)'), meters: t('m (meters)'),
      },
      // A club shows its name and logo; an athlete without a club shows only their own name.
      brand: { name: brandName || sharerName, logo: logoFailed ? null : logo },
    };
  }, [stream, workout, title, dateText, brandName, sharerName, logo, logoFailed]);

  const background = useMemo<ShareBackground>(() => {
    if (bgKind === 'photo' && image) return { kind: 'photo', image, framing };
    if (bgKind === 'transparent') return { kind: 'transparent' };
    if (bgKind === 'structure' && structureBars.length > 0) return { kind: 'structure', index: gradient, bars: structureBars };
    return { kind: 'gradient', index: gradient };
  }, [bgKind, image, framing, gradient, structureBars]);

  // Live preview (cheap, synchronous).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !fontsReady) return;
    const cssWidth = canvas.clientWidth || 300;
    const ratio = Math.min(1, (cssWidth * Math.min(window.devicePixelRatio || 1, 3)) / size.width);
    canvas.width = Math.round(size.width * ratio);
    canvas.height = Math.round(size.height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawShareCard(ctx, { size, background, template, data });
  }, [size, background, template, data, fontsReady, open]);

  // Pre-render the PNG so the Share tap can call navigator.share synchronously (iOS needs the user gesture).
  useEffect(() => {
    if (!fontsReady) return undefined;
    setBlob(null);
    let cancelled = false;
    const timer = window.setTimeout(() => {
      renderShareBlob({ size, background, template, data })
        .then((next) => { if (!cancelled) setBlob(next); })
        .catch(() => {
          if (cancelled) return;
          // A logo from another origin without CORS taints the canvas and the export throws: retry with the club name only.
          if (logo && !logoFailed) { setLogoFailed(true); return; }
          setMessage({ kind: 'error', text: t('Could not create the image.') });
        });
    }, 220);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [size, background, template, data, fontsReady, logo, logoFailed]);

  const fileName = `run-${(workout.localDate || workout.activityDate || workout.date || 'run').slice(0, 10)}.png`;
  const file = useMemo(() => (blob ? new File([blob], fileName, { type: 'image/png' }) : null), [blob, fileName]);
  const canNativeShare = Boolean(file && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }));
  const canCopy = typeof ClipboardItem !== 'undefined' && typeof navigator !== 'undefined' && Boolean(navigator.clipboard?.write);

  const onShare = () => {
    if (!file) return;
    setMessage(null);
    if (canNativeShare) {
      navigator.share({ files: [file], title }).catch((err: unknown) => {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setMessage({ kind: 'error', text: t('Could not share the image. Try saving it instead.') });
      });
      return;
    }
    saveBlob(file, fileName);
    setMessage({ kind: 'ok', text: t('Image saved') });
  };
  const onSave = () => { if (!file) return; saveBlob(file, fileName); setMessage({ kind: 'ok', text: t('Image saved') }); };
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
      const next = await loadShareImage(picked);
      setImage(next); setFraming(DEFAULT_FRAMING); setBgKind('photo'); setMessage(null);
    } catch {
      setMessage({ kind: 'error', text: t('Could not open this photo.') });
    }
  };

  const step = useCallback((delta: number) => setTemplate((v) => (v + delta + SHARE_TEMPLATE_COUNT) % SHARE_TEMPLATE_COUNT), []);

  // Photo: drag pans. Other backgrounds: horizontal swipe changes the layout.
  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (bgKind === 'photo') dragRef.current = { x: e.clientX, y: e.clientY, pan: framing, moved: false };
    else swipeRef.current = e.clientX;
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || bgKind !== 'photo' || !image) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const full = Math.max(size.width / rect.width, 1);
    const overflowX = Math.max(image.width * Math.max(size.width / image.width, size.height / image.height) * framing.zoom - size.width, 1);
    const overflowY = Math.max(image.height * Math.max(size.width / image.width, size.height / image.height) * framing.zoom - size.height, 1);
    const dx = (e.clientX - drag.x) * full; const dy = (e.clientY - drag.y) * full;
    setFraming({ ...drag.pan, panX: Math.max(-1, Math.min(1, drag.pan.panX + (dx / overflowX) * 2)), panY: Math.max(-1, Math.min(1, drag.pan.panY + (dy / overflowY) * 2)) });
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    dragRef.current = null;
    const start = swipeRef.current; swipeRef.current = null;
    if (start !== null && Math.abs(e.clientX - start) > 40) step(e.clientX < start ? 1 : -1);
  };

  const shown = resolveShareSize(sizeId);
  const aspect = shown.width / shown.height;
  const swatch = 'h-11 w-11 shrink-0 rounded-full border-2 transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-1rem)] gap-3 p-4 sm:max-w-md" data-testid="share-composer">
        <DialogTitle>{t('Share run')}</DialogTitle>
        <DialogDescription className="sr-only">{t('Create an image of your run to share')}</DialogDescription>

        <ChoiceChips
          ariaLabel={t('What to share')}
          value={mode}
          onChange={(next) => { setMode(next); setMessage(null); }}
          options={[{ value: 'card', label: t('Run card') }, { value: 'screen', label: t('Cards from the screen') }]}
        />

        {mode === 'screen' ? (
          <ShareScreenCards
            title={title}
            dateText={dateText}
            fileBase={fileName.replace(/\.png$/, '')}
            onSaved={(text) => setMessage({ kind: 'ok', text })}
            onError={(text) => setMessage({ kind: 'error', text })}
          />
        ) : (<>
        <div className="flex items-center justify-center gap-2">
          <button type="button" className="g-btn g-btn-sm" aria-label={t('Previous layout')} onClick={() => step(-1)}><ChevronRight aria-hidden="true" /></button>
          <div className="relative min-w-0 flex-1" style={{ maxWidth: `min(100%, calc(46dvh * ${aspect}))` }}>
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={t('Share preview')}
              className="block w-full touch-pan-y rounded-xl"
              style={{ aspectRatio: `${shown.width} / ${shown.height}`, touchAction: bgKind === 'photo' ? 'none' : 'pan-y', backgroundImage: bgKind === 'transparent' ? 'repeating-conic-gradient(#8884 0% 25%, #fff2 0% 50%)' : undefined, backgroundSize: '20px 20px', backgroundColor: bgKind === 'transparent' ? '#444' : '#111' }}
              onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
            />
          </div>
          <button type="button" className="g-btn g-btn-sm" aria-label={t('Next layout')} onClick={() => step(1)}><ChevronLeft aria-hidden="true" /></button>
        </div>
        <div className="flex justify-center gap-1.5" role="group" aria-label={t('Layout')}>
          {Array.from({ length: SHARE_TEMPLATE_COUNT }, (_, i) => (
            <button key={i} type="button" aria-label={t('Layout {n} of {total}', { n: i + 1, total: SHARE_TEMPLATE_COUNT })} aria-pressed={template === i} onClick={() => setTemplate(i)} className="flex h-6 w-6 items-center justify-center">
              <span className={`block h-2 rounded-full transition-all ${template === i ? 'w-5 bg-[var(--g-accent-strong)]' : 'w-2 bg-[var(--g-hair)]'}`} />
            </button>
          ))}
        </div>

        {bgKind === 'photo' && image ? (
          <label className="flex items-center gap-3 text-sm">
            <span className="shrink-0">{t('Zoom')}</span>
            <input type="range" min={1} max={3} step={0.05} value={framing.zoom} onChange={(e) => setFraming((f) => ({ ...f, zoom: Number(e.target.value) }))} className="min-w-0 flex-1" aria-describedby="share-drag-hint" />
          </label>
        ) : null}
        {bgKind === 'photo' && image ? <p id="share-drag-hint" className="m-0 text-center text-xs text-g-muted">{t('Drag the photo to reposition it')}</p> : null}

        <div role="group" aria-label={t('Background')} className="flex items-center gap-2 overflow-x-auto py-1">
          <button type="button" className={`${swatch} flex items-center justify-center border-[var(--g-hair)] ${bgKind === 'photo' ? 'ring-2 ring-[var(--g-accent-strong)]' : ''}`} aria-label={image ? t('Change photo') : t('Choose a photo')} title={image ? t('Change photo') : t('Choose a photo')} onClick={() => fileRef.current?.click()}>
            <ImagePlus aria-hidden="true" className="h-5 w-5" />
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onPickFile} data-testid="share-photo-input" />
          {SHARE_GRADIENTS.map((g, i) => (
            <button key={g.id} type="button" aria-label={t('Gradient background {n}', { n: i + 1 })} aria-pressed={bgKind === 'gradient' && gradient === i} onClick={() => { setGradient(i); setBgKind(bgKind === 'structure' ? 'structure' : 'gradient'); }} className={`${swatch} ${(bgKind === 'gradient' || bgKind === 'structure') && gradient === i ? 'border-[var(--g-accent-strong)] scale-110' : 'border-transparent'}`} style={{ background: `linear-gradient(135deg, ${g.stops[0]}, ${g.stops[1]} 50%, ${g.stops[2]})` }} />
          ))}
          <button type="button" aria-label={t('Structure of the main set')} title={structureBars.length > 0 ? t('Structure of the main set') : t('No planned workout structure for this run')} aria-pressed={bgKind === 'structure'} disabled={structureBars.length === 0} onClick={() => setBgKind('structure')} className={`${swatch} flex items-center justify-center disabled:opacity-40 ${bgKind === 'structure' ? 'border-[var(--g-accent-strong)] scale-110' : 'border-[var(--g-hair)]'}`}>
            <BarChart3 aria-hidden="true" className="h-5 w-5" />
          </button>
          <button type="button" aria-label={t('Transparent sticker for stories')} title={t('Transparent sticker')} aria-pressed={bgKind === 'transparent'} onClick={() => setBgKind('transparent')} className={`${swatch} ${bgKind === 'transparent' ? 'border-[var(--g-accent-strong)] scale-110' : 'border-[var(--g-hair)]'}`} style={{ backgroundImage: 'repeating-conic-gradient(#999 0% 25%, #eee 0% 50%)', backgroundSize: '12px 12px' }} />
        </div>

        <div role="group" aria-label={t('Format')} className="grid grid-cols-2 gap-2">
          {(['story', 'square'] as const).map((id) => (
            <button key={id} type="button" aria-pressed={sizeId === id} onClick={() => setSizeId(id)} className={`g-btn g-btn-sm ${sizeId === id ? 'g-btn-accent' : ''}`}>{id === 'story' ? t('Story 9:16') : t('Square 1:1')}</button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className="g-btn g-btn-accent min-w-0 flex-1" disabled={!file} onClick={onShare} data-testid="share-submit">
            <Share2 aria-hidden="true" />
            {file ? t('Share') : t('Preparing image...')}
          </button>
          <button type="button" className="g-btn" disabled={!file} onClick={onSave} aria-label={t('Save image')} title={t('Save image')}><Download aria-hidden="true" /></button>
          {canCopy ? <button type="button" className="g-btn" disabled={!blob} onClick={onCopy} aria-label={t('Copy image')} title={t('Copy image')}><Copy aria-hidden="true" /></button> : null}
        </div>
        </>)}
        <p role="status" aria-live="polite" className={`m-0 min-h-5 text-center text-sm ${message?.kind === 'error' ? 'text-red-500' : 'text-g-muted'}`}>{message?.text ?? ''}</p>
      </DialogContent>
    </Dialog>
  );
}
