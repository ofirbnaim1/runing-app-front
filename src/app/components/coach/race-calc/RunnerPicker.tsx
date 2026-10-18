import { useMemo, useState } from 'react';
import { t, tn } from '../../../i18n/i18n.ts';
import type { Athlete, AthleteGroup } from '../../../api/planning-contracts';
import { AppSelect } from '../../glass';

export function athleteName(athlete: Athlete) {
  return athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim() || athlete.email;
}

type Props = {
  athletes: Athlete[];
  groups: AthleteGroup[];
  selected: readonly string[];
  onChange: (ids: string[]) => void;
};

/** Who runs: pick a group (selects all its members), then tick or untick individual runners. */
export function RunnerPicker({ athletes, groups, selected, onChange }: Props) {
  const [query, setQuery] = useState('');
  const chosen = useMemo(() => new Set(selected), [selected]);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return athletes.filter((athlete) => !needle || athleteName(athlete).toLowerCase().includes(needle));
  }, [athletes, query]);

  const toggle = (id: string) => onChange(chosen.has(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  const applyGroup = (groupId: string) => {
    const group = groups.find((item) => item.groupId === groupId);
    if (!group) return;
    const members = new Set(group.memberAthleteIds);
    onChange(athletes.filter((athlete) => members.has(athlete.athleteId)).map((athlete) => athlete.athleteId));
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="g-field min-w-0">
          <label htmlFor="rc-group">{t('Group')}</label>
          <AppSelect
            id="rc-group"
            value=""
            placeholder={t('Select a whole group')}
            options={groups.map((group) => ({ value: group.groupId, label: group.name, hint: tn(group.memberCount, 'One athlete', '{count} athletes') }))}
            onChange={applyGroup}
          />
        </div>
        <div className="g-field min-w-0">
          <label htmlFor="rc-athlete-search">{t('Search athlete')}</label>
          <input id="rc-athlete-search" value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" />
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <span className="g-small g-muted" role="status">{tn(selected.length, 'One athlete selected', '{count} athletes selected')}</span>
        <span className="flex gap-2">
          <button type="button" className="g-btn g-btn-sm" onClick={() => onChange(athletes.map((athlete) => athlete.athleteId))}>{t('Select all')}</button>
          <button type="button" className="g-btn g-btn-sm" disabled={selected.length === 0} onClick={() => onChange([])}>{t('Clear selection')}</button>
        </span>
      </div>
      <ul className="g-tile m-0 grid max-h-48 min-w-0 lg:max-h-40 list-none grid-cols-1 gap-x-4 overflow-y-auto p-2 sm:grid-cols-2" aria-label={t('Athletes')}>
        {visible.map((athlete) => (
          <li key={athlete.athleteId} className="min-w-0">
            <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-white/[0.05]">
              <input type="checkbox" className="h-4 w-4 shrink-0" checked={chosen.has(athlete.athleteId)} onChange={() => toggle(athlete.athleteId)} />
              <span className="t-body min-w-0 [overflow-wrap:anywhere]">{athleteName(athlete)}</span>
            </label>
          </li>
        ))}
        {visible.length === 0 ? <li className="g-small g-muted p-2">{t('No athletes found')}</li> : null}
      </ul>
    </div>
  );
}
