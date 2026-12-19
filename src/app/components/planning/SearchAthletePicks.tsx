import { t } from '../../i18n/i18n.ts';

export type SearchAthletePick = {
  id: string;
  name: string;
  /** Tells apart two athletes with the same name (their email). */
  detail: string;
};

type SearchAthletePicksProps = {
  athletes: ReadonlyArray<SearchAthletePick>;
  picked: ReadonlyArray<string>;
  onChange: (ids: string[]) => void;
  name: string;
};

/**
 * The athletes the board's name search left, each with a checkbox: copy week and select range act only on
 * the checked ones (two athletes with the same name: the email under each tells them apart).
 */
export function SearchAthletePicks({ athletes, picked, onChange, name }: SearchAthletePicksProps) {
  const toggle = (id: string) => {
    const next = picked.includes(id) ? picked.filter((value) => value !== id) : [...picked, id];
    onChange(athletes.map((athlete) => athlete.id).filter((value) => next.includes(value)));
  };
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0 ps-7" data-testid="search-athlete-picks">
      <legend className="sr-only">{t('Athletes in the search')}</legend>
      {athletes.map((athlete) => {
        const checked = picked.includes(athlete.id);
        return (
          <label
            key={athlete.id}
            className={`flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-g-md border px-3.5 py-2 ${checked ? 'border-g-accent/40 bg-actual/[0.07]' : 'border-g-hair bg-white/[0.03] hover:bg-white/5'}`}
          >
            <input
              type="checkbox"
              name={name}
              value={athlete.id}
              checked={checked}
              onChange={() => toggle(athlete.id)}
              className="h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="break-words text-sm text-g-text">{athlete.name}</span>
              {athlete.detail ? <bdi dir="ltr" className="g-small g-sub break-all text-start">{athlete.detail}</bdi> : null}
            </span>
          </label>
        );
      })}
      {picked.length === 0 ? <p className="g-small m-0 text-missed" role="alert">{t('Pick at least one athlete.')}</p> : null}
    </fieldset>
  );
}
