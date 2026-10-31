import { useMemo } from 'react';
import { ltr, t } from '../../i18n/i18n.ts';
import type { WorkoutStep, WorkoutTemplateCoachTip } from '../../api/planning-contracts';
import { BlockBuilder } from '../planning/BlockBuilder';
import { CoachTipsPreview } from '../planning/CoachTips';
import { WORKOUT_TYPE_LABELS } from '../planning/library-folders';
import type { WorkoutBlock } from '../planning/workout-blocks';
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
  /** The coach's notes; left out in a layer that edits one athlete's version. */
  notes?: string;
  onNotesChange?: (notes: string) => void;
  /** The Library workout's professional tips, under the notes. */
  tips?: ReadonlyArray<WorkoutTemplateCoachTip>;
};

export function AssignFlowEdit({ scope, code, workoutType, steps, blocks, onBlocksChange, duplicateName, pace, notes, onNotesChange, tips }: AssignFlowEditProps) {
  const type = normalizeWorkoutType(workoutType);
  const seconds = useMemo(() => estimateWorkoutForAthlete(steps, pace).seconds, [steps, pace]);
  const meta = [type ? t(WORKOUT_TYPE_LABELS[type]) : '', seconds ? t('About {time}', { time: ltr(formatDurationUnits(Math.round(seconds / 60) * 60)) }) : '']
    .filter(Boolean).join(' · ');
  return (
    <div className="g-af-edit" data-testid="assign-flow-edit-step">
      <section className="g-af-edit-head" aria-label={t('Workout structure')}>
        <div className="g-af-edit-top">
          <span className="g-af-scope" data-testid="assign-flow-scope">{scope}</span>
          <h2 className="g-af-edit-code" data-testid="assign-flow-code"><bdi dir="ltr">{code}</bdi></h2>
          {meta ? <span className="g-af-edit-meta">{meta}</span> : null}
        </div>
        <StructureStrip steps={steps} pace={pace} />
      </section>
      {blocks ? (
        <BlockBuilder blocks={blocks} onChange={onBlocksChange} code={code} duplicateName={duplicateName} />
      ) : (
        <div className="g-bb-note g-bb-old">
          <span className="g-badge g-badge-partial">{t('Old structure')}</span>
          <span>{t('Kept as it is. It keeps working; to change the steps, rebuild it in blocks.')}</span>
        </div>
      )}
      {onNotesChange ? (
        <label className="g-af-edit-notes">
          <span>{t('Coach notes')}</span>
          <textarea
            className="g-input g-af-notes-input"
            rows={3}
            value={notes ?? ''}
            onChange={(event) => onNotesChange(event.target.value)}
            placeholder={t('For example: the last rep faster if it feels good')}
            data-testid="assign-flow-notes-input"
          />
        </label>
      ) : null}
      <CoachTipsPreview tips={tips} />
    </div>
  );
}
