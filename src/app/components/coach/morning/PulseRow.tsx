import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { CoachPulse, CoachPulseAthlete } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { withBackNavigation } from '../../../navigation/backNavigation';
import {
  buildPulseTiles,
  describePulseWorkout,
  getPulseAthletes,
  getRepSquares,
  getWeakestWorkout,
  type PulseTile,
  type PulseTileKey,
  type RepSquare,
} from '../../../utils/coachMorning';
import { getAttentionLink, getConversationLink } from '../../../utils/needsAttention';
import { GlassAvatar } from '../../glass';
import { useIsDesktopShell } from '../../shell/ShellSlots';
import { BottomSheet } from '../../ui/bottom-sheet';
import { FitOneLine } from '../../brand/FitOneLine';
import { currentCodeForm } from '../../planning/workout-code';

type BackTarget = { to: string; label: string };

const REP_LABEL: Record<RepSquare, string> = {
  hit: 'Rep in range',
  fast: 'Rep too fast',
  slow: 'Rep too slow',
};

const pct = (value: number) => `${Math.round(value * 100)}%`;

export function RepSquares({ squares }: { squares: RepSquare[] }) {
  if (!squares.length) return null;
  return (
    <span className="g-cm-reps" dir="ltr" role="img" aria-label={squares.map((square) => t(REP_LABEL[square])).join(', ')}>
      {squares.map((square, index) => <span key={index} className="g-cm-rep" data-rep={square} title={t(REP_LABEL[square])} />)}
    </span>
  );
}

function sheetDescription(key: PulseTileKey, pulse: CoachPulse) {
  switch (key) {
    case 'mainPart': return t('Below {percent}, weakest first', { percent: pct(pulse.target) });
    case 'key': return t('Key sessions not done');
    case 'fast': return t('Reps faster than the range');
    default: return t('Off track this week');
  }
}

function TileBody({ tile, wide }: { tile: PulseTile; wide: boolean }) {
  const sub = wide && tile.subWide ? `${tile.sub} · ${tile.subWide}` : tile.sub;
  return (
    <>
      <span className="g-label">{tile.label}</span>
      {tile.value != null ? (
        <span className="g-cm-tile-value g-num" dir="ltr">
          {tile.value}
          {tile.suffix ? <small>{tile.suffix}</small> : null}
        </span>
      ) : null}
      {tile.meter != null ? (
        <span className="g-cm-meter" aria-hidden="true">
          <span style={{ width: pct(Math.min(1, Math.max(0, tile.meter))) }} />
          {tile.target != null ? <i style={{ insetInlineStart: pct(tile.target) }} /> : null}
        </span>
      ) : null}
      <span className={tile.value == null ? 'g-cm-tile-empty' : 'g-cm-tile-sub'} data-trend={tile.trend}>{sub}</span>
    </>
  );
}

function PulseAthleteRow({ athlete, back }: { athlete: CoachPulseAthlete; back: BackTarget }) {
  const weakest = getWeakestWorkout(athlete);
  const report = getAttentionLink('workout_to_review', athlete.athleteId, {
    workoutId: weakest?.assignedWorkoutId,
    activityId: weakest?.activityId,
    athleteEmail: athlete.email,
  });
  const message = getConversationLink(athlete.athleteId, weakest ? `w:${weakest.assignedWorkoutId}` : null);
  return (
    <li className="flex min-w-0 flex-col gap-2 py-3" data-pulse-athlete={athlete.athleteId}>
      <div className="flex min-w-0 items-center gap-2.5">
        <GlassAvatar name={athlete.displayName} email={athlete.email} size="sm" />
        <div className="flex min-w-0 flex-1 flex-col">
          <FitOneLine className="t-body text-g-text">{athlete.displayName}</FitOneLine>
          {athlete.repsTotal > 0 ? (
            <span className="g-small g-muted">{t('{hit} of {total} reps in range', { hit: athlete.repsHit, total: athlete.repsTotal })}</span>
          ) : null}
        </div>
      </div>
      {athlete.workouts.length ? (
        <ul className="m-0 flex min-w-0 list-none flex-col gap-1.5 p-0">
          {athlete.workouts.map((workout) => (
            <li key={workout.assignedWorkoutId} className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="g-small min-w-0 truncate text-g-text" dir="auto" title={workout.name}>{currentCodeForm(workout.code) || workout.name}</span>
              <RepSquares squares={getRepSquares(workout)} />
              <span className="g-small g-sub">{describePulseWorkout(workout)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Link className="g-btn g-btn-sm" to={report.to} state={withBackNavigation(report.state ?? {}, back)}>{t('Execution report')}</Link>
        <Link className="g-btn g-btn-sm" to={message} state={withBackNavigation({}, back)}>{t('Send a message')}</Link>
      </div>
    </li>
  );
}

/**
 * Team pulse (A+): how the main part of this week's key sessions went, as 3 tiles. A tile with athletes
 * below target opens the sheet of those athletes. Inside "The group's week" card (`leading` given) it is a
 * 2×2 grid: the card's own tile first, no heading of its own; on its own a desktop adds "on track".
 */
export function PulseRow({ pulse, back, leading }: { pulse: CoachPulse | null | undefined; back: BackTarget; leading?: ReactNode }) {
  const desktop = useIsDesktopShell();
  const wide = desktop && !leading;
  const [openKey, setOpenKey] = useState<PulseTileKey | null>(null);
  const tiles = pulse ? buildPulseTiles(pulse, { wide }) : [];
  const openTile = tiles.find((tile) => tile.key === openKey) ?? null;
  const athletes = pulse && openKey ? getPulseAthletes(pulse, openKey) : [];
  if (!pulse && !leading) return null;

  return (
    <section aria-labelledby={leading ? undefined : 'cm-pulse'} aria-label={leading ? t('Team pulse') : undefined} className="min-w-0">
      {leading ? null : <h2 id="cm-pulse" className="sr-only">{t('Team pulse')}</h2>}
      <ul className="g-cm-pulse" data-wide={wide} data-cols={leading ? '2' : undefined}>
        {leading ? <li className="min-w-0" data-pulse="adherence">{leading}</li> : null}
        {tiles.map((tile) => (
          <li key={tile.key} className="min-w-0" data-pulse={tile.key}>
            {tile.canOpen ? (
              <button type="button" className="g-tile g-cm-tile h-full" data-alert={tile.alert || undefined} aria-haspopup="dialog" onClick={() => setOpenKey(tile.key)}>
                <TileBody tile={tile} wide={wide} />
              </button>
            ) : (
              <div className="g-tile g-cm-tile h-full" data-alert={tile.alert || undefined}>
                <TileBody tile={tile} wide={wide} />
              </div>
            )}
          </li>
        ))}
      </ul>

      <BottomSheet
        open={openTile != null}
        onOpenChange={(open) => { if (!open) setOpenKey(null); }}
        title={openTile?.label ?? ''}
        description={openKey && pulse ? sheetDescription(openKey, pulse) : undefined}
        data-testid="pulse-sheet"
      >
        <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 pb-1" aria-hidden="true">
          {(['hit', 'fast', 'slow'] as const).map((square) => (
            <span key={square} className="g-small g-muted inline-flex items-center gap-1.5">
              <span className="g-cm-rep" data-rep={square} />
              {t(REP_LABEL[square])}
            </span>
          ))}
        </div>
        <ul className="g-list m-0 list-none p-0">
          {athletes.map((athlete) => <PulseAthleteRow key={athlete.athleteId} athlete={athlete} back={back} />)}
        </ul>
      </BottomSheet>
    </section>
  );
}
