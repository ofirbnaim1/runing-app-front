import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { CoachAttentionRace } from '../../../api/planning-contracts';
import { t, tn } from '../../../i18n/i18n.ts';
import { describeRaceChanges, formatRaceDay } from '../../../utils/coachInbox';

const SHOWN_RACES = 3;

/**
 * What the athlete changed in a race the coach had confirmed, one line per field: "זמן יעד 3:10:00 ← 3:05:00".
 * Nothing renders for a new race or an edit that changed nothing the coach sees.
 */
export function RaceChangeList({ race }: { race: CoachAttentionRace }) {
  const lines = describeRaceChanges(race);
  if (!lines.length) return null;
  return (
    <ul className="m-0 flex min-w-0 list-none flex-col gap-0.5 p-0" data-race-changes={race.eventId} aria-label={t('What changed')}>
      {lines.map((line) => (
        <li key={line.field} className="g-small g-sub min-w-0 break-words" data-race-change={line.field}>
          <span className="g-muted">{line.label}</span>
          {line.field === 'notes' ? null : (
            <>
              {' '}<bdi className="g-num">{line.from ?? '—'}</bdi>
              {' '}<span aria-hidden="true">←</span>{' '}
              <bdi className="g-num text-g-text">{line.to ?? '—'}</bdi>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

type RaceRowsProps = {
  races: ReadonlyArray<CoachAttentionRace>;
  /** The race whose sheet is loading. */
  busyEventId: string | null;
  onOpen: (race: CoachAttentionRace) => void;
};

/**
 * The races an athlete suggested, one row each, soonest first. Every race has its own approval, so one can
 * wait while a later one is approved. Three rows show; the rest open in place.
 */
export function RaceRows({ races, busyEventId, onOpen }: RaceRowsProps) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? races : races.slice(0, SHOWN_RACES);
  const hidden = races.length - shown.length;
  return (
    <ul className="m-0 flex min-w-0 list-none flex-col p-0" data-race-rows>
      {shown.map((race) => (
        <li key={race.eventId} className="flex min-w-0 items-center gap-2 border-t border-[var(--g-hair-soft)] py-2 first:border-t-0 last:pb-0" data-race-row={race.eventId}>
          {/* The whole row answers a tap; the button is the one keyboard stop. */}
          <div className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5" onClick={() => onOpen(race)}>
            <span className="t-body min-w-0 break-words text-g-text">{race.title}</span>
            <span className="g-small g-muted min-w-0 break-words">
              {formatRaceDay(race.date)}
              {race.distanceKm ? <> · <span className="g-num">{t('{distance} km', { distance: race.distanceKm })}</span></> : null}
              {race.goalTime ? <> · <span className="g-num">{t('Target {time}', { time: race.goalTime })}</span></> : null}
            </span>
            <RaceChangeList race={race} />
          </div>
          <button
            type="button"
            className="g-btn g-btn-sm g-cm-mini shrink-0"
            data-today-action
            disabled={busyEventId === race.eventId}
            onClick={() => onOpen(race)}
            aria-label={t('{action} ({name})', { action: t('Approve the race'), name: race.title })}
          >
            {t('To approve')}
          </button>
        </li>
      ))}
      {hidden > 0 ? (
        <li className="border-t border-[var(--g-hair-soft)] pt-1">
          <button type="button" className="g-small g-sub inline-flex min-h-11 items-center gap-1.5" onClick={() => setShowAll(true)}>
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
            {tn(hidden, '{count} more race', '{count} more races')}
          </button>
        </li>
      ) : null}
    </ul>
  );
}
