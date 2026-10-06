export function hasPersistedWorkoutId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function workoutActionRowKey(
  kind: 'template' | 'planned',
  id: unknown,
  createdAt: unknown,
  index: number,
) {
  if (hasPersistedWorkoutId(id)) {
    return `${kind}:${id.trim()}`;
  }

  const legacyCreatedAt = typeof createdAt === 'string' && createdAt.trim()
    ? createdAt.trim()
    : 'undated';
  return `${kind}:legacy:${legacyCreatedAt}:${index}`;
}
