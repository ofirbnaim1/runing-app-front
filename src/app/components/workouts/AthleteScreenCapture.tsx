// Coach screenshot (opened only from the coach <-> athlete conversation): the athlete's real app runs in a
// read-only frame at phone width (see preview/athleteViewRealm.ts); the coach picks a screen, scrolls to the
// spot, and captures it — with a phone frame by default, the visible screen or the whole scroll. The result is
// attached to the message being written, saved to the device, or shared. Nothing is sent to the athlete until
// the coach sends the message, and capturing itself notifies no one.
import { t } from '../../i18n/i18n.ts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Download, Paperclip, RotateCcw, Share2 } from 'lucide-react';
import type { WorkoutThreadKind } from '../../api/contracts';
import { BottomSheet, ChoiceChips } from '../glass';
import { cn } from '../ui/utils';
import { ATHLETE_VIEW_PARAM } from '../../preview/athleteViewRealm.ts';
import type { CaptureMode, CaptureScreenFn } from '../../preview/captureScreen.ts';
import { drawPhoneFrame, encodeScreenshot } from '../../preview/phoneFrame.ts';
import { screenshotFileName } from '../../utils/screenshotImage.ts';

const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 844;

type ScreenKey = 'workout' | 'home' | 'workouts' | 'progress' | 'me';

export type CapturedScreenshot = { blob: Blob; previewUrl: string };

export type AthleteScreenCaptureProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  athleteEmail: string;
  athleteName: string;
  kind: WorkoutThreadKind;
  id: string;
  /** The coach chose "Attach to message". The sheet closes; the caller owns the preview URL from here. */
  onAttach: (shot: CapturedScreenshot) => void;
};

function workoutPath(kind: WorkoutThreadKind, id: string) {
  return kind === 'assignment' ? `/workouts/scheduled/${encodeURIComponent(id)}` : `/workout/${encodeURIComponent(id)}`;
}

function frameSrc(path: string, athleteEmail: string) {
  return `${path}?${ATHLETE_VIEW_PARAM}=${encodeURIComponent(athleteEmail)}`;
}

/** The capture function appears once the frame's app has booted; wait for it rather than fail. */
async function waitForCapture(frame: HTMLIFrameElement | null, timeoutMs = 8000): Promise<CaptureScreenFn> {
  const started = Date.now();
  for (;;) {
    const capture = (frame?.contentWindow as (Window & { __rcCaptureScreen?: CaptureScreenFn }) | null)?.__rcCaptureScreen;
    if (capture) return capture;
    if (Date.now() - started > timeoutMs) throw new Error('capture-unavailable');
    await new Promise((resolve) => window.setTimeout(resolve, 150));
  }
}

function Toggle({ label, checked, onChange, disabled, testId }: { label: string; checked: boolean; onChange: (next: boolean) => void; disabled?: boolean; testId: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      disabled={disabled}
      className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-[14px] border border-[var(--g-hair)] bg-[rgba(255,255,255,0.05)] px-3.5 text-start text-sm font-medium text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
      data-testid={testId}
    >
      <span className="min-w-0 truncate">{label}</span>
      <span aria-hidden="true" className={cn('g-toggle shrink-0', checked && 'is-on')} />
    </button>
  );
}

export function AthleteScreenCapture({ open, onOpenChange, athleteEmail, athleteName, kind, id, onAttach }: AthleteScreenCaptureProps) {
  const [screen, setScreen] = useState<ScreenKey>('workout');
  const [withFrame, setWithFrame] = useState(true);
  const [wholeScroll, setWholeScroll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shot, setShot] = useState<CapturedScreenshot | null>(null);
  const [frameKey, setFrameKey] = useState(0);
  const [scale, setScale] = useState(1);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const attachedRef = useRef(false);

  const screens = useMemo(
    () => [
      { value: 'workout' as const, label: t('This workout'), path: workoutPath(kind, id) },
      { value: 'home' as const, label: t('Home'), path: '/' },
      { value: 'workouts' as const, label: t('Workouts'), path: '/workouts' },
      { value: 'progress' as const, label: t('Progress'), path: '/progress' },
      { value: 'me' as const, label: t('Me'), path: '/me' },
    ],
    [id, kind],
  );
  const path = screens.find((item) => item.value === screen)?.path ?? '/';

  // A fresh start on every open; a shot that was not attached is released.
  useEffect(() => {
    if (!open) return;
    setScreen('workout');
    setError('');
    setShot(null);
    setFrameKey((key) => key + 1);
  }, [open]);

  useEffect(() => () => {
    if (shot && !attachedRef.current) URL.revokeObjectURL(shot.previewUrl);
  }, [shot]);

  // Fit the 390×844 phone into the sheet: never wider than the stage, never taller than most of the screen.
  useEffect(() => {
    const stage = stageRef.current;
    if (!open || !stage || typeof ResizeObserver === 'undefined') return undefined;
    const fit = () => {
      const maxHeight = Math.max(320, window.innerHeight * 0.58);
      setScale(Math.min(1, stage.clientWidth / PHONE_WIDTH, maxHeight / PHONE_HEIGHT));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [open, shot]);

  const capture = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const run = await waitForCapture(frameRef.current);
      const mode: CaptureMode = wholeScroll ? 'page' : 'viewport';
      const canvas = await run(mode);
      const blob = await encodeScreenshot(withFrame ? drawPhoneFrame(canvas) : canvas);
      attachedRef.current = false;
      setShot({ blob, previewUrl: URL.createObjectURL(blob) });
    } catch {
      setError(t('Could not capture the screen. Wait for it to load and try again.'));
    } finally {
      setBusy(false);
    }
  }, [wholeScroll, withFrame]);

  const fileName = shot ? screenshotFileName(athleteName, new Date(), shot.blob.type) : '';
  const shareFile = useMemo(() => (shot ? new File([shot.blob], fileName, { type: shot.blob.type }) : null), [fileName, shot]);
  const canShare = Boolean(shareFile && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [shareFile] }));

  const save = () => {
    if (!shot) return;
    const link = document.createElement('a');
    link.href = shot.previewUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const share = () => {
    if (!shareFile) return;
    // Called straight from the tap: iOS needs the user gesture.
    navigator.share({ files: [shareFile] }).catch(() => undefined);
  };

  const attach = () => {
    if (!shot) return;
    attachedRef.current = true;
    onAttach(shot);
    onOpenChange(false);
  };

  const footer = shot ? (
    <>
      <button type="button" className="g-btn" onClick={() => setShot(null)} data-testid="capture-retake">
        <RotateCcw aria-hidden="true" className="h-4 w-4" />
        {t('Retake')}
      </button>
      <button type="button" className="g-btn" onClick={save} data-testid="capture-save">
        <Download aria-hidden="true" className="h-4 w-4" />
        {t('Save')}
      </button>
      {canShare ? (
        <button type="button" className="g-btn" onClick={share} data-testid="capture-share">
          <Share2 aria-hidden="true" className="h-4 w-4" />
          {t('Share')}
        </button>
      ) : null}
      <button type="button" className="g-btn g-btn-accent" onClick={attach} data-testid="capture-attach">
        <Paperclip aria-hidden="true" className="h-4 w-4" />
        {t('Attach to message')}
      </button>
    </>
  ) : (
    <button type="button" className="g-btn g-btn-accent" onClick={() => void capture()} disabled={busy} data-testid="capture-shoot">
      <Camera aria-hidden="true" className="h-4 w-4" />
      {busy ? t('Capturing…') : t('Capture')}
    </button>
  );

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("{name}'s screen", { name: athleteName })}
      description={t('Exactly what the athlete sees. View only — nothing here changes their data, and they are not notified.')}
      footer={footer}
      size="xl"
      data-testid="athlete-screen-capture"
    >
      <div className="flex min-w-0 flex-col gap-3">
        {shot ? null : (
          <>
            <ChoiceChips ariaLabel={t('Screen')} value={screen} onChange={setScreen} options={screens} />
            <div className="flex min-w-0 flex-wrap gap-2">
              <Toggle label={t('Phone frame')} checked={withFrame} onChange={setWithFrame} disabled={busy} testId="capture-frame-toggle" />
              <Toggle label={t('Whole scroll')} checked={wholeScroll} onChange={setWholeScroll} disabled={busy} testId="capture-scroll-toggle" />
            </div>
          </>
        )}
        <div ref={stageRef} className="flex min-w-0 justify-center">
          {shot ? (
            <img
              src={shot.previewUrl}
              alt={t('Screenshot preview')}
              className="block max-h-[50dvh] max-w-full rounded-[18px] object-contain shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
              data-testid="capture-preview"
            />
          ) : (
            <div
              className="relative shrink-0 overflow-hidden rounded-[34px] border border-[rgba(255,255,255,0.14)] bg-[#0b0d12] shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
              style={{ width: PHONE_WIDTH * scale, height: PHONE_HEIGHT * scale }}
            >
              {open ? (
                <iframe
                  key={`${frameKey}:${path}`}
                  ref={frameRef}
                  src={frameSrc(path, athleteEmail)}
                  title={t("{name}'s screen", { name: athleteName })}
                  className="absolute left-0 top-0 border-0"
                  style={{ width: PHONE_WIDTH, height: PHONE_HEIGHT, transform: `scale(${scale})`, transformOrigin: 'top left' }}
                  data-testid="athlete-view-frame"
                />
              ) : null}
            </div>
          )}
        </div>
        {error ? <p role="alert" className="g-small m-0 text-missed">{error}</p> : null}
      </div>
    </BottomSheet>
  );
}
