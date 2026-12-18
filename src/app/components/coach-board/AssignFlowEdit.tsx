import { Check } from 'lucide-react';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { ltr, t } from '../../i18n/i18n.ts';
import type { WorkoutStep, WorkoutTemplateCoachTip } from '../../api/planning-contracts';
import { BlockBuilder } from '../planning/BlockBuilder';
import { BuilderMaxHrContext } from '../planning/builder-pace-preview';
import { CoachTipsPreview } from '../planning/CoachTips';
import { convertFixedPaces, hasFixedPace } from '../planning/convert-relative';
import { WORKOUT_TYPE_LABELS } from '../planning/library-folders';
import { stepsToBlocks, type WorkoutBlock } from '../planning/workout-blocks';
import { normalizeWorkoutType } from '../planning/workout-code';
import { formatDurationUnits } from '../../utils/formatters';
import { estimateWorkoutForAthlete, type AthletePaceContext } from './athlete-estimate';
import { StructureStrip } from './StructureStrip';

// Assign flow, step 2 "עריכה" (approved sketch, 2026-10-31): the one editor. The purple line says who the change is
// for; the code, type and time sit above the structure strip, then the blocks and the coach's notes. A workout that
// does not build in blocks is kept as it is.

export type AssignFlowEditProps = {
  /** Who the change is for: "לכל מי שתסמן/י בשלב הבא", "ל{name} · {day}". */
  scope: string;
  code: string;
  workoutType: string;
  /** The workout as it is now (the blocks' steps once changed). */
  steps: ReadonlyArray<WorkoutStep>;
  /** null: an old structure, kept as it is. */
  blocks: WorkoutBlock[] | null;
  onBlocksChange: (blocks: WorkoutBlock[]) => void;
  /** A Library workout with the same code as the change. */
  duplicateName?: string | null;
  pace: AthletePaceContext;
  /** Whose paces `pace` is: with a fixed-pace step the editor offers to turn it into VDOT paces measured on them. */
  paceName?: string;
  /** The coach's notes; left out in a layer that edits one athlete's version. */
  notes?: string;
  onNotesChange?: (notes: string) => void;
  /** The Library workout's notes: shown as a draft until the coach approves it, never sent on its own. */
  suggestedNotes?: string;
  /**
   * The workout's description, the fixed text the athlete and the watch read (written from the blocks, or the Library
   * workout's own). Left out where there is none to edit (an easy run on the board, one athlete's version).
   */
  description?: string;
  /** The text the app writes for the workout as it is now; "חזרה לטקסט האוטומטי" puts it back. */
  autoDescription?: string;
  onDescriptionChange?: (description: string | null) => void;
  /** The Library workout's professional tips, under the notes. */
  tips?: ReadonlyArray<WorkoutTemplateCoachTip>;
  /** The chosen athletes' own paces for the workout as edited, before "שיבוץ" (2026-11-03). */
  athletePaces?: ReactNode;
};

export function AssignFlowEdit({ scope, code, workoutType, steps, blocks, onBlocksChange, duplicateName, pace, paceName, notes, onNotesChange, suggestedNotes, description, autoDescription = '', onDescriptionChange, tips, athletePaces }: AssignFlowEditProps) {
  const type = normalizeWorkoutType(workoutType);
  const seconds = useMemo(() => estimateWorkoutForAthlete(steps, pace).seconds, [steps, pace]);
  const meta = [type ? t(WORKOUT_TYPE_LABELS[type]) : '', seconds ? t('About {time}', { time: ltr(formatDurationUnits(Math.round(seconds / 60) * 60)) }) : '']
    .filter(Boolean).join(' · ');
  const [convertNote, setConvertNote] = useState('');
  const canConvert = Boolean(blocks && pace.anchors && paceName) && hasFixedPace(steps);
  // Fixed paces become Daniels targets measured on this athlete, so the workout adapts to everyone.
  const convertToRelative = () => {
    if (!pace.anchors || !paceName) return;
    const result = convertFixedPaces(steps, pace.anchors);
    const next = stepsToBlocks(result.steps);
    if (!next) return;
    onBlocksChange(next);
    setConvertNote(result.left > 0
      ? t('{converted} converted, {left} too far from any training pace stayed fixed.', { converted: result.converted, left: result.left })
      : t('{converted} converted. Check the paces for {name}.', { converted: result.converted, name: paceName }));
  };
  return (
    <div className="g-af-edit" data-testid="assign-flow-edit-step">
      <section className="g-af-edit-head" aria-label={t('Workout structure')}>
        <div className="g-af-edit-top">
          <span className="g-af-scope" data-testid="assign-flow-scope">{scope}</span>
          <h2 className="g-af-edit-code" data-testid="assign-flow-code">
            {/* Breaks only after a joint (· or ›), never inside a pace like T-5s: a chain of blocks wraps, not overflows. */}
            <bdi dir="ltr">{code.split(/(?<=[·›])/).map((part, index) => (
              <Fragment key={index}>{index > 0 ? <wbr /> : null}<span className="whitespace-nowrap">{part}</span></Fragment>
            ))}</bdi>
          </h2>
          {meta ? <span className="g-af-edit-meta">{meta}</span> : null}
        </div>
        <StructureStrip steps={steps} pace={pace} />
      </section>
      {canConvert ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-g-md border border-partial/40 bg-partial/10 px-3 py-2" data-testid="builder-convert-relative">
          <span className="g-badge g-badge-partial">{t('Fixed')}</span>
          <span className="g-small min-w-0 flex-1 text-g-text">{t('Some steps have a fixed pace. A VDOT pace adapts to each athlete.')}</span>
          <button type="button" className="g-btn g-btn-sm" onClick={convertToRelative}>
            {t('Convert to VDOT paces (by {name})', { name: paceName ?? '' })}
          </button>
        </div>
      ) : null}
      {convertNote ? <p className="g-small g-muted m-0" role="status">{convertNote}</p> : null}
      {blocks ? (
        // A heart-rate target starts from the athlete's own easy band only when the edit is for one athlete.
        <BuilderMaxHrContext.Provider value={paceName ? pace.maxHr ?? null : null}>
          <BlockBuilder blocks={blocks} onChange={onBlocksChange} code={code} duplicateName={duplicateName} aside={athletePaces} />
        </BuilderMaxHrContext.Provider>
      ) : (
        <div className="g-bb-note g-bb-old">
          <span className="g-badge g-badge-partial">{t('Old structure')}</span>
          <span>{t('Kept as it is. It keeps working; to change the steps, rebuild it in blocks.')}</span>
        </div>
      )}
      {!blocks ? athletePaces : null}
      {onDescriptionChange ? (
        <div className="g-af-edit-notes" data-testid="assign-flow-description">
          <label htmlFor="assign-flow-description-input">{t('Workout description')}</label>
          <textarea
            id="assign-flow-description-input"
            className="g-input g-af-notes-input"
            rows={3}
            maxLength={1000}
            value={description ?? ''}
            onChange={(event) => onDescriptionChange(event.target.value)}
            placeholder={t('No description. The athlete sees only the workout.')}
            data-testid="assign-flow-description-input"
          />
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="g-small g-muted min-w-0 flex-1">
              {(description ?? '').trim() === autoDescription.trim()
                ? t('Written by the app from the blocks; the athlete and the watch see it. You can change it.')
                : t('Your own text. The athlete and the watch see it.')}
            </span>
            {autoDescription && (description ?? '').trim() !== autoDescription.trim() ? (
              <button type="button" className="g-btn g-btn-sm" onClick={() => onDescriptionChange(null)} data-testid="assign-flow-description-reset">
                {t('Back to the written text')}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {onNotesChange ? (
        <div className="g-af-edit-notes">
          <label htmlFor="assign-flow-notes-input">{t('Coach notes')}</label>
          <textarea
            id="assign-flow-notes-input"
            className="g-input g-af-notes-input"
            rows={3}
            value={notes ?? ''}
            onChange={(event) => onNotesChange(event.target.value)}
            placeholder={t('For example: the last rep faster if it feels good')}
            data-testid="assign-flow-notes-input"
          />
          {suggestedNotes && !(notes ?? '').trim() ? (
            <div className="g-af-notes-suggestion" data-testid="assign-flow-notes-suggestion">
              <span className="g-badge">{t('Suggested note')}</span>
              <p className="g-af-notes-suggestion-text">{suggestedNotes}</p>
              <button type="button" className="g-btn g-btn-sm" onClick={() => onNotesChange(suggestedNotes)} data-testid="assign-flow-notes-approve">
                <Check size={13} aria-hidden="true" />
                {t('Approve the suggestion')}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      <CoachTipsPreview tips={tips} />
    </div>
  );
}
