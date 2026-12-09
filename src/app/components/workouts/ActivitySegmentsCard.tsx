// An unplanned run's "Activity detail" (2026-10-20): one folded card like the planned run's segments card.
// Rows are the recorded laps, each opening into its km; when Garmin only auto-lapped every km the rows are the km
// splits themselves, and a structured workout from the watch shows its steps. Replaces the separate recorded-laps and
// km-splits cards.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ManualSplitsDto, WorkoutLapDto, WorkoutStreamDto } from '../../api/contracts';
import { watchKmOver } from '../../utils/treadmillSplits.ts';
import { buildSplitRows } from '../../utils/workoutStreams';
import { buildAltitudeProfile, formatGrade, splitGrades } from '../../utils/streamAnalysis';
import { lapsByStep, stepGrades } from '../../utils/lapSteps';
import { findFastestKm, paceClock, splitSegmentKms } from '../../utils/workoutReview';
import { formatWorkoutLapDuration } from '../../utils/lapFormat';
import { formatDistanceValue, formatDuration } from '../../utils/formatters';
import { GlassCard } from '../glass';
import { cn } from '../ui/utils';
import { ACTIVITY_ANCHOR_EVENT } from './activity-anchors';
import { ltr, t } from '../../i18n/i18n.ts';
import { lapSeconds } from '../../utils/lapTime.ts';

type Props = {
  laps: ReadonlyArray<WorkoutLapDto>;
  stream: WorkoutStreamDto | null;
  /** Laps only repeat the km splits: show the km rows instead. */
  lapsRepeatSplits: boolean;
  grades?: ReadonlyMap<number, number | null>;
  sectionId: string;
  /** Treadmill run: the "update paces" button, or the tag and the treadmill / watch switch. */
  headerExtra?: ReactNode;
  /** Typed treadmill distances are shown: each changed lap also shows the watch's value, struck through. */
  manualSplits?: ManualSplitsDto | null;
};

const th = 'px-1 py-2 text-center';
const td = 'whitespace-nowrap px-1 py-3 text-center align-middle t-cell tabular-nums text-g-text-2';
const subTd = 'whitespace-nowrap px-1 py-2 text-center t-small tabular-nums text-g-muted';
/** A row's pace as a clock: the column is headed "Pace", and the unit would push it into the heart rate on a phone. */
const rowPace = (lap: WorkoutLapDto) => lap.avgPace?.trim() || paceClock(lap.distanceKm > 0 ? lapSeconds(lap) / lap.distanceKm : null);

/** The phone hides the grade column; it writes it under the row's name instead. */
function PhoneExtra({ parts, className }: { parts: ReadonlyArray<readonly [string, string]>; className?: string }) {
  const shown = parts.filter(([, value]) => value && value !== '—');
  if (shown.length === 0) return null;
  return (
    <span className={cn('mt-0.5 block whitespace-nowrap t-caption font-normal text-g-muted sm:hidden', className)} data-testid="segments-phone-extra">
      {shown.map(([label, value], index) => (
        <span key={label}>{index > 0 ? ' · ' : ''}{label} {ltr(value)}</span>
      ))}
    </span>
  );
}

const fastestTag = <span className="inline-block shrink-0 whitespace-nowrap rounded-[6px] bg-[var(--g-good)] px-1.5 align-[1px] t-caption font-extrabold leading-[1.45] text-[#0d2a1c]" data-testid="activity-fastest-km">{t('Fastest km')}</span>;

export function ActivitySegmentsCard({ laps, stream, lapsRepeatSplits, grades: lapGrades, sectionId, headerExtra, manualSplits }: Props) {
  // The stream is the watch's: with treadmill distances its km would not match the laps, so they don't open into km.
  const points = manualSplits ? [] : stream?.points ?? [];
  const steps = useMemo(() => lapsByStep(laps), [laps]);
  const grades = useMemo(() => (steps ? stepGrades(steps, lapGrades) : lapGrades), [steps, lapGrades]);
  const rows = steps ?? laps;
  const kmMode = !manualSplits && !steps && (lapsRepeatSplits || (laps.length === 0 && (stream?.splits.length ?? 0) > 0));
  const kmRows = useMemo(() => {
    if (!kmMode || !stream) return [];
    const kmGrades = splitGrades(stream.splits, buildAltitudeProfile(stream.points));
    return buildSplitRows(stream.splits).map((row, index) => ({ ...row, grade: formatGrade(kmGrades[index]) }));
  }, [kmMode, stream]);
  const lapRows = useMemo(() => {
    if (kmMode) return [];
    let start = 0;
    return rows.map((lap) => {
      const window = { startMeters: start, endMeters: start + lap.distanceKm * 1000 };
      start = window.endMeters;
      return { lap, kms: splitSegmentKms(points, window) };
    });
  }, [kmMode, rows, points]);
  const fastest = useMemo(() => (stream ? findFastestKm(stream.splits) : null), [stream]);
  const showGrade = kmMode ? kmRows.some((row) => row.grade !== '—') : Boolean(grades && rows.some((lap) => grades.get(lap.lapIndex) != null));

  const [cardOpen, setCardOpen] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());
  useEffect(() => {
    const onAnchor = (event: Event) => {
      if ((event as CustomEvent<string>).detail === sectionId) setCardOpen(true);
    };
    window.addEventListener(ACTIVITY_ANCHOR_EVENT, onAnchor);
    return () => window.removeEventListener(ACTIVITY_ANCHOR_EVENT, onAnchor);
  }, [sectionId]);
  const toggle = (lapIndex: number) => setOpen((current) => {
    const next = new Set(current);
    if (next.has(lapIndex)) next.delete(lapIndex); else next.add(lapIndex);
    return next;
  });

  // A lap of a structured run may stand for several laps (lapsByStep merges them): the watch value sums them.
  const wasOf = (lap: WorkoutLapDto & { laps?: ReadonlyArray<WorkoutLapDto> }) => {
    const watch = watchKmOver('laps' in lap && lap.laps ? lap.laps : [lap], manualSplits);
    return watch != null && Math.abs(watch - lap.distanceKm) >= 0.005 ? watch : null;
  };
  const count = kmMode ? kmRows.length : lapRows.length;
  const summary = [
    count > 0 ? t('{count} segments', { count }) : null,
    fastest ? t('fastest km {pace}', { pace: paceClock(fastest.paceSeconds) }) : null,
  ].filter(Boolean).join(' · ');

  return (
    <GlassCard as="section" id={sectionId} padding="md" className="flex min-w-0 scroll-mt-28 flex-col gap-3" aria-labelledby="activity-detail-heading" data-testid="activity-detail-section">
      <h2 id="activity-detail-heading" className="m-0">
        <button type="button" className="flex w-full min-w-0 items-center gap-3 border-0 bg-transparent p-0 text-start text-g-text" aria-expanded={cardOpen} aria-controls="activity-detail-body" onClick={() => setCardOpen((value) => !value)} data-testid="activity-detail-toggle">
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="g-h3">{t('Activity detail')}</span>
            {summary ? <span className="t-caption font-medium text-g-muted" data-testid="activity-detail-summary">{summary}</span> : null}
          </span>
          <span aria-hidden="true" className="ms-auto grid h-9 w-9 shrink-0 place-items-center rounded-g-sm border border-[var(--g-hair)] text-g-text-2">
            <ChevronDown className={cn('h-4 w-4 transition-transform motion-reduce:transition-none', cardOpen && 'rotate-180')} />
          </span>
        </button>
      </h2>
      {headerExtra}
      {cardOpen ? (
        <div id="activity-detail-body" className="flex min-w-0 flex-col gap-3">
          {count === 0 ? <p className="g-small g-muted m-0">{t('No recorded laps are available for this Garmin run.')}</p> : (
            <table className="w-full table-fixed border-collapse" data-testid={kmMode ? 'km-splits-table' : 'recorded-laps-table'}>
              <thead>
                <tr className="border-b border-[var(--g-hair)] t-caption font-semibold text-g-muted">
                  <th className="w-[28%] py-2 pe-2 text-start sm:w-[24%]">{kmMode ? t('Km') : steps ? t('Segment') : t('Lap')}</th>
                  <th className={th}>{kmMode ? t('Time (min:sec)') : t('Distance')}</th>
                  {kmMode ? null : <th className={th}>{t('Duration')}</th>}
                  <th className={th}>{t('Pace')}</th>
                  {showGrade ? <th className={cn(th, 'hidden sm:table-cell')}>{t('Grade %')}</th> : null}
                  <th className="w-[14%] py-2 ps-1 text-center sm:w-[12%]">{t('HR')}</th>
                </tr>
              </thead>
              {kmMode ? (
                <tbody>
                  {kmRows.map((row) => (
                    <tr key={row.key} className={cn('border-b border-[var(--g-hair-soft)] last:border-b-0', row.fastest && 'bg-[rgba(95,212,154,0.12)]')} data-fastest={row.fastest ? 'true' : undefined}>
                      <th scope="row" className="py-3 pe-2 text-start align-middle text-base font-semibold text-g-text">
                        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1"><bdi dir="ltr">{row.label}</bdi>{row.fastest ? fastestTag : null}</span>
                        {showGrade ? <PhoneExtra parts={[[t('Grade'), row.grade]]} /> : null}
                      </th>
                      <td className={td}><bdi dir="ltr">{row.time}</bdi></td>
                      <td className={cn(td, 'font-semibold !text-g-text')}><bdi dir="ltr">{row.pace}</bdi></td>
                      {showGrade ? <td className={cn(td, 'hidden sm:table-cell')} data-testid="km-split-grade">{ltr(row.grade)}</td> : null}
                      <td className={td}><bdi dir="ltr">{row.hr}</bdi></td>
                    </tr>
                  ))}
                </tbody>
              ) : lapRows.map(({ lap, kms }) => {
                const expandable = kms.length >= 2;
                const isOpen = expandable && open.has(lap.lapIndex);
                const panelId = `activity-lap-kms-${lap.lapIndex}`;
                const name = 'label' in lap ? lap.label : t('Lap {number}', { number: lap.lapIndex + 1 });
                return (
                  <tbody key={lap.lapIndex} className="border-b border-[var(--g-hair-soft)] last:border-b-0">
                    <tr className={cn(expandable && 'cursor-pointer hover:bg-[rgba(255,255,255,0.03)]')} onClick={expandable ? () => toggle(lap.lapIndex) : undefined} data-testid={`activity-lap-${lap.lapIndex}`}>
                      <th scope="row" className="py-3 pe-2 text-start align-middle font-normal">
                        {expandable ? (
                          <button type="button" className="inline-flex max-w-full items-center gap-1.5 border-0 bg-transparent p-0 text-start text-base font-semibold text-g-text" aria-expanded={isOpen} aria-controls={panelId} onClick={(event) => { event.stopPropagation(); toggle(lap.lapIndex); }}>
                            <ChevronDown aria-hidden="true" className={cn('h-4 w-4 shrink-0 text-g-muted transition-transform motion-reduce:transition-none', isOpen && 'rotate-180')} />
                            <span className="truncate">{name}</span>
                          </button>
                        ) : <span className="block truncate ps-[1.375rem] text-base font-semibold text-g-text">{name}</span>}
                        {showGrade ? <PhoneExtra className="ps-[1.375rem]" parts={[[t('Grade'), formatGrade(grades?.get(lap.lapIndex))]]} /> : null}
                      </th>
                      <td className={td}>
                        <bdi dir="ltr">{formatDistanceValue(lap.distanceKm)}</bdi>
                        {wasOf(lap) != null ? <span className="g-tm-was block" data-testid={`lap-watch-km-${lap.lapIndex}`}><bdi dir="ltr">{formatDistanceValue(wasOf(lap)!)}</bdi></span> : null}
                      </td>
                      <td className={td}><bdi dir="ltr">{formatWorkoutLapDuration(lap)}</bdi></td>
                      <td className={cn(td, 'font-semibold !text-g-text')}>
                        <bdi dir="ltr">{rowPace(lap)}</bdi>
                        {wasOf(lap) ? <span className="g-tm-was block"><bdi dir="ltr">{paceClock(lapSeconds(lap) / wasOf(lap)!)}</bdi></span> : null}
                      </td>
                      {showGrade ? <td className={cn(td, 'hidden sm:table-cell')} data-testid={`lap-grade-${lap.lapIndex}`}>{ltr(formatGrade(grades?.get(lap.lapIndex)))}</td> : null}
                      <td className={td}>{lap.avgHr > 0 ? lap.avgHr : '—'}</td>
                    </tr>
                    {isOpen ? kms.map((km) => (
                      <tr key={km.key} id={km.index === 1 ? panelId : undefined} className="bg-[rgba(255,255,255,0.025)]">
                        <th scope="row" className="whitespace-nowrap py-2 pe-2 ps-[1.375rem] text-start t-small font-normal text-g-muted">
                          {t('Km {number}', { number: km.index })}
                        </th>
                        <td className={subTd}><bdi dir="ltr">{formatDistanceValue(km.distanceMeters / 1000)}</bdi></td>
                        <td className={subTd}><bdi dir="ltr">{formatDuration(km.timeSeconds)}</bdi></td>
                        <td className={subTd}><bdi dir="ltr">{paceClock(km.paceSeconds)}</bdi></td>
                        {showGrade ? <td className={cn(subTd, 'hidden sm:table-cell')} /> : null}
                        <td className={subTd}>{km.avgHr ?? '—'}</td>
                      </tr>
                    )) : null}
                  </tbody>
                );
              })}
            </table>
          )}
        </div>
      ) : null}
    </GlassCard>
  );
}
