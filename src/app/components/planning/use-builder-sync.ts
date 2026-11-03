import { useEffect, useRef } from 'react';
import { blocksCode, stepsToBlocks } from './workout-blocks';
import { describeWorkout, isSuggestedDescription } from './workout-description';
import type { WorkoutBuilderValue } from './workout-builder-state';

/**
 * A block workout keeps its code locked to the structure, and its description follows the structure until the
 * coach writes their own text. Shared by the builder dialog and the phone builder.
 */
export function useBuilderSync(value: WorkoutBuilderValue, onChange: (value: WorkoutBuilderValue) => void) {
  const blocks = stepsToBlocks(value.steps);
  const lockedCode = blocks ? blocksCode(value.workoutType, blocks) : '';
  const suggestion = blocks ? describeWorkout(value.workoutType, blocks) : '';
  const lastSuggestion = useRef(suggestion);
  useEffect(() => {
    // A code the coach typed stays; otherwise the code follows the blocks.
    const codeStale = blocks && !value.codeTyped && (value.code !== lockedCode || !value.codeManual);
    const describe = blocks && suggestion !== value.description && isSuggestedDescription(value.description, lastSuggestion.current);
    lastSuggestion.current = suggestion;
    if (codeStale || describe) {
      onChange({ ...value, ...(codeStale ? { code: lockedCode, codeManual: true } : {}), ...(describe ? { description: suggestion } : {}) });
    }
  }, [blocks !== null, lockedCode, value.code, value.codeManual, value.codeTyped, suggestion]);
  return { blocks, lockedCode, suggestion };
}
