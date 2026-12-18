import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { toApiError, clearApiCache } from '../../api/client';
import { moveMyPlannedWorkoutToToday } from '../../api/runcompare';
import { t } from '../../i18n/i18n.ts';
import { BottomSheet } from '../ui/bottom-sheet';
import { breakAtJoints } from '../brand/FitOneLine';
import { todayIsoDate } from '../planning/assignment-board';
import {
  moveConfirmBody,
  moveConfirmTitleParts,
  moveOfferLine,
  moveResultMessage,
  moveWarningText,
} from '../../utils/moveToToday.ts';

export type MoveToTodayOutcome = { message: string; failed: boolean; retry: () => void };

/**
 * The athlete's own "move to today", at the top of the "Your run" card: one line, one small button, and a confirm
 * sheet (a bottom sheet on the phone, a dialog on the computer). The server decides who may move (`canMoveToToday`)
 * and answers with the workout on its new day; a failed send to the watch does not undo the move.
 */
export function MoveToTodaySection({ workout, onMoved }: { workout: AssignedWorkout; onMoved: (updated: AssignedWorkout, outcome: MoveToTodayOutcome) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!workout.canMoveToToday) return null;

  const sendsToWatch = Boolean(workout.moveToTodaySendsToWatch);
  const warning = workout.moveToTodayWarning ?? null;
  const code = (workout.code || workout.name || '').trim();
  const title = moveConfirmTitleParts();

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await moveMyPlannedWorkoutToToday(workout.assignedWorkoutId);
      clearApiCache();
      setOpen(false);
      onMoved(result.workout, {
        message: moveResultMessage(result.watchDelivery),
        failed: result.watchDelivery === 'failed',
        retry: () => { void retryOnToday(result.workout, onMoved); },
      });
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col items-start gap-2" data-testid="move-to-today">
      <p className="g-small g-sub m-0" data-testid="move-to-today-line">{moveOfferLine(sendsToWatch)}</p>
      <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={() => { setError(''); setOpen(true); }} data-testid="move-to-today-button">
        {t('Move to today')}
      </button>
      <BottomSheet
        open={open}
        onOpenChange={(next) => { if (!busy) setOpen(next); }}
        size="md"
        data-testid="move-to-today-sheet"
        title={(
          <span data-testid="move-to-today-title">
            {title.before}
            <bdi dir="ltr" className="g-num" style={{ overflowWrap: 'normal' }}>{breakAtJoints(code)}</bdi>
            {title.after}
          </span>
        )}
        description={moveConfirmBody(workout.scheduledDate, todayIsoDate(), sendsToWatch)}
        footer={(
          <>
            <button type="button" className="g-btn" onClick={() => setOpen(false)} disabled={busy} data-testid="move-to-today-cancel">{t('Cancel')}</button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void run()} disabled={busy} data-testid="move-to-today-confirm">
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
              {t('Move to today')}
            </button>
          </>
        )}
      >
        <div className="flex min-w-0 flex-col gap-3">
          {warning ? (
            <p className="m-0 break-words rounded-g-md border border-partial/40 bg-partial/10 px-4 py-3 t-small text-g-text" role="status" data-testid="move-to-today-warning" data-kind={warning.kind}>
              {moveWarningText(warning)}
            </p>
          ) : null}
          {error ? <p role="alert" className="m-0 t-small text-missed">{error}</p> : null}
        </div>
      </BottomSheet>
    </div>
  );
}

// The retry after a failed send: the same call again; the workout is on today, so the server only sends it again.
async function retryOnToday(workout: AssignedWorkout, onMoved: (updated: AssignedWorkout, outcome: MoveToTodayOutcome) => void) {
  try {
    const result = await moveMyPlannedWorkoutToToday(workout.assignedWorkoutId);
    clearApiCache();
    onMoved(result.workout, {
      message: moveResultMessage(result.watchDelivery),
      failed: result.watchDelivery === 'failed',
      retry: () => { void retryOnToday(result.workout, onMoved); },
    });
  } catch (err) {
    onMoved(workout, { message: toApiError(err).message, failed: true, retry: () => { void retryOnToday(workout, onMoved); } });
  }
}
