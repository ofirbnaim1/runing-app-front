import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { t, tn } from '../../i18n/i18n.ts';
import { toApiError } from '../../api/client';
import {
  deleteAssignmentRange,
  previewDeleteAssignmentRange,
  previewShiftAssignmentRange,
  shiftAssignmentRange,
} from '../../api/range-events';
import type { AssignmentRangeOperationResponse } from '../../api/range-events-contracts';
import { DateInputField } from '../DateRangeFields';
import { SegmentedControl } from '../glass';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { createAsyncActionGate } from '../../utils/asyncActionGate';
import { PlanningNotice } from './WorkoutStructureBar';
import {
  MAX_SHIFT_DAYS,
  buildDeleteRequest,
  buildShiftRequest,
  canConfirmRange,
  clampShiftDays,
  describeGarminNote,
  describePreview,
  describeRangeSpan,
  describeShiftDays,
  resolveRangeScope,
  validateRange,
  type RangeFilter,
  type RangeOperation,
  type RangeScopeKind,
} from './range-ops';
import { searchPicksMissing, withSearchPicks } from './copy-week';
import { SearchAthletePicks, type SearchAthletePick } from './SearchAthletePicks';

// "Select range" sheet on Scheduled workouts: pick the days (from / to), choose "Move by N days" or
// "Delete", read the live preview ("3 workouts will move · 1 completed stays in place") and confirm
// in the sheet. Deleting asks a second time inside the sheet. The page shows the result toast with Undo.

export type RangeOpsOutcome = {
  operation: RangeOperation;
  days: number;
  response: AssignmentRangeOperationResponse;
};

export type RangeOpsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  owner: { clubId: string; coachEmail: string };
  initialFrom: string;
  initialTo: string;
  /** The page's athlete / group filter; "Only {name}" scopes to it. */
  filter: RangeFilter;
  /** Name of the filtered athlete or group, '' without a filter. */
  filterLabel: string;
  /** Several athletes in the board search: a checkbox each, only the checked ones change. */
  searchPicks?: ReadonlyArray<SearchAthletePick>;
  onDone: (outcome: RangeOpsOutcome) => void;
};

type PreviewState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: AssignmentRangeOperationResponse }
  | { status: 'error'; message: string };

export function RangeOpsDialog({ open, onOpenChange, owner, initialFrom, initialTo, filter: pageFilter, filterLabel, searchPicks = [], onDone }: RangeOpsDialogProps) {
  const hasFilter = Object.keys(resolveRangeScope('filter', pageFilter)).length > 0;
  const [picked, setPicked] = useState<string[]>([]);
  const filter = withSearchPicks(pageFilter, picked);
  const [operation, setOperation] = useState<RangeOperation>('shift');
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [days, setDays] = useState(1);
  const [scope, setScope] = useState<RangeScopeKind>('club');
  const [preview, setPreview] = useState<PreviewState>({ status: 'idle' });
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const gateRef = useRef(createAsyncActionGate());

  useEffect(() => {
    if (!open) return;
    setOperation('shift');
    setFrom(initialFrom);
    setTo(initialTo);
    setDays(1);
    setScope(hasFilter ? 'filter' : 'club');
    setPicked(searchPicks.map((pick) => pick.id));
    setPreview({ status: 'idle' });
    setConfirming(false);
    setSubmitting(false);
    setError('');
    // Every opening starts from the selected days.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFrom, initialTo]);

  const rangeProblem = validateRange(from, to);
  const shiftBlocked = operation === 'shift' && days === 0;
  const picksMissing = searchPicksMissing(pageFilter, scope, picked);
  const previewKey = rangeProblem || shiftBlocked || picksMissing ? '' : `${operation}|${from}|${to}|${operation === 'shift' ? days : 0}|${scope}|${picked.join(',')}`;

  // Live counts from the server's dry run, a moment after the last change.
  useEffect(() => {
    if (!open || !previewKey) {
      setPreview({ status: 'idle' });
      return undefined;
    }
    let cancelled = false;
    setPreview({ status: 'loading' });
    setConfirming(false);
    const timer = setTimeout(() => {
      const request = operation === 'shift'
        ? previewShiftAssignmentRange(buildShiftRequest({ owner, from, to, days, scope, filter }))
        : previewDeleteAssignmentRange(buildDeleteRequest({ owner, from, to, scope, filter }));
      request
        .then((data) => {
          if (!cancelled) setPreview({ status: 'ready', data });
        })
        .catch((err) => {
          if (!cancelled) setPreview({ status: 'error', message: toApiError(err).message });
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // previewKey captures every input of the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, previewKey, owner.clubId, owner.coachEmail]);

  const ready = preview.status === 'ready' ? preview.data : null;
  const canConfirm = canConfirmRange(ready, days, operation) && !submitting && !picksMissing;
  const span = describeRangeSpan(from, to);
  const garminNote = ready ? describeGarminNote(ready) : '';

  const run = () => gateRef.current.run(async () => {
    if (!canConfirm) return;
    try {
      setSubmitting(true);
      setError('');
      const response = operation === 'shift'
        ? await shiftAssignmentRange(buildShiftRequest({ owner, from, to, days, scope, filter }))
        : await deleteAssignmentRange(buildDeleteRequest({ owner, from, to, scope, filter }));
      onDone({ operation, days, response });
      onOpenChange(false);
    } catch (err) {
      setError(toApiError(err).message);
      setConfirming(false);
    } finally {
      setSubmitting(false);
    }
  });

  const onPrimary = () => {
    if (operation === 'delete' && !confirming) {
      setConfirming(true);
      return;
    }
    void run();
  };

  const affected = ready?.affectedCount ?? 0;
  const primaryLabel = useMemo(() => {
    if (submitting) return operation === 'shift' ? t('Moving...') : t('Deleting...');
    if (operation === 'shift') return affected > 0 ? tn(affected, 'Move {count} workout', 'Move {count} workouts') : t('Move workouts');
    if (confirming) return t('Yes, delete {count}', { count: affected });
    return affected > 0 ? tn(affected, 'Delete {count} workout', 'Delete {count} workouts') : t('Delete workouts');
  }, [affected, confirming, operation, submitting]);

  const scopeOptions: Array<{ value: RangeScopeKind; label: string }> = [
    { value: 'filter', label: t('Only {name}', { name: filterLabel || t('this selection') }) },
    { value: 'club', label: t('Whole club') },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md" data-testid="range-ops-dialog">
        <DialogHeader>
          <DialogTitle>{t('Selected days')}</DialogTitle>
          <DialogDescription className="text-g-muted">
            {t('Move or delete the open workouts in these days. Completed workouts never move or disappear.')}
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <DateInputField label="First day" value={from} onChange={setFrom} clearable={false} />
            <DateInputField label="Last day" value={to} onChange={setTo} clearable={false} />
          </div>
          {rangeProblem && (from || to) ? <p className="g-small m-0 text-missed" role="alert">{rangeProblem}</p> : null}

          <SegmentedControl
            ariaLabel={t('Action')}
            value={operation}
            onChange={(next: RangeOperation) => { setOperation(next); setConfirming(false); }}
            options={[{ value: 'shift', label: t('Move') }, { value: 'delete', label: t('Delete') }]}
            className="g-seg-touch self-start"
          />

          {operation === 'shift' ? (
            <div className="flex min-w-0 flex-col gap-2" data-testid="range-shift-stepper">
              <span className="g-field-label" id="range-shift-days-label">{t('Move by')}</span>
              <div className="flex min-w-0 items-center justify-between gap-2" role="group" aria-labelledby="range-shift-days-label">
                <button type="button" className="g-icon-btn" aria-label={t('One day earlier')} onClick={() => setDays((value) => clampShiftDays(value - 1))} disabled={days <= -MAX_SHIFT_DAYS}>
                  <Minus aria-hidden="true" />
                </button>
                <span className="g-h3 g-num min-w-0 truncate text-center" aria-live="polite">
                  {days === 0 ? t('Choose how many days') : describeShiftDays(days)}
                </span>
                <button type="button" className="g-icon-btn" aria-label={t('One day later')} onClick={() => setDays((value) => clampShiftDays(value + 1))} disabled={days >= MAX_SHIFT_DAYS}>
                  <Plus aria-hidden="true" />
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="g-btn g-btn-sm" onClick={() => setDays(-7)}>{t('A week earlier')}</button>
                <button type="button" className="g-btn g-btn-sm" onClick={() => setDays(7)}>{t('A week later')}</button>
              </div>
            </div>
          ) : null}

          {hasFilter ? (
            <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
              <legend className="g-field-label mb-2">{t('Whose workouts')}</legend>
              {scopeOptions.map((option) => (
                <Fragment key={option.value}>
                  <label
                    className={`flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-g-md border px-3.5 py-2 ${scope === option.value ? 'border-g-accent/50 bg-actual/10' : 'border-g-hair bg-white/[0.03] hover:bg-white/5'}`}
                  >
                    <input
                      type="radio"
                      name="range-ops-scope"
                      checked={scope === option.value}
                      onChange={() => setScope(option.value)}
                      className="h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
                    />
                    <span className="min-w-0 flex-1 break-words text-sm text-g-text">{option.label}</span>
                  </label>
                  {option.value === 'filter' && scope === 'filter' && searchPicks.length > 1 ? (
                    <SearchAthletePicks athletes={searchPicks} picked={picked} onChange={setPicked} name="range-ops-pick" />
                  ) : null}
                </Fragment>
              ))}
            </fieldset>
          ) : (
            <p className="g-small g-sub m-0">{t('Everyone in the club. Search a name or filter by an athlete or a group to change only theirs.')}</p>
          )}

          <div className="g-tile flex min-w-0 flex-col gap-1.5" data-testid="range-preview" aria-live="polite">
            <span className="g-label">{span || t('Selected days')}</span>
            {preview.status === 'loading' ? <p className="g-small g-muted m-0">{t('Counting...')}</p> : null}
            {preview.status === 'idle' ? (
              <p className="g-small g-muted m-0">{shiftBlocked ? t('Choose how many days to move.') : t('Pick the days to see what changes.')}</p>
            ) : null}
            {preview.status === 'error' ? <p className="g-small m-0 text-missed">{preview.message}</p> : null}
            {ready ? <p className="m-0 break-words text-sm font-medium text-g-text">{describePreview(operation, ready)}</p> : null}
            {ready && garminNote ? <p className="g-small g-muted m-0">{garminNote}</p> : null}
          </div>

          {confirming && operation === 'delete' ? (
            <div className="flex min-w-0 flex-col gap-1 rounded-g-md border border-missed/40 bg-missed/10 p-3" role="alert" data-testid="range-delete-confirm">
              <p className="m-0 text-sm font-medium text-g-text">
                {tn(affected, 'Delete {count} workout on {span}?', 'Delete {count} workouts on {span}?', { span })}
              </p>
              <p className="g-small g-sub m-0">{t('Workouts already on a watch are removed from it. You can undo this right after.')}</p>
            </div>
          ) : null}
          {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}
        </div>

        <DialogFooter className="gap-2">
          <button type="button" className="g-btn" onClick={() => (confirming ? setConfirming(false) : onOpenChange(false))} disabled={submitting}>
            {confirming ? t('Keep them') : t('Cancel')}
          </button>
          <button type="button" className="g-btn g-btn-accent" onClick={onPrimary} disabled={!canConfirm}>
            {operation === 'delete' ? <Trash2 aria-hidden="true" /> : null}
            {primaryLabel}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
