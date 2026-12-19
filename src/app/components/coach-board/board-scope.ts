import { t } from '../../i18n/i18n.ts';
import type { AppSelectOption } from '../ui/app-select';

/** One picker in the board's top bar narrows it to a group or to one athlete. */
export type BoardScope = { groupId: string; athleteId: string };

const GROUP = 'g:';
const ATHLETE = 'a:';

export function boardScopeValue(scope: BoardScope): string {
  if (scope.athleteId) return ATHLETE + scope.athleteId;
  if (scope.groupId) return GROUP + scope.groupId;
  return '';
}

/** Picking one side clears the other: a group and an athlete never narrow the board together. */
export function parseBoardScope(value: string): BoardScope {
  if (value.startsWith(ATHLETE)) return { groupId: '', athleteId: value.slice(ATHLETE.length) };
  if (value.startsWith(GROUP)) return { groupId: value.slice(GROUP.length), athleteId: '' };
  return { groupId: '', athleteId: '' };
}

export function boardScopeOptions(
  groups: ReadonlyArray<{ groupId: string; name: string }>,
  athletes: ReadonlyArray<{ athleteId: string; name: string }>,
): AppSelectOption[] {
  const byName = <T extends { name: string }>(list: ReadonlyArray<T>) => [...list].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  return [
    { value: '', label: groups.length > 0 ? t('All groups') : t('All athletes') },
    ...groups.map((group) => ({ value: GROUP + group.groupId, label: group.name, group: t('Groups') })),
    ...byName(athletes).map((athlete) => ({ value: ATHLETE + athlete.athleteId, label: athlete.name, group: t('Athletes') })),
  ];
}
