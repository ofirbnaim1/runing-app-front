import { t } from '../../i18n/i18n.ts';
import type { WorkoutStep } from '../../api/planning-contracts';
import type { AthletePaceContext } from './athlete-estimate';
import { AssignPartsTable } from './AssignFlowReview';

// "הקצבים של {name}" beside every builder that knows whose workout it is (2026-12-18): each part in the athlete's own
// pace and time, following the blocks as they are edited. The assign flow's table, one athlete.

export function AthletePacesPanel({ name, steps, pace }: { name: string; steps: ReadonlyArray<WorkoutStep>; pace: AthletePaceContext }) {
  return (
    <section className="g-af-edit-paces" aria-label={t('Athlete paces')} data-testid="assign-flow-edit-paces">
      <b className="g-af-peek-title">{t('Paces of {name}', { name })}</b>
      <AssignPartsTable
        steps={steps}
        sections={[{ key: 'targets', name: '', members: [{ athleteId: 'one', name: '', steps, pace }] }]}
        cards
        testIds={{ row: 'assign-flow-edit-paces-row' }}
      />
    </section>
  );
}
