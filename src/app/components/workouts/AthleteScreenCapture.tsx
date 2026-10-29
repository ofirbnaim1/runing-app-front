// Coach "Cards from the screen" (opened only from the coach <-> athlete conversation): the same picker the athlete
// has under Share on their run page, over the athlete's own run page. That page loads, unseen, in the read-only
// athlete view frame (see preview/athleteViewRealm.ts) at phone width; the cards are captured there, so the image
// is exactly what the athlete sees. The result is attached to the message being written, saved, or shared.
// Nothing is sent to the athlete until the coach sends the message, and capturing itself notifies no one.
import { t } from '../../i18n/i18n.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { WorkoutThreadKind } from '../../api/contracts';
import { getAthletePlannedWorkoutDetail } from '../../api/coach';
import { useSession } from '../../session-provider';
import { BottomSheet, GlassLoadingState } from '../glass';
import { ShareScreenCards } from '../share/ShareScreenCards';
import type { ScreenCardsSource } from '../share/screenCardsCapture';
import { ATHLETE_VIEW_PARAM } from '../../preview/athleteViewRealm.ts';
import { encodeScreenshot } from '../../preview/phoneFrame.ts';
import { SCREENSHOT_TARGET_BYTES, screenshotFileName } from '../../utils/screenshotImage.ts';

const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 844;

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

type FrameState =
  | { status: 'resolving' }
  | { status: 'loading'; activityId: string }
  | { status: 'ready'; activityId: string; source: ScreenCardsSource }
  | { status: 'no-run' }
  | { status: 'error' };

/** The athlete's run page fills in as its data arrives: wait until the card list is there and stops changing. */
async function waitForCards(frame: () => HTMLIFrameElement | null, cancelled: () => boolean, timeoutMs = 20000): Promise<ScreenCardsSource | null> {
  const started = Date.now();
  let last = '';
  while (!cancelled() && Date.now() - started < timeoutMs) {
    const source = frame()?.contentWindow?.__rcScreenCards;
    const found = source?.available() ?? [];
    const key = found.join(',');
    if (source && found.length > 0 && key === last) return source;
    last = key;
    await new Promise((resolve) => window.setTimeout(resolve, 450));
  }
  return null;
}

/** Large stacks (the whole page) are re-encoded to fit the 3 MB message limit. */
async function fitForMessage(blob: Blob): Promise<Blob> {
  if (blob.size <= SCREENSHOT_TARGET_BYTES) return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
  bitmap.close();
  return encodeScreenshot(canvas);
}

export function AthleteScreenCapture({ open, onOpenChange, athleteEmail, athleteName, kind, id, onAttach }: AthleteScreenCaptureProps) {
  const { authContext } = useSession();
  const clubId = authContext?.activeClub?.clubId?.trim() || authContext?.club?.clubId?.trim() || '';
  const [state, setState] = useState<FrameState>({ status: 'resolving' });
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);

  // A fresh start on every open: find the athlete's run behind this conversation.
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setMessage(null);
    if (kind === 'activity') {
      setState({ status: 'loading', activityId: id });
      return undefined;
    }
    setState({ status: 'resolving' });
    getAthletePlannedWorkoutDetail(id, { clubId, athleteEmail })
      .then((workout) => {
        if (cancelled) return;
        const activityId = workout.garminActivityId?.trim();
        setState(activityId ? { status: 'loading', activityId } : { status: 'no-run' });
      })
      .catch(() => { if (!cancelled) setState({ status: 'error' }); });
    return () => { cancelled = true; };
  }, [athleteEmail, clubId, id, kind, open]);

  const loadingId = state.status === 'loading' ? state.activityId : '';
  useEffect(() => {
    if (!open || !loadingId) return undefined;
    let cancelled = false;
    void waitForCards(() => frameRef.current, () => cancelled).then((source) => {
      if (cancelled) return;
      setState(source ? { status: 'ready', activityId: loadingId, source } : { status: 'error' });
    });
    return () => { cancelled = true; };
  }, [loadingId, open]);

  const attach = useCallback(async (blob: Blob) => {
    try {
      const fitted = await fitForMessage(blob);
      onAttach({ blob: fitted, previewUrl: URL.createObjectURL(fitted) });
      onOpenChange(false);
    } catch {
      setMessage({ tone: 'error', text: t('Could not capture the cards. Try again.') });
    }
  }, [onAttach, onOpenChange]);

  const activityId = state.status === 'loading' || state.status === 'ready' ? state.activityId : '';
  const fileBase = screenshotFileName(athleteName, new Date(), 'image/png').replace(/\.png$/, '');

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("Cards from {name}'s screen", { name: athleteName })}
      description={t('View only — the athlete is not notified.')}
      data-testid="athlete-screen-capture"
    >
      <div className="flex min-w-0 flex-col gap-3">
        {state.status === 'ready' ? (
          <ShareScreenCards
            key={state.activityId}
            title=""
            dateText=""
            fileBase={fileBase}
            source={state.source}
            onAttach={(blob) => void attach(blob)}
            onSaved={(text) => setMessage({ tone: 'ok', text })}
            onError={(text) => setMessage({ tone: 'error', text })}
          />
        ) : state.status === 'no-run' ? (
          <p className="m-0 text-sm text-g-muted" data-testid="capture-no-run">{t('No run yet for this workout, so there are no cards to capture.')}</p>
        ) : state.status === 'error' ? (
          <p role="alert" className="m-0 text-sm text-missed">{t("Could not open the athlete's run page. Try again.")}</p>
        ) : (
          <GlassLoadingState label={t("Opening the athlete's run page…")} />
        )}
        {message ? <p role={message.tone === 'error' ? 'alert' : 'status'} className={message.tone === 'error' ? 'g-small m-0 text-missed' : 'g-small m-0 text-g-muted'}>{message.text}</p> : null}
      </div>
      {open && activityId
        ? createPortal(
          // Unseen but on screen and painted: an off-screen or hidden frame may stop drawing its map and charts.
          <iframe
            key={activityId}
            ref={frameRef}
            src={`/workout/${encodeURIComponent(activityId)}?${ATHLETE_VIEW_PARAM}=${encodeURIComponent(athleteEmail)}`}
            title={t("{name}'s screen", { name: athleteName })}
            aria-hidden="true"
            tabIndex={-1}
            className="pointer-events-none fixed left-0 top-0 border-0 opacity-0"
            style={{ width: PHONE_WIDTH, height: PHONE_HEIGHT }}
            data-testid="athlete-view-frame"
          />,
          document.body,
        )
        : null}
    </BottomSheet>
  );
}
