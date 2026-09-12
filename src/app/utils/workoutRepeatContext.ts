import type { WorkoutStepGroupDto } from '../api/contracts';

export type RepeatContext = {
  parentStepIndex: number;
  repeatCount: number;
  childIndex: number;
  childCount: number;
  iterationIndex: number;
};

export function buildRepeatContextMap(groups: WorkoutStepGroupDto[]) {
  const contexts = new Map<number, RepeatContext>();

  groups.forEach((group) => {
    const repeatCount = Number(group.repeatCount);
    const iterationIndex = Number(group.repeatIterationIndex);
    if (
      group.isInsideRepeat
      && Number.isFinite(repeatCount)
      && repeatCount > 1
      && Number.isFinite(iterationIndex)
      && iterationIndex > 0
    ) {
      contexts.set(group.stepIndex, {
        parentStepIndex: Number(group.repeatParentStepIndex ?? group.originalPlannedStepIndex ?? group.stepIndex),
        repeatCount: Math.round(repeatCount),
        childIndex: Math.max(0, Number(group.repeatChildIndex) || 0),
        childCount: Math.max(1, Number(group.repeatChildCount) || 1),
        iterationIndex: Math.round(iterationIndex),
      });
    }
  });

  return contexts;
}

export function startsVisibleRepeatBlock(
  groups: WorkoutStepGroupDto[],
  rowIndex: number,
  contexts = buildRepeatContextMap(groups),
) {
  const current = contexts.get(groups[rowIndex]?.stepIndex);
  if (!current) {
    return false;
  }

  const previous = rowIndex > 0 ? contexts.get(groups[rowIndex - 1]?.stepIndex) : undefined;
  return !previous || previous.parentStepIndex !== current.parentStepIndex;
}
