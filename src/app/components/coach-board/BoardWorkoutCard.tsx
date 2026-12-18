import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowLeftRight, Check, ChevronLeft, Copy, FileText, Loader2, Pencil, Plus, RefreshCw, Send, Star, Trash2, Undo2, X } from 'lucide-react';
import type { AssignedWorkout, WorkoutStep } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatPace, formatPlannedDistance } from '../../utils/formatters';
import { BottomSheet } from '../glass';
import { canEditAssignmentContent, isOnAthleteWatch } from '../planning/assignment-edit';
import { DayPicker } from '../planning/DayPicker';
import { canToggleKeySession, getKeySessionMenuLabel, isKeySession } from '../planning/key-session';
import { formatDayLabel } from '../planning/schedule-weeks';
import { blocksCode, blocksToSteps, stepsToBlocks, type WorkoutBlock } from '../planning/workout-blocks';
import { toPlanSteps } from '../planning/workout-builder-state';
import { liveWorkoutCode } from '../planning/workout-code';
import { cn } from '../ui/utils';
import type { AthletePaceContext } from './athlete-estimate';
import { AssignEditLayer } from './AssignEditLayer';
import { availableBoardActions, canSendToGarmin, type BoardMenuAction } from './board-actions';
import { cellSummary } from './board-cell';
import type { BoardChip } from './board-grid';
import { GarminChipMark, TONE_DOT, TONE_TEXT } from './BoardChipParts';
import { MovedByAthleteChip } from '../planning/MovedByAthleteChip';
import { ActualTable, PlanTable, type LensPlanTable, type LensTable } from './BoardFitLens';
import { WorkoutTypeTag } from './LibraryRecipeCard';
import { libraryItemType } from './library-search';
import { typeColor } from './mobile-board';
import { describeRunCode, type AutofillSuggestion, type QualityCustom } from './week-autofill.ts';
import { breakAtJoints, FitOneLine } from '../brand/FitOneLine';

// The one workout card on the board (approved sketch, 2026-10-31), the same on the phone and on desktop: a click, a
// right-click or a tap on a workout opens it. The athlete's paces for the workout; עריכה (the one editor as a layer)
// and שליחה ל-Garmin while it waits to be sent; then הזזה ליום אחר (a small day sheet), החלפת אימון, שכפול, הסרה
// (with an undo in the toast). The card stays open under the editor and the day sheet, and after a save or a move.
// A finished workout is locked: its details, and שכפול to any athlete and day ahead (also in another week).

export type BoardWorkoutCardProps = {
  chip: BoardChip<AssignedWorkout> | null;
  athleteName: string;
  pace?: AthletePaceContext;
  today: string;
  /** The board lens's table for this workout: its parts at the athlete's paces, or a done run's laps. */
  planTable: LensTable | null;
  onClose: () => void;
  /** Details, replace, duplicate, back to draft, remove. */
  onAction: (action: Exclude<BoardMenuAction, 'move'>, assignment: AssignedWorkout) => void;
  onMove: (assignment: AssignedWorkout, date: string) => void;
  /** Load warnings of moving to a day: the same text the desktop drag tooltip shows. */
  moveWarnings?: (assignment: AssignedWorkout, date: string) => string[];
  /** The easy run on that day this one can join (owner 2026-11-28), or null: the move sheet then offers the merge too. */
  mergeTarget?: (assignment: AssignedWorkout, date: string) => AssignedWorkout | null;
  onMerge?: (assignment: AssignedWorkout, into: AssignedWorkout) => void;
  /** Saves the edited workout for this athlete; resolves to an error message, '' when saved. */
  onSaveEdit: (assignment: AssignedWorkout, blocks: WorkoutBlock[]) => Promise<string>;
  /** Saves the coach's notes for this athlete's workout; resolves to an error message, '' when saved. */
  onSaveNotes: (assignment: AssignedWorkout, notes: string) => Promise<string>;
  onSend: (assignment: AssignedWorkout) => Promise<void>;
  onToggleKey: (assignment: AssignedWorkout) => void;
  onAddAnother: (chip: BoardChip<AssignedWorkout>) => void;
};

export function BoardWorkoutCard({
  chip, athleteName, pace, today, planTable, onClose, onAction, onMove, moveWarnings, mergeTarget, onMerge, onSaveEdit, onSaveNotes, onSend, onToggleKey, onAddAnother,
}: BoardWorkoutCardProps) {
  // The layers keep what they show while they close, so they leave as they were.
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [moving, setMoving] = useState(false);
  const [moveDay, setMoveDay] = useState('');
  const [sending, setSending] = useState(false);
  const [shownId, setShownId] = useState(chip?.id ?? '');
  if ((chip?.id ?? '') !== shownId) {
    setShownId(chip?.id ?? '');
    setEditing(false);
    setMoving(false);
    setSaveError('');
  }

  const assignment = chip?.assignment ?? null;
  const steps = (assignment?.resolvedSteps ?? []) as WorkoutStep[];
  const blocks = useMemo(() => (assignment ? stepsToBlocks(steps) : null), [assignment, steps]);
  if (!chip || !assignment) return null;

  const actions = availableBoardActions(assignment, chip.pending, today);
  const ahead = chip.date >= today;
  const canEdit = !chip.pending && ahead && canEditAssignmentContent(assignment) && blocks !== null;
  const canSend = !chip.pending && canSendToGarmin(assignment, today);
  const onWatch = isOnAthleteWatch(assignment);
  const code = liveWorkoutCode({ ...assignment, steps }) || chip.name;
  const type = libraryItemType({ name: assignment.name, workoutType: assignment.workoutType, steps });
  const summary = cellSummary({ steps, code, pace, estimatedMeters: assignment.estimatedDistanceMeters });
  const day = formatDayLabel(chip.date);

  const send = async () => {
    setSending(true);
    try {
      await onSend(assignment);
    } finally {
      setSending(false);
    }
  };
  const save = async (next: WorkoutBlock[]) => {
    if (JSON.stringify(next) === JSON.stringify(blocks)) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setSaveError('');
    const error = await onSaveEdit(assignment, next);
    setSaving(false);
    if (error) setSaveError(error);
    else setEditing(false);
  };
  const openMove = () => {
    setMoveDay(chip.date);
    setMoving(true);
  };

  const showsPlan = Boolean(planTable && planTable.kind !== 'actual' && !chip.pending);

  return (
    <>
      <BottomSheet
        open
        onOpenChange={(open) => { if (!open) onClose(); }}
        title={<FitOneLine minPx={11} dir="ltr">{breakAtJoints(code)}</FitOneLine>}
        description={`${athleteName} · ${day}`}
        size="lg"
        side
        className="g-workout-card"
        data-testid="board-workout-card"
      >
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className={cn('inline-flex items-center gap-1 t-small font-medium', TONE_TEXT[chip.tone])} data-testid="board-workout-card-status">
              <span className={cn('h-2 w-2 rounded-full', TONE_DOT[chip.tone])} aria-hidden="true" />
              {chip.statusLabel}
            </span>
            <GarminChipMark assignment={assignment} />
            <MovedByAthleteChip assignment={assignment} athleteName={athleteName} />
            <span className="inline-flex" style={{ '--type': typeColor(type) } as CSSProperties}><WorkoutTypeTag workoutType={type} className="g-mboard-type" /></span>
            {/* The km and pace sit once, in the paces' summary (main part · whole workout); here only without it. */}
            {!showsPlan && summary.meters != null ? <span className="g-num t-small text-g-text-2">{formatPlannedDistance(summary.meters / 1000)}</span> : null}
            {!showsPlan && summary.mainPace != null ? <span className="g-num t-small text-g-muted">{formatPace(summary.mainPace)}</span> : null}
          </div>

          {/* A run already done shows its laps against the target, as the computer's lens does. */}
          {planTable?.kind === 'actual' ? <ActualTable table={planTable} /> : showsPlan ? (
            <section className="flex min-w-0 flex-col gap-2" aria-label={t('Paces of {name}', { name: athleteName })}>
              <span className="t-small font-semibold text-g-text">{t('Paces of {name}', { name: athleteName })}</span>
              <PlanTable table={planTable} cards single />
            </section>
          ) : null}
          <CardNotes key={chip.id} assignment={assignment} editable={canEdit} onSave={onSaveNotes} />
          {canEdit && onWatch ? (
            <p className="g-edit-layer-note m-0" data-testid="board-workout-card-watch">{t('The workout is already on the watch. Editing updates it there.')}</p>
          ) : null}

          {canEdit || canSend ? (
            <div className="g-workout-card-acts">
              {canEdit ? (
                <button type="button" className={cn('g-btn', canSend ? '' : 'g-btn-accent')} onClick={() => { setSaveError(''); setEditing(true); }} data-testid="board-workout-card-edit">
                  <Pencil size={16} aria-hidden="true" /> {t('Edit')}
                </button>
              ) : null}
              {canSend ? (
                <button type="button" className="g-btn g-btn-accent" onClick={() => void send()} disabled={sending} data-testid="board-workout-card-send">
                  {sending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
                  {sending ? t('Sending…') : t('Send to Garmin')}
                </button>
              ) : null}
            </div>
          ) : null}

          {/* One list in the order a coach thinks: the details, the day, the workout itself, then its marks. Remove sits
              alone at the end. Only rows that open something carry the chevron. */}
          <ul className="g-mboard-list m-0 list-none p-0" data-testid="board-workout-card-actions">
            {actions.includes('open') ? <CardRow icon={<FileText size={16} />} label={t('Workout details')} onClick={() => onAction('open', assignment)} testId="board-workout-card-details" /> : null}
            {actions.includes('move') ? <CardRow icon={<ArrowLeftRight size={16} />} label={t('Move to a different day')} onClick={openMove} testId="board-workout-card-move" /> : null}
            {actions.includes('replace') ? <CardRow icon={<RefreshCw size={16} />} label={t('Replace workout')} onClick={() => onAction('replace', assignment)} testId="board-workout-card-replace" /> : null}
            {actions.includes('duplicate') ? <CardRow icon={<Copy size={16} />} label={t('Duplicate')} onClick={() => onAction('duplicate', assignment)} testId="board-workout-card-duplicate" /> : null}
            {ahead ? <CardRow icon={<Plus size={16} />} label={t('Add another workout on this day')} onClick={() => onAddAnother(chip)} testId="board-workout-card-add" /> : null}
            {!chip.pending && canToggleKeySession(assignment) ? (
              <CardRow icon={<Star size={16} />} label={getKeySessionMenuLabel(isKeySession(assignment))} toggle onClick={() => onToggleKey(assignment)} testId="board-workout-card-key" />
            ) : null}
            {actions.includes('draft') ? <CardRow icon={<Undo2 size={16} />} label={t('Back to draft (off Garmin)')} toggle onClick={() => onAction('draft', assignment)} /> : null}
          </ul>
          {actions.includes('remove') ? (
            <ul className="g-mboard-list m-0 list-none p-0" data-testid="board-workout-card-danger">
              <CardRow icon={<Trash2 size={16} />} label={t('Remove')} danger onClick={() => onAction('remove', assignment)} testId="board-workout-card-remove" />
            </ul>
          ) : null}
        </div>
      </BottomSheet>

      {blocks ? (
        <AssignEditLayer
          open={editing}
          scope={t('The workout of {name} · {day}', { name: athleteName, day })}
          note={onWatch ? t('The workout is already on the watch. Saving updates it there.') : undefined}
          workoutType={assignment.workoutType ?? ''}
          code={code}
          blocks={blocks}
          pace={pace ?? { anchors: null }}
          paceName={athleteName}
          saving={saving}
          error={saveError}
          onCancel={() => setEditing(false)}
          onSave={(next) => void save(next)}
        />
      ) : null}

      <BottomSheet
        open={moving}
        onOpenChange={setMoving}
        size="sm"
        title={t('Move to a different day')}
        description={<>{athleteName} · <bdi dir="ltr">{code}</bdi></>}
        data-testid="board-workout-move"
        footer={(
          <>
            <button type="button" className="g-btn" onClick={() => setMoving(false)}>{t('Cancel')}</button>
            <button
              type="button"
              className="g-btn g-btn-accent"
              disabled={!moveDay || moveDay === chip.date}
              onClick={() => { setMoving(false); onMove(assignment, moveDay); }}
              data-testid="board-workout-move-go"
            >
              {!moveDay || moveDay === chip.date ? t('Pick a day') : t('Move it to {day}', { day: formatDayLabel(moveDay) })}
            </button>
          </>
        )}
      >
        <DayPicker
          label={t('Day')}
          value={moveDay}
          onChange={setMoveDay}
          today={today}
          isDisabled={(date) => date < today}
          hint={t('Current day: {day}', { day })}
        />
        {(moveWarnings?.(assignment, moveDay) ?? []).map((warning) => (
          <p key={warning} className="g-small m-0 mt-2 text-partial" data-testid="move-load-warning">⚠ {warning}</p>
        ))}
        {(() => {
          // The picked day holds an easy run this one can join: one run instead of two (the drag on the computer
          // does it with a drop right on that run).
          const into = moveDay && onMerge ? mergeTarget?.(assignment, moveDay) ?? null : null;
          if (!into) return null;
          return (
            <button
              type="button"
              className="g-btn mt-3 w-full min-w-0"
              onClick={() => { setMoving(false); onMerge?.(assignment, into); }}
              data-testid="board-workout-merge"
            >
              {t('Merge into one run with')} <bdi dir="ltr">{liveWorkoutCode({ ...into, steps: (into.resolvedSteps ?? []) as WorkoutStep[] })}</bdi>
            </button>
          );
        })()}
      </BottomSheet>
    </>
  );
}

export type BoardProposalCardProps = {
  /** The system's key session on the open day, or null when no card is open. */
  run: AutofillSuggestion | null;
  athleteName: string;
  pace?: AthletePaceContext;
  /** Its steps: the coach's version for this athlete, else its Library (or catalog) workout. */
  steps: WorkoutStep[];
  planTable: LensPlanTable | null;
  /** The days it can move to: the week's free days, its own day included. */
  days: readonly string[];
  today: string;
  /** Its athlete's suggestions are being approved or rejected. */
  busy: boolean;
  onClose: () => void;
  /** עריכה: the coach's version for this athlete, kept in the suggestion until it is approved. */
  onSaveEdit: (custom: QualityCustom) => void;
  onMove: (date: string) => void;
  onApprove: () => void;
  onReject: () => void;
  onReplace?: () => void;
  onDuplicate?: () => void;
  /** The Library workout's notes, shown and edited in עריכה until the coach writes his own. */
  libraryNotes?: string;
};

/**
 * The same card for the system's key session (a dotted ghost on the board): עריכה keeps the change in the suggestion,
 * אישור ההצעה makes it a workout waiting to be sent, and דחיית ההצעה rejects this day only (with an undo).
 */
export function BoardProposalCard({
  run, athleteName, pace, steps, planTable, days, today, busy, onClose, onSaveEdit, onMove, onApprove, onReject, onReplace, onDuplicate, libraryNotes,
}: BoardProposalCardProps) {
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [moveDay, setMoveDay] = useState('');
  const id = run ? `${athleteName}|${run.id}|${run.templateId ?? ''}` : '';
  const [shownId, setShownId] = useState(id);
  if (id !== shownId) {
    setShownId(id);
    setEditing(false);
    setMoving(false);
  }

  const blocks = useMemo(() => stepsToBlocks(steps), [steps]);
  if (!run) return null;

  // An easy or long run by kilometres has no Library code or type of its own: its kind and the library's code for it.
  const workoutType = run.workoutType ?? (run.kind === 'quality' ? '' : run.kind);
  const code = run.code || run.name || (run.kind === 'quality' ? '' : describeRunCode(run.kind, run.km));
  const day = formatDayLabel(run.date);
  const type = libraryItemType({ name: run.name ?? code, workoutType, steps });
  const summary = cellSummary({ steps, code, pace, estimatedMeters: run.km * 1000 });
  const canMove = days.some((date) => date !== run.date);

  // The notes the editor opens with: the coach's own for this athlete, else the Library workout's.
  const shownNotes = run.custom?.notes ?? libraryNotes ?? '';
  const save = (next: WorkoutBlock[], nextNotes: string | undefined) => {
    setEditing(false);
    const blocksChanged = JSON.stringify(next) !== JSON.stringify(blocks);
    const notes = (nextNotes ?? '').trim();
    const notesChanged = notes !== shownNotes.trim();
    if (!blocksChanged && !notesChanged) return;
    const nextCode = blocksChanged ? blocksCode(workoutType, next) : run.custom?.code ?? run.code ?? code;
    onSaveEdit({
      name: blocksChanged ? nextCode || run.name || code : run.custom?.name ?? run.name ?? code,
      code: nextCode,
      steps: blocksChanged || !run.custom ? toPlanSteps(blocksToSteps(next)) : run.custom.steps,
      ...(notesChanged || run.custom?.notes !== undefined ? { notes } : {}),
    });
  };
  const openMove = () => {
    setMoveDay(run.date);
    setMoving(true);
  };

  return (
    <>
      <BottomSheet
        open
        onOpenChange={(open) => { if (!open) onClose(); }}
        title={<FitOneLine minPx={11} dir="ltr">{breakAtJoints(code)}</FitOneLine>}
        description={`${athleteName} · ${day}`}
        size="lg"
        className="g-workout-card"
        data-testid="board-proposal-card"
      >
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 t-small font-medium text-g-text-2" data-testid="board-proposal-card-status">
              <span className="h-2.5 w-2.5 rounded-full border-[1.5px] border-dotted border-g-accent" aria-hidden="true" />
              {t('System suggestion')}
            </span>
            <span className="inline-flex" style={{ '--type': typeColor(type) } as CSSProperties}><WorkoutTypeTag workoutType={type} className="g-mboard-type" /></span>
            {!(planTable && planTable.steps.length > 0) && summary.meters != null ? <span className="g-num t-small text-g-text-2">{formatPlannedDistance(summary.meters / 1000)}</span> : null}
            {!(planTable && planTable.steps.length > 0) && summary.mainPace != null ? <span className="g-num t-small text-g-muted">{formatPace(summary.mainPace)}</span> : null}
            {run.custom ? <span className="t-small text-g-muted" data-testid="board-proposal-card-custom">{t('Your version for this athlete')}</span> : null}
          </div>

          {planTable && planTable.steps.length > 0 ? (
            <section className="flex min-w-0 flex-col gap-2" aria-label={t('Paces of {name}', { name: athleteName })}>
              <span className="t-small font-semibold text-g-text">{t('Paces of {name}', { name: athleteName })}</span>
              <PlanTable table={planTable} cards />
            </section>
          ) : (
            <span className="t-small text-g-muted">{t('No structure for this workout')}</span>
          )}

          {/* The notes the athlete will read once approved; עריכה changes them. */}
          {shownNotes.trim() ? (
            <section className="g-workout-card-notes" aria-label={t('Coach notes')} data-testid="board-proposal-card-notes">
              <span className="t-small font-semibold text-g-text">{t('Coach notes')}</span>
              <p className="g-workout-card-notes-text m-0">{shownNotes.trim()}</p>
            </section>
          ) : null}

          <div className="g-workout-card-acts">
            {blocks ? (
              <button type="button" className="g-btn" onClick={() => setEditing(true)} data-testid="board-proposal-card-edit">
                <Pencil size={16} aria-hidden="true" /> {t('Edit')}
              </button>
            ) : null}
            <button type="button" className="g-btn g-btn-accent" onClick={onApprove} disabled={busy} data-testid="board-proposal-card-approve">
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
              {t('Approve suggestion')}
            </button>
          </div>

          <ul className="g-mboard-list m-0 list-none p-0" data-testid="board-proposal-card-actions">
            {canMove ? <CardRow icon={<ArrowLeftRight size={16} />} label={t('Move to a different day')} onClick={openMove} testId="board-proposal-card-move" /> : null}
            {onReplace ? <CardRow icon={<RefreshCw size={16} />} label={t('Replace workout')} onClick={onReplace} testId="board-proposal-card-replace" /> : null}
            {onDuplicate ? <CardRow icon={<Copy size={16} />} label={t('Duplicate')} onClick={onDuplicate} testId="board-proposal-card-duplicate" /> : null}
            <CardRow icon={<X size={16} />} label={t('Reject suggestion')} danger disabled={busy} onClick={onReject} testId="board-proposal-card-reject" />
          </ul>
        </div>
      </BottomSheet>

      {blocks ? (
        <AssignEditLayer
          open={editing}
          scope={t('The workout of {name} · {day}', { name: athleteName, day })}
          note={t('This is a suggestion. The change is saved in it and sent only after approval.')}
          workoutType={workoutType}
          code={code}
          blocks={blocks}
          notes={shownNotes}
          pace={pace ?? { anchors: null }}
          paceName={athleteName}
          onCancel={() => setEditing(false)}
          onSave={save}
        />
      ) : null}

      <BottomSheet
        open={moving}
        onOpenChange={setMoving}
        size="sm"
        title={t('Move to a different day')}
        description={<>{athleteName} · <bdi dir="ltr">{code}</bdi></>}
        data-testid="board-proposal-move"
        footer={(
          <>
            <button type="button" className="g-btn" onClick={() => setMoving(false)}>{t('Cancel')}</button>
            <button
              type="button"
              className="g-btn g-btn-accent"
              disabled={!moveDay || moveDay === run.date}
              onClick={() => { setMoving(false); onMove(moveDay); }}
              data-testid="board-proposal-move-go"
            >
              {!moveDay || moveDay === run.date ? t('Pick a day') : t('Move it to {day}', { day: formatDayLabel(moveDay) })}
            </button>
          </>
        )}
      >
        {/* A suggestion stays in its week, on a free day. */}
        <DayPicker
          label={t('Day')}
          value={moveDay}
          onChange={setMoveDay}
          today={today}
          isDisabled={(date) => !days.includes(date)}
          hint={t('Current day: {day}', { day })}
        />
      </BottomSheet>
    </>
  );
}

// The coach's notes, as the athlete reads them (and the watch, under the description; the card's watch note says a save updates it). The Library and
// the assign flow fill them in, so the card shows them and lets the coach fix them in place before the run.
function CardNotes({ assignment, editable, onSave }: {
  assignment: AssignedWorkout;
  editable: boolean;
  onSave: (assignment: AssignedWorkout, notes: string) => Promise<string>;
}) {
  const saved = (assignment.notes ?? '').trim();
  // null = reading; a string = the draft being edited.
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  if (!saved && !editable) return null;

  const save = async () => {
    const next = (draft ?? '').trim();
    if (next === saved) {
      setDraft(null);
      return;
    }
    setSaving(true);
    setError('');
    const message = await onSave(assignment, next);
    setSaving(false);
    if (message) setError(message);
    else setDraft(null);
  };

  return (
    <section className="g-workout-card-notes" aria-label={t('Coach notes')} data-testid="board-workout-card-notes">
      <div className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 flex-1 t-small font-semibold text-g-text">{t('Coach notes')}</span>
        {editable && draft === null ? (
          <button type="button" className="g-btn g-btn-sm" onClick={() => { setError(''); setDraft(saved); }} data-testid="board-workout-card-notes-edit">
            {saved ? <Pencil size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
            {saved ? t('Edit') : t('Add notes')}
          </button>
        ) : null}
      </div>
      {draft === null ? (
        saved
          ? <p className="g-workout-card-notes-text m-0" data-testid="board-workout-card-notes-text">{saved}</p>
          : <p className="g-small g-muted m-0">{t('No notes. The athlete sees only the workout.')}</p>
      ) : (
        <>
          <textarea
            className="g-input g-af-notes-input"
            rows={4}
            maxLength={2000}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t('What should the athlete know about this workout?')}
            aria-label={t('Coach notes')}
            autoFocus
            data-testid="board-workout-card-notes-input"
          />
          {error ? <p className="g-edit-layer-error m-0" role="alert">{error}</p> : null}
          <div className="g-workout-card-acts">
            <button type="button" className="g-btn" onClick={() => { setDraft(null); setError(''); }} disabled={saving}>{t('Cancel')}</button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={saving} data-testid="board-workout-card-notes-save">
              {saving ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
              {saving ? t('Saving…') : t('Save')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** `toggle` and `danger` rows act in place, so they carry no chevron. */
function CardRow({ label, icon, danger = false, toggle = false, disabled = false, onClick, testId }: { label: string; icon: ReactNode; danger?: boolean; toggle?: boolean; disabled?: boolean; onClick: () => void; testId?: string }) {
  return (
    <li>
      <button
        type="button"
        className={cn('g-mboard-action flex min-h-12 w-full items-center gap-3 px-3.5 text-start t-small font-medium disabled:opacity-50', danger ? 'text-missed' : 'text-g-text')}
        onClick={onClick}
        disabled={disabled}
        data-testid={testId}
      >
        <span className={cn('inline-flex', danger ? 'text-missed' : 'text-g-muted')} aria-hidden="true">{icon}</span>
        <span className="flex-1">{label}</span>
        {danger || toggle ? null : <ChevronLeft className="h-4 w-4 text-g-muted rtl:rotate-0 ltr:rotate-180" aria-hidden="true" />}
      </button>
    </li>
  );
}
