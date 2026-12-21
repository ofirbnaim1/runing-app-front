import type { ReactNode } from 'react';
import { Trophy } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { personalRecordApprovalLabel } from '../../utils/athleteMetrics';
import { formatPaceClock } from '../../utils/formatters';
import type { PersonalBestKey, PersonalBestTile } from '../../utils/me';
import { ToneBadge } from '../glass';

type Props = {
  tiles: readonly PersonalBestTile[];
  /** Only distances with a best (the coach); the athlete also sees a dashed "not set" tile for the others. */
  filledOnly?: boolean;
  /** A best drawn with an accent frame (the coach's strongest best). */
  framed?: PersonalBestKey | null;
  /** Extra line above the date, per best (the coach's VDOT chip). */
  meta?: (tile: PersonalBestTile) => ReactNode;
  testId?: string;
};

/**
 * One milky tile per personal best, the same on both sides: the distance, the finish time large, the average pace
 * under it and the date and race at the bottom, all on one edge. Two in a row on a phone; on a computer as many as
 * the card fits (all five in the coach's wide card, four in the athlete's narrower one).
 */
export function PersonalBestTiles({ tiles, filledOnly = false, framed = null, meta, testId }: Props) {
  const shown = filledOnly ? tiles.filter((tile) => tile.time) : tiles;

  return (
    <div className="min-w-0">
      <h3 className="g-small g-sub m-0 mb-2 inline-flex items-center gap-1.5">
        <Trophy aria-hidden="true" className="h-3.5 w-3.5 text-partial" />
        {t('Personal bests')}
      </h3>
      {shown.length > 0 ? (
        <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 lg:grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))]" data-testid={testId}>
          {shown.map((tile) => tile.time ? (
            <li
              key={tile.key}
              className="g-tile flex min-w-0 flex-col px-3 pb-2.5 pt-3"
              style={tile.key === framed ? { borderColor: 'color-mix(in srgb, var(--g-accent) 55%, transparent)' } : undefined}
              data-testid="personal-best-tile"
              data-framed={tile.key === framed ? 'true' : undefined}
            >
              <span className="g-small g-sub">{tile.label}</span>
              <span className="g-num mt-1 text-[24px] font-bold leading-[1.15] text-g-text lg:text-[22px]"><bdi dir="ltr">{tile.time}</bdi></span>
              {tile.paceSecondsPerKm ? (
                <span className="g-num text-[14px] font-medium text-[#a9b8ff]" data-testid="personal-best-pace">
                  {formatPaceClock(tile.paceSecondsPerKm)} <span className="t-caption font-normal text-g-muted">{t('/km')}</span>
                </span>
              ) : null}
              <span className="g-small g-muted mt-2 flex min-w-0 flex-col gap-1 border-t border-[var(--g-hair-soft)] pt-2">
                {meta ? meta(tile) : null}
                <span className="min-w-0 break-words">
                  <span className="g-num">{tile.date || t('No date')}</span>
                  {tile.place ? <span data-record-place> · {tile.place}</span> : null}
                </span>
                {tile.status ? <span className="max-w-full self-start"><ToneBadge tone={tile.status === 'rejected' ? 'missed' : 'partial'} plain className="h-auto whitespace-normal rounded-lg py-0.5 text-start leading-snug">{personalRecordApprovalLabel(tile.status)}</ToneBadge></span> : null}
              </span>
            </li>
          ) : (
            <li key={tile.key} className="flex min-w-0 flex-col justify-center rounded-[var(--g-tile-radius)] border border-dashed border-g-hair px-3 py-3" data-empty="true">
              <span className="g-small g-sub">{tile.label}</span>
              <span className="t-body text-g-muted">{t('Not set')}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="g-small g-muted m-0">{t('No personal bests yet.')}</p>
      )}
    </div>
  );
}
