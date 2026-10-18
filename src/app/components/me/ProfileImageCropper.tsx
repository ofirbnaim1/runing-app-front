import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { BottomSheet } from '../ui/bottom-sheet';
import { t } from '../../i18n/i18n.ts';
import {
  PROFILE_IMAGE_MAX_ZOOM, PROFILE_IMAGE_OUTPUT_SIZE,
  centeredOffset, clampOffset, clampZoom, coverScale, cropSourceRect, encodeUnderLimit, outputSide,
  pinchDistance, workingSize, zoomAround,
} from '../../utils/profileImage.ts';
import type { Point, Size } from '../../utils/profileImage.ts';

export type CroppedProfileImage = { file: File; previewUrl: string };

type Props = {
  /** The photo the user picked; the sheet is open while this is set. */
  file: File | null;
  onCancel: () => void;
  onConfirm: (image: CroppedProfileImage) => void;
};

type Decoded = { canvas: HTMLCanvasElement; size: Size };

/** Decodes with EXIF orientation applied and downsizes to the working size, so huge photos stay cheap. */
async function decodePhoto(file: File): Promise<Decoded> {
  let source: CanvasImageSource;
  let natural: Size;
  let release = () => {};
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      source = bitmap;
      natural = { width: bitmap.width, height: bitmap.height };
      release = () => bitmap.close();
    } catch {
      source = undefined as unknown as CanvasImageSource;
      natural = { width: 0, height: 0 };
    }
  } else {
    source = undefined as unknown as CanvasImageSource;
    natural = { width: 0, height: 0 };
  }
  if (!source) {
    // Fallback: an <img> element (browsers apply EXIF orientation to it by default).
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      source = img;
      natural = { width: img.naturalWidth, height: img.naturalHeight };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  if (!(natural.width > 0 && natural.height > 0)) throw new Error('empty-image');
  const size = workingSize(natural);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no-canvas');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, size.width, size.height);
  release();
  return { canvas, size };
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', quality));
}

/**
 * Square crop sheet for profile photos. The viewport is the exact square that is uploaded (the circle is
 * only a mask), drag moves the photo, pinch or the slider zooms, and Save renders precisely that square.
 */
export function ProfileImageCropper({ file, onCancel, onConfirm }: Props) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const [decoded, setDecoded] = useState<Decoded | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewport, setViewport] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{ startDistance: number; startZoom: number } | null>(null);

  // Decode whenever a new file arrives.
  useEffect(() => {
    setDecoded(null);
    setError('');
    setZoom(1);
    if (!file) return;
    let cancelled = false;
    decodePhoto(file)
      .then((result) => { if (!cancelled) setDecoded(result); })
      .catch(() => { if (!cancelled) setError(t('This photo could not be opened. Choose a JPEG or PNG photo.')); });
    return () => { cancelled = true; };
  }, [file]);

  // Measure the square viewport so the preview and the crop use the same pixels.
  const measure = useCallback(() => {
    const el = viewportRef.current;
    if (el) setViewport(el.clientWidth);
  }, []);
  useLayoutEffect(() => {
    if (!decoded) return;
    measure();
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [decoded, measure]);

  const base = decoded && viewport > 0 ? coverScale(decoded.size, viewport) : 1;
  const scale = base * zoom;

  // Centre the photo when it first appears or the viewport size changes.
  useEffect(() => {
    if (decoded && viewport > 0) setOffset(centeredOffset(decoded.size, viewport, coverScale(decoded.size, viewport) * zoom));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decoded, viewport]);

  // Mount the decoded canvas into the viewport; the CSS size follows the zoom, the bitmap stays sharp.
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host || !decoded) return;
    const c = decoded.canvas;
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:absolute;top:0;left:0;transform-origin:0 0;max-width:none;pointer-events:none;user-select:none;-webkit-user-drag:none;';
    host.replaceChildren(c);
  }, [decoded, viewport]);

  useEffect(() => {
    const c = decoded?.canvas;
    if (!c || !decoded) return;
    c.style.width = `${decoded.size.width}px`;
    c.style.height = `${decoded.size.height}px`;
    c.style.transform = `translate(${offset.x}px, ${offset.y}px) scale(${scale})`;
  }, [decoded, offset, scale, viewport]);

  const localPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = viewportRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };

  const applyZoom = (nextZoom: number, focus: Point) => {
    if (!decoded || viewport <= 0) return;
    const z = clampZoom(nextZoom);
    const nextScale = base * z;
    setOffset((current) => zoomAround(current, scale, nextScale, focus, decoded.size, viewport));
    setZoom(z);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointers.current.set(event.pointerId, localPoint(event));
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { startDistance: pinchDistance(a, b) || 1, startZoom: zoom };
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!decoded || viewport <= 0 || !pointers.current.has(event.pointerId)) return;
    const previous = pointers.current.get(event.pointerId) as Point;
    const point = localPoint(event);
    pointers.current.set(event.pointerId, point);
    if (pointers.current.size >= 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()];
      const focus = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      applyZoom(gesture.current.startZoom * (pinchDistance(a, b) / gesture.current.startDistance), focus);
      return;
    }
    const dx = point.x - previous.x;
    const dy = point.y - previous.y;
    setOffset((current) => clampOffset({ x: current.x + dx, y: current.y + dy }, decoded.size, viewport, scale));
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) gesture.current = null;
  };

  const onWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    applyZoom(zoom * Math.exp(-event.deltaY / 400), localPoint(event));
  };

  const save = async () => {
    if (!decoded || viewport <= 0 || busy) return;
    setBusy(true);
    setError('');
    try {
      const rect = cropSourceRect(offset, viewport, scale);
      const side = outputSide(rect.side, PROFILE_IMAGE_OUTPUT_SIZE);
      const out = document.createElement('canvas');
      out.width = side;
      out.height = side;
      const ctx = out.getContext('2d');
      if (!ctx) throw new Error('no-canvas');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      // JPEG has no alpha: paint white first so transparent PNGs do not turn black.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, side, side);
      ctx.drawImage(decoded.canvas, rect.sx, rect.sy, rect.side, rect.side, 0, 0, side, side);
      const { blob, fits } = await encodeUnderLimit((q) => canvasToBlob(out, q));
      if (!blob || !fits) throw new Error('encode-failed');
      const result = new File([blob], 'profile.jpg', { type: 'image/jpeg' });
      onConfirm({ file: result, previewUrl: out.toDataURL('image/jpeg', 0.85) });
    } catch {
      setError(t('Could not prepare the photo. Try a different photo.'));
    } finally {
      setBusy(false);
    }
  };

  const ready = Boolean(decoded) && viewport > 0;

  return (
    <BottomSheet
      open={Boolean(file)}
      onOpenChange={(open) => { if (!open) onCancel(); }}
      title={t('Adjust your photo')}
      description={t('Drag to move the photo, pinch or use the slider to zoom.')}
      size="sm"
      dismissible={!busy}
      data-testid="profile-image-cropper"
      footer={(
        <>
          <button type="button" className="g-btn g-btn-primary" disabled={!ready || busy} onClick={() => void save()}>
            {busy ? t('Saving...') : t('Use this photo')}
          </button>
          <button type="button" className="g-btn" disabled={busy} onClick={onCancel}>{t('Cancel')}</button>
        </>
      )}
    >
      <div className="flex min-w-0 flex-col items-center gap-4">
        {error ? <p className="g-small m-0 text-center text-[var(--g-bad,#ff6b6b)]" role="alert">{error}</p> : null}
        {!error && !decoded ? <p className="g-small g-muted m-0" role="status">{t('Loading photo...')}</p> : null}
        {decoded ? (
          <>
            <div
              ref={viewportRef}
              data-vaul-no-drag=""
              data-testid="profile-image-cropper-viewport"
              className="relative aspect-square w-full max-w-[min(20rem,60dvh)] cursor-grab select-none overflow-hidden rounded-[var(--g-r-md,16px)] bg-black active:cursor-grabbing"
              style={{ touchAction: 'none' }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerEnd}
              onPointerCancel={onPointerEnd}
              onWheel={onWheel}
            >
              <div ref={canvasHostRef} className="absolute inset-0" />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full"
                style={{ boxShadow: '0 0 0 999px rgba(10,8,16,0.62), inset 0 0 0 2px rgba(255,255,255,0.7)' }}
              />
            </div>
            <label className="flex w-full max-w-[min(20rem,60dvh)] items-center gap-3" data-vaul-no-drag="">
              <span className="g-small g-muted shrink-0">{t('Photo zoom')}</span>
              <input
                type="range"
                dir="ltr"
                min={1}
                max={PROFILE_IMAGE_MAX_ZOOM}
                step={0.01}
                value={zoom}
                aria-label={t('Photo zoom')}
                className="h-11 min-w-0 flex-1 accent-[var(--g-accent)]"
                style={{ touchAction: 'pan-x' }}
                onChange={(event) => applyZoom(Number(event.target.value), { x: viewport / 2, y: viewport / 2 })}
              />
            </label>
          </>
        ) : null}
      </div>
    </BottomSheet>
  );
}
