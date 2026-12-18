import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  CirclePause,
  Flag,
  Link2,
  MessageCircle,
  Timer,
  Unplug,
  UserRound,
} from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
import { BottomSheet, useIsDesktopDialog } from '../ui/bottom-sheet';
import { GlassAvatar } from '../glass';
import { WeekStrip } from './WeekStrip';
import { PushBell } from './PushBell';
import type { CoachAthletePushStatusDto } from '../../api/contracts';
import { ReasonChipBadge, useLongPress } from './AthleteRosterParts';
import { getAttentionLink, getAttentionReasonInfo, getConversationLink } from '../../utils/needsAttention';
import { pickReasonChip, reasonChipText } from '../../utils/athletesScreen.ts';
import type { WeekStripDay } from '../../utils/weekStrip.ts';
import { setRosterSettings } from '../../api/coach';
import { toApiError } from '../../api/client';
import { sendGarminReminder } from './garminReminder';
import { SeasonPeek } from './season/SeasonPeek';
import { formatPace } from '../../utils/formatters';
import {
  COACH_SETTABLE_STATUSES,
  addDaysIso,
  lastRunLabel,
  lastRunValue,
  pausedLabel,
  raceLabel,
  sectionLabel,
  statusLabel,
  toStatusDraft,
  validateStatusDraft,
  type RingState,
  type StatusDraft,
  type TileRow,
  type TileSection,
} from '../../utils/athleteTiles.ts';

// Coach Athletes screen on the phone (below lg): tiles (default) or a compact list, the peek sheet and the
// status sheet. The desktop table in PlanningAthletes stays as it is.

export type AthletesMobileView = 'tiles' | 'list';

export type TileItem = {
  row: TileRow;
  ring: RingState;
  imageUrl?: string | null;
  days: ReadonlyArray<WeekStripDay>;
  /** The age turned today, on the athlete's birthday (a cake on the avatar). */
  birthdayAge?: number | null;
  /** Phone notifications on / partly / off: a bell beside the name. Missing = not loaded, no bell. */
  push?: CoachAthletePushStatusDto;
};

const TONE_COLOR: Record<string, string> = {
  missed: 'var(--g-missed)',
  partial: 'var(--g-partial)',
  planned: 'var(--g-accent)',
  neutral: 'var(--g-text-2)',
};

function reasonColor(flags: ReadonlyArray<string>): string | undefined {
  const chip = pickReasonChip(flags);
  return chip ? TONE_COLOR[getAttentionReasonInfo(chip.reason).tone] ?? TONE_COLOR.partial : undefined;
}

const notConnected = (row: TileRow) => row.garminStatus === 'not_connected';

// ---------------------------------------------------------------------------------------------
// Ring

/**
 * The weekly ring: the arc is done / target, the small tick is where the athlete should be by now, a thin
 * outer arc shows how far above the target, a dashed track means no target. Purple on track, amber behind,
 * neutral early in the week, in a taper week or while paused.
 */
export function TileRing({ ring, size = 64, hideValue = false, children }: { ring: RingState; size?: number; hideValue?: boolean; children?: ReactNode }) {
  const stroke = size >= 100 ? 8 : 6;
  const r = (size - stroke) / 2 - 3;
  const c = 2 * Math.PI * r;
  const center = size / 2;
  const color = ring.tone === 'track' ? 'var(--g-accent)' : ring.tone === 'behind' ? 'var(--g-partial)' : 'var(--g-text-2)';
  const tickAngle = ring.expected !== null ? ring.expected * 2 * Math.PI - Math.PI / 2 : null;
  const outerR = r + stroke / 2 + 2.5;
  const outerC = 2 * Math.PI * outerR;
  return (
    <span className="g-ring relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} data-tone={ring.tone}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="absolute inset-0">
        <circle
          cx={center} cy={center} r={r} fill="none"
          stroke="rgba(255,255,255,0.10)" strokeWidth={stroke}
          strokeDasharray={ring.target === null ? '3 4' : undefined}
        />
        {ring.target !== null && ring.progress > 0 ? (
          <circle
            cx={center} cy={center} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${Math.max(0.001, ring.progress) * c} ${c}`}
            transform={`rotate(-90 ${center} ${center})`}
            className="g-ring-arc"
          />
        ) : null}
        {ring.over > 0 ? (
          <circle
            cx={center} cy={center} r={outerR} fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" opacity={0.85}
            strokeDasharray={`${Math.min(1, ring.over) * outerC} ${outerC}`}
            transform={`rotate(-90 ${center} ${center})`}
          />
        ) : null}
        {tickAngle !== null && ring.expected! > 0 && ring.expected! < 1 && ring.tone !== 'paused' ? (
          <line
            x1={center + (r - stroke / 2 - 1) * Math.cos(tickAngle)}
            y1={center + (r - stroke / 2 - 1) * Math.sin(tickAngle)}
            x2={center + (r + stroke / 2 + 1) * Math.cos(tickAngle)}
            y2={center + (r + stroke / 2 + 1) * Math.sin(tickAngle)}
            stroke="var(--g-text)" strokeWidth={2} strokeLinecap="round"
          />
        ) : null}
      </svg>
      <span className="relative flex flex-col items-center leading-none">
        {children ?? (
          <span className={cn('g-num font-semibold text-g-text', size >= 100 ? 'text-[26px]' : 'text-[16px]')} dir="ltr">
            {hideValue ? '—' : ring.valueText}
          </span>
        )}
      </span>
    </span>
  );
}

function ringAria(ring: RingState): string {
  if (ring.target === null) return t('{value} this week, no target', { value: ring.unit === 'minutes' ? t('{value}m', { value: Math.round(ring.done) }) : t('{value} km', { value: ring.valueText }) });
  const done = ring.unit === 'minutes' ? Math.round(ring.done) : ring.valueText;
  const target = ring.unit === 'minutes' ? Math.round(ring.target) : Math.round(ring.target * 10) / 10;
  return ring.unit === 'minutes'
    ? t('{done} of {target} minutes this week', { done, target })
    : t('{done} of {target} km this week', { done, target });
}

// ---------------------------------------------------------------------------------------------
// Tile / list row

/** The one status line under the ring: break, Garmin not connected, the most urgent reason, taper, race. */
function TileStatusLine({ item, todayIso }: { item: TileItem; todayIso: string }) {
  const { row, ring } = item;
  const paused = pausedLabel(row.tile);
  if (paused) {
    return <span className="g-tile-line text-g-text-2"><CirclePause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{paused}</span>;
  }
  if (notConnected(row)) {
    return <span className="g-tile-line text-g-text-2"><Unplug className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{t('Not connected to Garmin')}</span>;
  }
  if (row.flags.length > 0) return <ReasonChipBadge flags={row.flags} className="max-w-full" />;
  if (ring.tone === 'taper') {
    return <span className="g-tile-line text-g-text-2"><Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{t('Tapering before a race')}</span>;
  }
  const race = raceLabel(row.tile.nextRace, todayIso);
  return race ? <span className="g-tile-line text-g-accent-soft"><Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{race}</span> : null;
}

/** Break (and who reported it), taper and the next race in the peek; the computer's "Need attention" column passes pauseOnly (goals have their own column). */
export function AthleteStatusNotes({ row, ring, todayIso, compact = false, pauseOnly = false }: { row: TileRow; ring: RingState; todayIso: string; compact?: boolean; pauseOnly?: boolean }) {
  const paused = pausedLabel(row.tile);
  const race = pauseOnly ? null : raceLabel(row.tile.nextRace, todayIso);
  const taper = !pauseOnly && ring.tone === 'taper';
  if (!paused && !race && !taper) return null;
  const icon = compact ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0';
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', compact && 'g-small')} data-testid="athlete-status-notes">
      {paused ? <span className="g-tile-line text-g-text-2"><CirclePause className={icon} aria-hidden="true" />{paused}{row.tile.coachStatusSource === 'athlete' ? ` · ${t('reported by the athlete')}` : ''}</span> : null}
      {taper ? <span className="g-tile-line text-g-text-2"><Flag className={icon} aria-hidden="true" />{t('Tapering before a race')}</span> : null}
      {race ? <span className="g-tile-line text-g-accent-soft"><Flag className={icon} aria-hidden="true" />{race}</span> : null}
    </div>
  );
}

function statusText(item: TileItem, todayIso: string): string {
  const { row, ring } = item;
  const paused = pausedLabel(row.tile);
  if (paused) return paused;
  if (notConnected(row)) return t('Not connected to Garmin');
  const chip = pickReasonChip(row.flags);
  if (chip) return reasonChipText(chip);
  if (ring.tone === 'taper') return t('Tapering before a race');
  return raceLabel(row.tile.nextRace, todayIso) ?? '';
}

/** The avatar with its dots: Garmin to reconnect (bottom), and on the computer's roster an unpaid month (top). */
export function AvatarWithBadge({ row, imageUrl, size, unpaid = false, birthdayAge = null }: { row: TileRow; imageUrl?: string | null; size: 'sm' | 'md' | 'lg'; unpaid?: boolean; birthdayAge?: number | null }) {
  return (
    <span className="relative shrink-0">
      <GlassAvatar name={row.name} email={row.email} imageUrl={imageUrl} size={size} />
      {birthdayAge ? (
        <span className="g-bday-badge" title={t('Birthday today · {age}', { age: birthdayAge })} data-testid="avatar-birthday">
          <span aria-hidden="true">🎂</span>
          <span className="sr-only">{t('Birthday today · {age}', { age: birthdayAge })}</span>
        </span>
      ) : null}
      {unpaid ? (
        <span className="g-unpaid-badge" title={t('Unpaid')} data-testid="avatar-unpaid">
          <span className="sr-only">{t('Unpaid')}</span>
        </span>
      ) : null}
      {row.garminStatus === 'needs_reconnect' ? (
        <span className="g-reconnect-badge" title={t('Garmin needs reconnecting')}>
          <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
          <span className="sr-only">{t('Garmin needs reconnecting')}</span>
        </span>
      ) : null}
    </span>
  );
}

type TileProps = {
  item: TileItem;
  view: AthletesMobileView;
  todayIso: string;
  selectionMode: boolean;
  selected: boolean;
  onOpen: () => void;
  onToggleSelect: () => void;
  onStartSelect: () => void;
};

function AthleteTile({ item, view, todayIso, selectionMode, selected, onOpen, onToggleSelect, onStartSelect }: TileProps) {
  const { row, ring } = item;
  const { consumeClick, ...pressHandlers } = useLongPress(onStartSelect);
  const lastRun = lastRunLabel(row.lastRunDate, todayIso);
  const hideValue = notConnected(row) && ring.done === 0;
  const paused = Boolean(row.tile.coachStatus);
  const accent = !paused ? reasonColor(row.flags) : undefined;
  const label = [
    row.name,
    row.groupName,
    hideValue ? '' : ringAria(ring),
    ring.overText ? t('{over} above the target', { over: ring.overText }) : '',
    statusText(item, todayIso),
    lastRun.text,
    selectionMode ? (selected ? t('Selected') : t('Not selected')) : '',
  ].filter(Boolean).join(', ');

  const check = selectionMode ? (
    <span className={cn('g-tile-check', selected && 'is-on')} aria-hidden="true">{selected ? <Check className="h-3.5 w-3.5" /> : null}</span>
  ) : null;

  const name = item.push ? (
    <span className="g-tile-name-row"><span className="g-tile-name">{row.name}</span><PushBell row={item.push} /></span>
  ) : <span className="g-tile-name">{row.name}</span>;
  const group = row.groupName ? <span className="g-tile-group">{row.groupName}</span> : null;
  // Tiles: done and target together inside the ring ("22" over "/45"), the unit under it.
  // List: a plain ring with the whole "22 / 45 ק"מ" beside it.
  const ringNode = view === 'tiles' ? (
    <TileRing ring={ring} size={72} hideValue={hideValue}>
      <span className="g-num text-[18px] font-semibold text-g-text" dir="ltr">{hideValue ? '—' : ring.valueText}</span>
      {!hideValue && ring.targetShort ? <span className="g-tile-ring-target g-num" dir="ltr">{ring.targetShort}</span> : null}
    </TileRing>
  ) : (
    <TileRing ring={ring} size={40}><span /></TileRing>
  );
  const unitText = ring.unit === 'minutes' ? t('min this week') : t('km this week');
  const targetLine = view === 'tiles' ? (
    <span className="g-tile-target" dir="auto">
      {hideValue ? '' : ring.target === null ? `${unitText} · ${ring.targetText}` : unitText}
      {ring.overText ? <span className="g-tile-over" dir="ltr">{ring.overText}</span> : null}
    </span>
  ) : (
    <span className="g-tile-target" dir="auto">
      {hideValue ? '' : ring.target === null ? `${ring.unit === 'minutes' ? Math.round(ring.done) : ring.valueText} ${ring.unit === 'minutes' ? t('min') : t('km')} · ${ring.targetText}` : ring.fractionText}
      {ring.overText ? <span className="g-tile-over" dir="ltr">{ring.overText}</span> : null}
    </span>
  );
  const lastRunNode = <span className={cn('g-tile-last', lastRun.stale && 'is-stale')}>{lastRun.text}</span>;

  return (
    <li className="min-w-0 list-none" data-athlete-tile={row.athleteId}>
      <button
        type="button"
        className={cn(view === 'tiles' ? 'g-athlete-tile' : 'g-athlete-line', paused && 'is-paused', selected && 'is-selected', accent && 'has-reason')}
        style={accent ? { ['--tile-reason' as string]: accent } : undefined}
        aria-label={label}
        aria-pressed={selectionMode ? selected : undefined}
        aria-haspopup={selectionMode ? undefined : 'dialog'}
        onClick={() => {
          if (consumeClick()) return;
          if (selectionMode) onToggleSelect(); else onOpen();
        }}
        {...pressHandlers}
      >
        {view === 'tiles' ? (
          <>
            <span className="flex min-w-0 items-start gap-2">
              <AvatarWithBadge row={row} imageUrl={item.imageUrl} size="sm" birthdayAge={item.birthdayAge} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">{name}{group}</span>
              {check}
            </span>
            <span className="flex min-w-0 items-center gap-3">
              {ringNode}
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                {targetLine}
                {lastRunNode}
              </span>
            </span>
            <span className="g-tile-status"><TileStatusLine item={item} todayIso={todayIso} /></span>
            <WeekStrip days={item.days} name={row.name} className="g-tile-strip" />
          </>
        ) : (
          <>
            <AvatarWithBadge row={row} imageUrl={item.imageUrl} size="md" birthdayAge={item.birthdayAge} />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex min-w-0 items-baseline gap-2">{name}{group ? <span className="g-tile-group shrink-0">· {row.groupName}</span> : null}</span>
              <span className="flex min-w-0 items-center gap-2"><TileStatusLine item={item} todayIso={todayIso} /></span>
              {lastRunNode}
            </span>
            <span className="flex shrink-0 flex-col items-center gap-0.5">
              {ringNode}
              {targetLine}
            </span>
            {check}
          </>
        )}
      </button>
    </li>
  );
}

type GridProps = {
  groups: ReadonlyArray<{ section: TileSection | null; items: TileItem[] }>;
  view: AthletesMobileView;
  todayIso: string;
  selectionMode: boolean;
  selectedIds: ReadonlySet<string>;
  onOpen: (athleteId: string) => void;
  onToggleSelect: (athleteId: string) => void;
  onStartSelect: (athleteId: string) => void;
};

/** Sections (attention sort) or one flat run of tiles / list rows. */
export function AthleteTilesView({ groups, view, todayIso, selectionMode, selectedIds, onOpen, onToggleSelect, onStartSelect }: GridProps) {
  return (
    <div className="flex min-w-0 flex-col gap-4 lg:hidden" data-testid="athletes-mobile" data-view={view}>
      {groups.map((group) => (
        <section key={group.section ?? 'all'} className="flex min-w-0 flex-col gap-2" aria-label={group.section ? sectionLabel(group.section) : t('Athletes')}>
          {group.section ? (
            <h2 className={cn('g-tile-section', group.section === 'attention' && 'is-attention')}>
              {sectionLabel(group.section)}
              <span aria-hidden="true">·</span>
              <span className="g-num">{group.items.length}</span>
            </h2>
          ) : null}
          <ul className={cn('m-0 min-w-0 p-0', view === 'tiles' ? 'g-tile-grid' : 'g-line-list')}>
            {group.items.map((item) => (
              <AthleteTile
                key={item.row.athleteId}
                item={item}
                view={view}
                todayIso={todayIso}
                selectionMode={selectionMode}
                selected={selectedIds.has(item.row.athleteId)}
                onOpen={() => onOpen(item.row.athleteId)}
                onToggleSelect={() => onToggleSelect(item.row.athleteId)}
                onStartSelect={() => onStartSelect(item.row.athleteId)}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Loading placeholder in the tile shape (no spinner). */
export function AthleteTilesSkeleton({ view }: { view: AthletesMobileView }) {
  return (
    <div className="lg:hidden" aria-busy="true" aria-label={t('Loading athletes...')} data-testid="athletes-mobile-skeleton">
      <ul className={cn('m-0 min-w-0 p-0', view === 'tiles' ? 'g-tile-grid' : 'g-line-list')}>
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index} className={cn('list-none', view === 'tiles' ? 'g-athlete-tile' : 'g-athlete-line', 'g-skeleton-tile')} aria-hidden="true">
            <span className="g-skel h-4 w-2/3" />
            <span className="flex items-center gap-3"><span className="g-skel h-14 w-14 rounded-full" /><span className="g-skel h-3 flex-1" /></span>
            <span className="g-skel h-3 w-1/2" />
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Peek

type PeekProps = {
  items: ReadonlyArray<TileItem>;
  index: number | null;
  onIndexChange: (index: number | null) => void;
  todayIso: string;
  weekStart: string;
  /** Payment and health-declaration chips, built by the screen that owns those lists. */
  chips?: ReactNode;
  openPath: string;
  linkState?: unknown;
  onSchedule: () => void;
  onStatus: () => void;
  /** Opens the what-if race forecast for this athlete (no race needed). */
  onForecast?: () => void;
};

const SWIPE_MIN_PX = 60;

/**
 * The peek: one athlete's week at a glance (ring + four tiles, one chip row, the one thing to handle, 13 weeks of
 * planned against done), the few actions a coach takes from the roster, and a way through to the athlete.
 * Phone: the arrows flank the open button (a horizontal swipe moves too); the X sits alone in the corner.
 * Computer: a side drawer, arrows in the header, the list behind stays clickable.
 */
export function AthletePeek({ items, index, onIndexChange, todayIso, chips, openPath, linkState, onSchedule, onStatus, onForecast }: PeekProps) {
  const item = index !== null ? items[index] : undefined;
  const isDesktop = useIsDesktopDialog();
  const [reminder, setReminder] = useState<{ state: 'idle' | 'sending' | 'sent' | 'failed'; message: string }>({ state: 'idle', message: '' });
  const [swipeFrom, setSwipeFrom] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => { setReminder({ state: 'idle', message: '' }); }, [item?.row.athleteId]);

  if (!item) return <BottomSheet open={false} onOpenChange={() => onIndexChange(null)} title="" />;
  const { row, ring } = item;
  const total = items.length;
  const go = (step: number) => onIndexChange(((index ?? 0) + step + total) % total);
  const lastRun = lastRunValue(row.lastRunDate, todayIso);
  const paused = pausedLabel(row.tile);
  const hideValue = notConnected(row) && ring.done === 0;
  const race = raceLabel(row.tile.nextRace, todayIso);
  const reason = row.flags.length > 0 && !paused ? pickReasonChip(row.flags) : null;
  const reasonLink = reason ? getAttentionLink(reason.reason, row.athleteId) : null;
  const reasonTone = reason ? reasonColor(row.flags) : undefined;
  const noNext = !paused && !row.tile.nextWorkout;
  const hasChips = Boolean(race || paused || ring.tone === 'taper' || noNext || chips);

  const sendReminder = async () => {
    setReminder({ state: 'sending', message: '' });
    const result = await sendGarminReminder(row.athleteId);
    setReminder({ state: result.ok ? 'sent' : 'failed', message: result.message });
  };

  const arrow = (step: -1 | 1, big: boolean) => (
    <button
      type="button"
      className="g-icon-btn"
      onClick={() => go(step)}
      aria-label={step < 0 ? t('Previous athlete') : t('Next athlete')}
      data-testid={step < 0 ? 'peek-prev' : 'peek-next-athlete'}
    >
      {step < 0
        ? <ChevronRight className={big ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden="true" />
        : <ChevronLeft className={big ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden="true" />}
    </button>
  );

  const subtitle = [row.groupName || t('No group'), total > 1 ? t('{n} of {total}', { n: (index ?? 0) + 1, total }) : ''].filter(Boolean).join(' · ');
  const title = (
    <span className="flex min-w-0 items-center gap-3">
      <AvatarWithBadge row={row} imageUrl={item.imageUrl} size="md" birthdayAge={item.birthdayAge} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="break-words">{row.name}</span>
        <span className="g-small g-sub g-num font-normal" aria-live="polite">{subtitle}</span>
      </span>
      {isDesktop && total > 1 ? (
        <span className="g-peek-nav" role="group" aria-label={t('Browse athletes')}>{arrow(-1, false)}{arrow(1, false)}</span>
      ) : null}
    </span>
  );

  const cta = (
    <Link to={openPath} state={linkState} className="g-btn g-btn-accent min-w-0 flex-1 justify-center" data-testid="peek-open">
      <UserRound className="h-4 w-4" aria-hidden="true" />
      {t('Open the athlete')}
    </Link>
  );

  const tile = (label: string, value: ReactNode, muted = false) => (
    <div className="g-peek-tile">
      <span className="t-caption g-muted">{label}</span>
      <span className={cn('g-small font-semibold', muted ? 'g-muted' : 'text-g-text')}>{value}</span>
    </div>
  );

  return (
    <BottomSheet
      open
      onOpenChange={(open) => { if (!open) onIndexChange(null); }}
      title={title}
      size="md"
      closeButton
      side
      data-testid="athlete-peek"
      footer={isDesktop || total < 2 ? cta : (
        <div className="flex w-full min-w-0 items-center gap-2" data-testid="peek-footer-nav">
          {arrow(-1, true)}
          {cta}
          {arrow(1, true)}
        </div>
      )}
    >
      <div
        className="g-peek-body flex min-w-0 flex-col gap-3"
        onTouchStart={(event) => { const point = event.touches[0]; setSwipeFrom(point ? { x: point.clientX, y: point.clientY } : null); }}
        onTouchEnd={(event) => {
          const point = event.changedTouches[0];
          const from = swipeFrom;
          setSwipeFrom(null);
          if (!from || !point || total < 2) return;
          const dx = point.clientX - from.x;
          // Swiping left moves to the next athlete (the left arrow), right to the previous one.
          if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(point.clientY - from.y) < Math.abs(dx) / 2) go(dx < 0 ? 1 : -1);
        }}
      >
        <div className="flex min-w-0 items-center gap-4">
          <TileRing ring={ring} size={92} hideValue={hideValue}>
            <span className="g-num text-[22px] font-semibold text-g-text" dir="ltr">{hideValue ? '—' : ring.valueText}</span>
            <span className="g-small g-sub mt-0.5" dir="auto">{hideValue ? '' : ring.targetText}</span>
            {ring.overText ? <span className="g-tile-over mt-0.5" dir="ltr">{ring.overText}</span> : null}
          </TileRing>
          <div className="g-peek-tiles" data-testid="peek-tiles">
            {tile(t('Threshold pace'), formatPace(row.thresholdPaceSeconds), row.thresholdPaceSeconds === null)}
            {tile(t('HR range 70%'), row.easyHrLow !== null && row.easyHrHigh !== null
              ? <bdi className="g-num" dir="ltr">{`${row.easyHrLow}–${row.easyHrHigh}`}</bdi>
              : '—', row.easyHrHigh === null)}
            {tile(t('Easy pace'), formatPace(row.easyPaceSeconds), row.easyPaceSeconds === null)}
            {tile(t('Last run'), lastRun.text, lastRun.stale)}
          </div>
        </div>

        {hasChips ? (
          <div className="g-peek-chips" data-testid="peek-chips">
            {paused ? <span className="g-peek-chip"><CirclePause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{paused}{row.tile.coachStatusSource === 'athlete' ? ` · ${t('reported by the athlete')}` : ''}</span> : null}
            {ring.tone === 'taper' ? <span className="g-peek-chip"><Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{t('Tapering before a race')}</span> : null}
            {race ? <span className="g-peek-chip is-race"><Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{race}</span> : null}
            {chips}
            {noNext ? <span className="g-peek-chip is-muted">{t('No next workout')}</span> : null}
          </div>
        ) : null}

        {notConnected(row) ? (
          <div className="g-peek-note">
            <span className="g-tile-line"><Unplug className="h-4 w-4 shrink-0" aria-hidden="true" />{t('Not connected to Garmin')}</span>
            <button type="button" className="g-btn g-btn-sm" disabled={reminder.state === 'sending' || reminder.state === 'sent'} onClick={() => void sendReminder()}>
              {reminder.state === 'sending' ? t('Sending...') : reminder.state === 'sent' ? t('Sent today') : t('Send reminder')}
            </button>
            {reminder.message ? <p className={cn('g-small m-0 w-full', reminder.state === 'failed' ? 'text-missed' : 'g-sub')} role="status">{reminder.message}</p> : null}
          </div>
        ) : null}

        {/* The one thing to handle: a single row that does it (opens the run / chat / board); back returns to this peek. */}
        {reason && reasonLink ? (
          <Link
            to={reasonLink.to}
            state={{ ...(reasonLink.state ?? {}), ...((linkState as Record<string, unknown> | undefined) ?? {}) }}
            className="g-peek-reason"
            style={reasonTone ? ({ '--peek-reason': reasonTone } as CSSProperties) : undefined}
            data-testid="peek-reason"
          >
            <span className="min-w-0 flex-1 break-words font-semibold text-g-text">{reasonChipText(reason)}</span>
            <span className="g-small inline-flex shrink-0 items-center gap-0.5 text-g-accent-soft">{reasonLink.label}<ChevronLeft className="h-4 w-4" aria-hidden="true" /></span>
          </Link>
        ) : null}

        {/* Where the athlete stands on the way to the goal: the season arc (13 weeks of planned vs done when there is no season plan). */}
        <SeasonPeek key={row.athleteId} athleteId={row.athleteId} />

        <div className="g-peek-acts" data-testid="peek-actions">
          <Link to={getConversationLink(row.athleteId)} state={linkState} className="g-peek-act"><span className="g-peek-act-icon"><MessageCircle className="h-5 w-5" aria-hidden="true" /></span>{t('Message')}</Link>
          <button type="button" className="g-peek-act" onClick={onSchedule}><span className="g-peek-act-icon"><CalendarPlus className="h-5 w-5" aria-hidden="true" /></span>{t('Schedule')}</button>
          {onForecast ? <button type="button" className="g-peek-act" onClick={onForecast}><span className="g-peek-act-icon"><Timer className="h-5 w-5" aria-hidden="true" /></span>{t('Forecast')}</button> : null}
          <button type="button" className="g-peek-act" onClick={onStatus}><span className="g-peek-act-icon"><CirclePause className="h-5 w-5" aria-hidden="true" /></span>{t('Status')}</button>
        </div>
      </div>
    </BottomSheet>
  );
}

// ---------------------------------------------------------------------------------------------
// Status sheet

type StatusSheetProps = {
  row: TileRow | null;
  todayIso: string;
  onClose: () => void;
  onSaved: () => void;
};

const UNTIL_CHIPS: ReadonlyArray<{ days: number | null; label: string }> = [
  { days: 7, label: 'A week' },
  { days: 14, label: 'Two weeks' },
  { days: 30, label: 'A month' },
  { days: null, label: 'No end date' },
];

/** Coach status (injured / limited / sick / vacation, until a date) and the weekly target unit, one save. */
export function AthleteStatusSheet({ row, todayIso, onClose, onSaved }: StatusSheetProps) {
  const [draft, setDraft] = useState<StatusDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setDraft(row ? toStatusDraft(row.tile) : null);
    setError('');
  }, [row]);

  const patch = (next: Partial<StatusDraft>) => setDraft((current) => (current ? { ...current, ...next } : current));
  const save = async () => {
    if (!row || !draft) return;
    const checked = validateStatusDraft(draft, todayIso);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await setRosterSettings(row.athleteId, checked.body);
      onSaved();
      onClose();
    } catch (err) {
      setError(toApiError(err).message || t('Could not save'));
    } finally {
      setSaving(false);
    }
  };

  const awayByAthlete = row?.tile.coachStatusSource === 'athlete' ? pausedLabel(row.tile) : null;
  return (
    <BottomSheet
      open={row !== null && draft !== null}
      onOpenChange={(open) => { if (!open && !saving) onClose(); }}
      dismissible={!saving}
      title={row ? t('Status for {name}', { name: row.name }) : ''}
      description={t('While a status is on, missed-workout alerts are muted and the athlete moves to "On a break".')}
      data-testid="athlete-status-sheet"
      footer={(
        <>
          <button type="button" className="g-btn" onClick={onClose} disabled={saving}>{t('Cancel')}</button>
          <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={saving}>{saving ? t('Saving...') : t('Save')}</button>
        </>
      )}
    >
      {draft ? (
        <div className="flex min-w-0 flex-col gap-4">
          {awayByAthlete ? <p className="g-small g-sub m-0">{t('The athlete reported: {status}', { status: awayByAthlete })}</p> : null}
          <fieldset className="g-sheet-group">
            <legend className="g-label">{t('Status')}</legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Status')}>
              <button type="button" role="radio" className="g-chip g-chip-sm g-glass" aria-checked={draft.status === ''} onClick={() => patch({ status: '', until: '' })}>{t('No status')}</button>
              {COACH_SETTABLE_STATUSES.map((status) => (
                <button key={status} type="button" role="radio" className="g-chip g-chip-sm g-glass" aria-checked={draft.status === status} onClick={() => patch({ status })}>{statusLabel(status)}</button>
              ))}
            </div>
          </fieldset>
          {draft.status ? (
            <fieldset className="g-sheet-group">
              <legend className="g-label">{t('Until')}</legend>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Until')}>
                {UNTIL_CHIPS.map((chip) => {
                  const value = chip.days === null ? '' : addDaysIso(todayIso, chip.days);
                  return (
                    <button key={chip.label} type="button" role="radio" className="g-chip g-chip-sm g-glass" aria-checked={draft.until === value} onClick={() => patch({ until: value })}>
                      {t(chip.label)}
                    </button>
                  );
                })}
              </div>
              <label className="g-small g-sub mt-2 flex items-center gap-2">
                {t('Other date')}
                <input type="date" className="g-input min-h-11 w-auto" min={todayIso} value={draft.until} onChange={(event) => patch({ until: event.target.value })} />
              </label>
            </fieldset>
          ) : null}
          <fieldset className="g-sheet-group">
            <legend className="g-label">{t('Weekly target in')}</legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Weekly target in')}>
              <button type="button" role="radio" className="g-chip g-chip-sm g-glass" aria-checked={draft.unit === 'km'} onClick={() => patch({ unit: 'km' })}>{t('km')}</button>
              <button type="button" role="radio" className="g-chip g-chip-sm g-glass" aria-checked={draft.unit === 'minutes'} onClick={() => patch({ unit: 'minutes' })}>{t('Minutes')}</button>
            </div>
            {draft.unit === 'minutes' ? (
              <label className="g-small g-sub mt-2 flex items-center gap-2">
                {t('Minutes a week')}
                <input
                  type="number" inputMode="numeric" min={1} max={1500} className="g-input min-h-11 w-24"
                  value={draft.minutes} onChange={(event) => patch({ minutes: event.target.value })}
                />
              </label>
            ) : null}
            <p className="g-small g-muted m-0 mt-1">{t('Minutes suit beginners and run-walk: the ring counts time, not distance.')}</p>
          </fieldset>
          {error ? <p className="g-small text-missed m-0" role="alert">{error}</p> : null}
        </div>
      ) : null}
    </BottomSheet>
  );
}
