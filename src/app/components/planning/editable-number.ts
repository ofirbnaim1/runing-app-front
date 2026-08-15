export type DraftNumberChange =
  | { kind: 'empty'; draft: string }
  | { kind: 'valid'; draft: string; value: number }
  | { kind: 'invalid'; draft: string };

export function parseDraftNumberChange(rawValue: string): DraftNumberChange {
  const trimmed = rawValue.trim();
  if (trimmed === '') {
    return { kind: 'empty', draft: rawValue };
  }

  const parsedValue = Number(trimmed);
  if (Number.isNaN(parsedValue)) {
    return { kind: 'invalid', draft: rawValue };
  }

  return {
    kind: 'valid',
    draft: rawValue,
    value: parsedValue,
  };
}

export function commitDraftNumber(
  rawValue: string,
  normalize?: (nextValue: number | null) => number | null,
): { value: number | null; draft: string } {
  const change = parseDraftNumberChange(rawValue);
  const parsedValue = change.kind === 'valid' ? change.value : null;
  const value = normalize ? normalize(parsedValue) : parsedValue;

  return {
    value,
    draft: value == null ? '' : String(value),
  };
}

export function resolveStepDurationValue(
  durationValue: number | null | undefined,
  hasExplicitDurationValue: boolean,
): number | null {
  if (hasExplicitDurationValue) {
    return durationValue ?? null;
  }

  return 60;
}
