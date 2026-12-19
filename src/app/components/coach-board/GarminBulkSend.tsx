import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Send } from 'lucide-react';
import { t, tn } from '../../i18n/i18n.ts';
import { previewGarminSendPending, sendGarminPending } from '../../api/coach';
import { toApiError } from '../../api/client';
import type {
  GarminPendingItem,
  GarminPendingSkippedItem,
  GarminSendPendingPreview,
  GarminSendPendingResultItem,
} from '../../api/planning-contracts';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { GlassCard } from '../glass';
import {
  applySendResults,
  countPendingGarmin,
  describeSendFailure,
  formatDateList,
  formatShortDate,
  groupByAthlete,
  groupSkipped,
  mergeSendResponse,
  pendingBadgeCount,
  sendSelection,
  shouldContinueSending,
  summarizeSend,
  type AthleteSendGroup,
  type SendRunState,
} from './garmin-bulk';

// S7-09: one button on the board that sends every pending workout to Garmin, each to the athlete
// it is assigned to. The badge counts the pending ones (all weeks, from the server; local changes
// such as a fresh drag move it at once). The button opens a confirmation sheet grouped by athlete,
// then shows progress and a result summary with a retry for the failed ones.

type AssignmentLike = {
  assignedWorkoutId: string;
  status?: string | null;
  deliveryStatus?: string | null;
  scheduledDate?: string;
};

export type GarminBulkSendProps<T extends AssignmentLike> = {
  assignments: readonly T[];
  today: string;
  onAssignmentsChange: (updater: (current: T[]) => T[]) => void;
  /** Reloads the week from the server once a run is over. */
  onReload: () => void;
  className?: string;
  /** outline: the computer board bar (2026-12-19), the bar's one height with a lilac frame; the count stays filled. */
  tone?: 'accent' | 'outline';
};

type Phase = 'review' | 'sending' | 'done';

const PREVIEW_DEBOUNCE_MS = 500;

export function GarminBulkSend<T extends AssignmentLike>({
  assignments,
  today,
  onAssignmentsChange,
  onReload,
  className = '',
  tone = 'accent',
}: GarminBulkSendProps<T>) {
  const local = useMemo(() => countPendingGarmin(assignments, today), [assignments, today]);
  const localRef = useRef(local);
  localRef.current = local;
  const [server, setServer] = useState<{ count: number; localAtFetch: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>('review');
  const [preview, setPreview] = useState<GarminSendPendingPreview | null>(null);
  const [previewError, setPreviewError] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [run, setRun] = useState<SendRunState>({ results: [], skippedItems: [], remaining: 0 });
  const [runError, setRunError] = useState('');
  // Athletes the coach unchecked in the review; empty = everyone is sent (the default each time it opens).
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(() => new Set());
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const refreshCount = useCallback(async () => {
    try {
      const response = await previewGarminSendPending({});
      if (mounted.current) setServer({ count: response.sendable, localAtFetch: localRef.current });
    } catch {
      // The button still works from the board's own count.
    }
  }, []);

  // First load, and again shortly after the board's pending count changes (a drag, a send, a reload).
  useEffect(() => {
    const timer = setTimeout(() => void refreshCount(), PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [local, refreshCount]);

  const badge = pendingBadgeCount(server, local);

  const openSheet = async () => {
    setOpen(true);
    setPhase('review');
    setRun({ results: [], skippedItems: [], remaining: 0 });
    setUnchecked(new Set());
    setRunError('');
    setPreviewError('');
    setPreview(null);
    setLoadingPreview(true);
    try {
      const response = await previewGarminSendPending({});
      if (!mounted.current) return;
      setPreview(response);
      setServer({ count: response.sendable, localAtFetch: localRef.current });
    } catch (err) {
      if (mounted.current) setPreviewError(toApiError(err).message);
    } finally {
      if (mounted.current) setLoadingPreview(false);
    }
  };

  const execute = async (emails: string[] | undefined, total: number, keepRun = false) => {
    setPhase('sending');
    setRunError('');
    setProgress({ done: 0, total });
    let state: SendRunState = keepRun ? run : { results: [], skippedItems: [], remaining: 0 };
    const tried = new Set<string>();
    try {
      for (let round = 0; round < 50; round += 1) {
        const response = await sendGarminPending(emails ? { athleteEmails: emails } : {});
        state = mergeSendResponse(state, response);
        const batch = (response.results ?? []);
        const earlier = new Set(tried);
        batch.forEach((item) => tried.add(item.assignedWorkoutId));
        onAssignmentsChange((current) => applySendResults(current, batch, new Date().toISOString()));
        if (!mounted.current) return;
        setRun(state);
        setProgress({ done: Math.min(total, tried.size), total: Math.max(total, tried.size + (response.remaining ?? 0)) });
        if (!shouldContinueSending(response, earlier)) break;
      }
    } catch (err) {
      if (mounted.current) setRunError(toApiError(err).message);
    }
    if (!mounted.current) return;
    setRun(state);
    setPhase('done');
    void refreshCount();
    onReload();
  };

  const groups = useMemo(() => groupByAthlete(preview?.items ?? []), [preview]);
  const selection = useMemo(() => sendSelection(groups, unchecked), [groups, unchecked]);
  const toggleAthlete = (key: string, on: boolean) => setUnchecked((current) => {
    const next = new Set(current);
    if (on) next.delete(key); else next.add(key);
    return next;
  });
  const confirmSend = () => void execute(selection.emails, selection.count);

  const failed = run.results.filter((result) => !result.ok);
  const retryFailed = () => {
    const emails = [...new Set(failed.map((item) => item.athleteEmail).filter(Boolean))];
    // Keep the successes of this run; the retry replaces the failed ones as they come back.
    void execute(emails, failed.length, true);
  };

  const summary = summarizeSend(run.results);
  const skippedCount = Math.max(run.skippedItems.length, 0);

  return (
    <>
      <button
        type="button"
        className={`g-btn ${tone === 'outline' ? 'g-btn-sm g-btn-accent-outline shrink-0' : 'g-btn-accent'} relative ${className}`}
        disabled={badge === 0}
        onClick={() => void openSheet()}
        data-testid="garmin-bulk-send"
        aria-label={badge > 0 ? `${t('Send to Garmin')}: ${tn(badge, '{count} workout waiting', '{count} workouts waiting')}` : t('Send to Garmin')}
        title={badge === 0 ? t('No workouts are waiting to be sent') : undefined}
      >
        <Send aria-hidden="true" />
        {t('Send to Garmin')}
        {badge > 0 ? (
          <span className={`g-num ms-1 inline-flex min-w-6 items-center justify-center rounded-full px-1.5 t-small font-bold leading-6 ${tone === 'outline' ? 'bg-[var(--g-accent)] text-[var(--g-on-accent)]' : 'bg-[var(--g-on-accent)] text-[var(--g-accent-soft)]'}`} aria-hidden="true" data-testid="garmin-bulk-count">
            {badge}
          </span>
        ) : null}
      </button>

      <Dialog open={open} onOpenChange={(next) => { if (phase !== 'sending') setOpen(next); }}>
        <DialogContent
          className="max-h-[85dvh] overflow-x-hidden overflow-y-auto border-g-hair text-g-text max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:w-full max-sm:max-w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))] sm:max-w-xl"
          dir="rtl"
        >
          <DialogHeader>
            <DialogTitle className="break-words">{t('Send pending workouts to Garmin')}</DialogTitle>
            <DialogDescription className="text-g-muted">
              {phase === 'done' ? t('Send result') : t('Each workout goes to the athlete it is assigned to.')}
            </DialogDescription>
          </DialogHeader>

          {phase === 'review' ? (
            <ReviewBody
              preview={preview}
              groups={groups}
              unchecked={unchecked}
              chosen={selection}
              loading={loadingPreview}
              error={previewError}
              onToggle={toggleAthlete}
              onAll={(on) => setUnchecked(on ? new Set() : new Set(groups.map((group) => group.key)))}
            />
          ) : null}
          {phase === 'sending' ? (
            <div className="flex flex-col gap-3" role="status" aria-live="polite">
              <div className="g-progress" aria-hidden="true">
                <span style={{ width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 5}%` }} />
              </div>
              <p className="g-num m-0 text-g-text">{t('Sending… {done} of {total}', { done: progress.done, total: progress.total })}</p>
              <p className="g-small g-muted m-0">{t('Keep this window open until it finishes.')}</p>
            </div>
          ) : null}
          {phase === 'done' ? (
            <DoneBody summary={summary.text} sent={summary.sent} failedItems={failed} skipped={run.skippedItems} skippedCount={skippedCount} error={runError} />
          ) : null}

          <DialogFooter className="gap-2">
            {phase === 'review' ? (
              <>
                <button type="button" className="g-btn" onClick={() => setOpen(false)}>{t('Cancel')}</button>
                <button type="button" className="g-btn g-btn-accent" disabled={!preview || selection.count === 0} onClick={confirmSend}>
                  <Send aria-hidden="true" />
                  {preview ? tn(selection.count, 'Send {count} workout', 'Send {count} workouts') : t('Send to Garmin')}
                </button>
              </>
            ) : null}
            {phase === 'done' ? (
              <>
                {failed.length > 0 ? (
                  <button type="button" className="g-btn g-btn-accent" onClick={retryFailed}>
                    {tn(failed.length, 'Retry {count} failed', 'Retry {count} failed')}
                  </button>
                ) : null}
                <button type="button" className="g-btn" onClick={() => setOpen(false)}>{t('Close')}</button>
              </>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ReviewBody({
  preview,
  groups,
  unchecked,
  chosen,
  loading,
  error,
  onToggle,
  onAll,
}: {
  preview: GarminSendPendingPreview | null;
  groups: ReadonlyArray<AthleteSendGroup<GarminPendingItem>>;
  unchecked: ReadonlySet<string>;
  chosen: { count: number; athletes: number };
  loading: boolean;
  error: string;
  onToggle: (key: string, on: boolean) => void;
  onAll: (on: boolean) => void;
}) {
  const skipped = useMemo(() => groupSkipped(preview?.skipped ?? []), [preview]);
  if (loading) return <p className="g-muted m-0" role="status">{t('Loading…')}</p>;
  if (error) return <p className="m-0 text-missed" role="alert">{error}</p>;
  if (!preview) return null;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p className="m-0 text-g-text" data-testid="garmin-bulk-summary">
        {t('{workouts} for {athletes}', {
          workouts: tn(preview.sendable, '{count} workout ready to send', '{count} workouts ready to send'),
          athletes: tn(groups.length, '{count} athlete', '{count} athletes'),
        })}
      </p>
      {groups.length > 1 ? (
        <div className="g-gb-pick" data-testid="garmin-bulk-pick">
          <span className="g-small g-muted g-num">{t('{checked} of {total} checked', { checked: chosen.athletes, total: groups.length })}</span>
          <span className="flex gap-1.5">
            <button type="button" className="g-btn g-btn-sm" disabled={unchecked.size === 0} onClick={() => onAll(true)}>{t('Select all')}</button>
            <button type="button" className="g-btn g-btn-sm" disabled={chosen.athletes === 0} onClick={() => onAll(false)}>{t('Clear selection')}</button>
          </span>
        </div>
      ) : null}
      {groups.length > 0 ? (
        <ul className="m-0 flex min-w-0 list-none flex-col gap-2 p-0" aria-label={t('Ready to send')}>
          {groups.map((group) => (
            <li key={group.key} className={unchecked.has(group.key) ? 'g-gb-off' : undefined}>
              <GlassCard variant="tile" padding="sm" className="flex min-w-0 items-center justify-between gap-3">
                <label className="g-gb-athlete">
                  <input type="checkbox" checked={!unchecked.has(group.key)} onChange={(event) => onToggle(group.key, event.target.checked)} />
                  <span className="min-w-0 break-words font-semibold text-g-text">{group.name}</span>
                </label>
                <span className="flex min-w-0 shrink-0 flex-col items-end text-end">
                  <span className="g-num text-g-text">{tn(group.count, '{count} workout', '{count} workouts')}</span>
                  <span className="g-small g-muted g-num">{formatDateList(group.dates)}</span>
                </span>
              </GlassCard>
            </li>
          ))}
        </ul>
      ) : null}
      {skipped.length > 0 ? (
        <section className="flex min-w-0 flex-col gap-2" aria-label={t('Will not be sent')}>
          <h3 className="g-h3 m-0 flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-partial" aria-hidden="true" />{t('Will not be sent')}</h3>
          {skipped.map((reason) => (
            <div key={reason.reason} className="flex min-w-0 flex-col gap-1">
              <span className="g-small text-partial">{reason.label}</span>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {reason.groups.map((group) => (
                  <li key={group.key} className="flex min-w-0 items-center justify-between gap-3 text-g-text-2">
                    <span className="min-w-0 break-words">{group.name}</span>
                    <span className="g-small g-muted g-num shrink-0">{tn(group.count, '{count} workout', '{count} workouts')} · {formatDateList(group.dates)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}

function DoneBody({
  summary,
  sent,
  failedItems,
  skipped,
  skippedCount,
  error,
}: {
  summary: string;
  sent: number;
  failedItems: GarminSendPendingResultItem[];
  skipped: GarminPendingSkippedItem[];
  skippedCount: number;
  error: string;
}) {
  const skippedGroups = useMemo(() => groupSkipped(skipped), [skipped]);
  return (
    <div className="flex min-w-0 flex-col gap-3" role="status" aria-live="polite">
      <p className="m-0 flex items-center gap-2 text-lg font-semibold text-g-text" data-testid="garmin-bulk-result">
        {failedItems.length === 0 && sent > 0 ? <CheckCircle2 className="h-5 w-5 shrink-0 text-actual" aria-hidden="true" /> : <AlertTriangle className="h-5 w-5 shrink-0 text-partial" aria-hidden="true" />}
        <span className="min-w-0 break-words">{summary}</span>
      </p>
      {error ? <p className="m-0 text-missed" role="alert">{error}</p> : null}
      {failedItems.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label={t('Failed')}>
          {failedItems.map((item) => (
            <li key={item.assignedWorkoutId} className="flex min-w-0 items-start justify-between gap-3 rounded-g-sm border border-missed/30 bg-missed/10 px-3 py-2">
              <span className="min-w-0 break-words text-g-text">{item.athleteName || item.athleteEmail} <span className="g-small g-muted g-num">{formatShortDate(item.date)}</span></span>
              <span className="g-small shrink-0 text-missed">{describeSendFailure(item)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {skippedCount > 0 ? (
        <p className="g-small g-muted m-0">
          {tn(skippedCount, '{count} workout was skipped', '{count} workouts were skipped')}
          {skippedGroups.length > 0 ? `: ${skippedGroups.map((group) => group.label).join(', ')}` : ''}
        </p>
      ) : null}
    </div>
  );
}
