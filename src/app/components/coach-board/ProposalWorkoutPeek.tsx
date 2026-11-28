import type { WorkoutStep } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { AssignPartsTable } from './AssignFlowReview';
import type { AthletePaceContext } from './athlete-estimate.ts';
import { StructureStrip } from './StructureStrip';
import { codeBreaks } from './code-breaks.ts';

export type ProposalWorkoutPeekProps = {
  steps: ReadonlyArray<WorkoutStep>;
  /** The athlete's own paces: the strip and the card are sized by them. */
  pace?: AthletePaceContext;
  athleteId: string;
  /** What heads the paces card: the workout's code or name. */
  name: string;
};

/**
 * A proposed workout as the coach reads any workout: the structure strip of the Library, then the athlete's pace and
 * time for each part. Read only. Used where a week is shown before it is sent: the season week and the week proposal.
 * Both are narrow sheets, so the parts are always one card: the wide table cut the main part off on the computer.
 */
export function ProposalWorkoutPeek({ steps, pace, athleteId, name: rawName }: ProposalWorkoutPeekProps) {
  if (steps.length === 0) return null;
  const name = codeBreaks(rawName);
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="proposal-workout-peek">
      <StructureStrip steps={steps} pace={pace} />
      <span className="g-small g-muted">{t('Planned paces')}</span>
      <AssignPartsTable steps={steps} compact cards
        sections={[{ key: 'athlete', name: '', members: [{ athleteId, name, steps, pace }] }]} />
    </div>
  );
}
