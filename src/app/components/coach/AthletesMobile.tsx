import { useEffect, useState, type ReactNode } from 'react';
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
  Pencil,
  SquareCheck,
  Timer,
  Trash2,
  Unplug,
  UserRound,
} from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
import { BottomSheet } from '../ui/bottom-sheet';
import { GlassAvatar } from '../glass';
import { WeekStrip } from './WeekStrip';
import { ReasonChipBadge, useLongPress } from './AthleteRosterParts';
import { getAttentionLink, getAttentionReasonInfo, getConversationLink, getMostUrgentReason } from '../../utils/needsAttention';
import { pickReasonChip, reasonChipText } from '../../utils/athletesScreen.ts';
import type { WeekStripDay } from '../../utils/weekStrip.ts';
import { setRosterSettings } from '../../api/coach';
import { toApiError } from '../../api/client';
import { sendGarminReminder } from './garminReminder';
import {
  COACH_SETTABLE_STATUSES,
  addDaysIso,
  buildTrend,
  doneLabel,
  lastRunLabel,
  paceLabel,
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

/** Break (and who reported it), taper and the next race: the same lines in the peek and the computer's "Reason" column. */
export function AthleteStatusNotes({ row, ring, todayIso, compact = false }: { row: TileRow; ring: RingState; todayIso: string; compact?: boolean }) {
  const paused = pausedLabel(row.tile);
  const race = raceLabel(row.tile.nextRace, todayIso);
  if (!paused && !race && ring.tone !== 'taper') return null;
  const icon = compact ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0';
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', compact && 'g-small')} data-testid="athlete-status-notes">
      {paused ? <span className="g-tile-line text-g-text-2"><CirclePause className={icon} aria-hidden="true" />{paused}{row.tile.coachStatusSource === 'athlete' ? ` · ${t('reported by the athlete')}` : ''}</span> : null}
      {ring.tone === 'taper' ? <span className="g-tile-line text-g-text-2"><Flag className={icon} aria-hidden="true" />{t('Tapering before a race')}</span> : null}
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

function AvatarWithBadge({ row, imageUrl, size }: { row: TileRow; imageUrl?: string | null; size: 'sm' | 'md' | 'lg' }) {
  return (
    <span className="relative shrink-0">
      <GlassAvatar name={row.name} email={row.email} imageUrl={imageUrl} size={size} />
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

  const name = <span className="g-tile-name">{row.name}</span>;
  const group = row.groupName ? <span className="g-tile-group">{row.groupName}</span> : null;
  // Tiles: done and target together inside the ring ("22" over "/45"), the unit under it.
  // List: a plain ring with the whole "22 / 45 ק״מ" beside it.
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
      {hideValue ? '' : `${ring.unit === 'minutes' ? Math.round(ring.done) : ring.valueText} ${ring.target === null ? `${ring.unit === 'minutes' ? t('min') : t('km')} · ${ring.targetText}` : ring.targetText}`}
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
              <AvatarWithBadge row={row} imageUrl={item.imageUrl} size="sm" />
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
            <AvatarWithBadge row={row} imageUrl={item.imageUrl} size="md" />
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
  /** VDOT, nearest goal, payment, health declaration and what was handled: the computer's table columns. */
  facts?: ReactNode;
  openPath: string;
  linkState?: unknown;
  onSchedule: () => void;
  onStatus: () => void;
  /** Opens the what-if race forecast for this athlete (no race needed). */
  onForecast?: () => void;
  onEdit: () => void;
  onSelect: () => void;
  onDelete: () => void;
};

/**
 * The peek: one athlete's week at a glance (big ring, done / pace in range, trend against last week at the
 * same weekday + 4 weeks), the few actions a coach takes from the roster, and a way through to the athlete.
 */
export function AthletePeek({ items, index, onIndexChange, todayIso, weekStart, facts, openPath, linkState, onSchedule, onStatus, onForecast, onEdit, onSelect, onDelete }: PeekProps) {
  const item = index !== null ? items[index] : undefined;
  const [reminder, setReminder] = useState<{ state: 'idle' | 'sending' | 'sent' | 'failed'; message: string }>({ state: 'idle', message: '' });
  useEffect(() => { setReminder({ state: 'idle', message: '' }); }, [item?.row.athleteId]);

  if (!item) return <BottomSheet open={false} onOpenChange={() => onIndexChange(null)} title="" />;
  const { row, ring } = item;
  const total = items.length;
  const go = (step: number) => onIndexChange(((index ?? 0) + step + total) % total);
  const trend = buildTrend(row, weekStart);
  const maxBar = Math.max(1, ...trend.bars.map((bar) => bar.value));
  const lastRun = lastRunLabel(row.lastRunDate, todayIso);
  const paused = pausedLabel(row.tile);
  const hideValue = notConnected(row) && ring.done === 0;
  const unit = ring.unit === 'minutes' ? t('min') : t('km');
  const urgent = getMostUrgentReason(row.flags);
  const attentionLink = urgent ? getAttentionLink(urgent, row.athleteId) : null;
  const attention = attentionLink && attentionLink.label !== t('Open') ? attentionLink : null;

  const sendReminder = async () => {
    setReminder({ state: 'sending', message: '' });
    const result = await sendGarminReminder(row.athleteId);
    setReminder({ state: result.ok ? 'sent' : 'failed', message: result.message });
  };

  const title = (
    <span className="flex min-w-0 items-center gap-3">
      <AvatarWithBadge row={row} imageUrl={item.imageUrl} size="md" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="break-words">{row.name}</span>
        <span className="g-small g-sub flex flex-wrap items-center gap-x-2 font-normal">{row.groupName || t('No group')}</span>
      </span>
      {total > 1 ? (
        <span className="g-peek-nav" role="group" aria-label={t('Browse athletes')}>
          <button type="button" className="g-icon-btn" onClick={() => go(-1)} aria-label={t('Previous athlete')}>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="g-small g-sub g-num font-normal" dir="ltr" aria-live="polite">{(index ?? 0) + 1}/{total}</span>
          <button type="button" className="g-icon-btn" onClick={() => go(1)} aria-label={t('Next athlete')}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        </span>
      ) : null}
    </span>
  );

  return (
    <BottomSheet
      open
      onOpenChange={(open) => { if (!open) onIndexChange(null); }}
      title={title}
      size="md"
      closeButton
      data-testid="athlete-peek"
      footer={(
        <div className="flex w-full min-w-0 flex-col gap-1">
          <Link to={openPath} state={linkState} className="g-btn g-btn-accent w-full justify-center">
            <UserRound className="h-4 w-4" aria-hidden="true" />
            {t('Open the athlete')}
          </Link>
          <div className="flex w-full min-w-0 items-center justify-between gap-1">
          <button type="button" className="g-peek-minor" onClick={onEdit}><Pencil className="h-4 w-4" aria-hidden="true" />{t('Edit')}</button>
          <button type="button" className="g-peek-minor" onClick={onSelect}><SquareCheck className="h-4 w-4" aria-hidden="true" />{t('Select')}</button>
          <button type="button" className="g-peek-minor text-missed" onClick={onDelete}><Trash2 className="h-4 w-4" aria-hidden="true" />{t('Delete')}</button>
          </div>
        </div>
      )}
    >
      <div className="g-peek-body flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 items-center gap-4">
          <TileRing ring={ring} size={92} hideValue={hideValue}>
            <span className="g-num text-[22px] font-semibold text-g-text" dir="ltr">{hideValue ? '—' : ring.valueText}</span>
            <span className="g-small g-sub mt-0.5" dir="auto">{hideValue ? '' : ring.targetText}</span>
            {ring.overText ? <span className="g-tile-over mt-0.5" dir="ltr">{ring.overText}</span> : null}
          </TileRing>
          <dl className="g-peek-stats m-0 flex min-w-0 flex-1 flex-col gap-1.5">
            <dd className="m-0 g-body">{doneLabel(row)}</dd>
            <dd className="m-0 g-body">{paceLabel(row)}</dd>
            <dd className={cn('m-0 g-small', lastRun.stale ? 'g-muted' : 'g-sub')}>{lastRun.text}</dd>
          </dl>
        </div>

        <AthleteStatusNotes row={row} ring={ring} todayIso={todayIso} />
        {facts}

        {notConnected(row) ? (
          <div className="g-peek-note">
            <span className="g-tile-line"><Unplug className="h-4 w-4 shrink-0" aria-hidden="true" />{t('Not connected to Garmin')}</span>
            <button type="button" className="g-btn g-btn-sm" disabled={reminder.state === 'sending' || reminder.state === 'sent'} onClick={() => void sendReminder()}>
              {reminder.state === 'sending' ? t('Sending...') : reminder.state === 'sent' ? t('Sent today') : t('Send reminder')}
            </button>
            {reminder.message ? <p className={cn('g-small m-0 w-full', reminder.state === 'failed' ? 'text-missed' : 'g-sub')} role="status">{reminder.message}</p> : null}
          </div>
        ) : null}

        {row.flags.length > 0 && !paused ? (
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <ReasonChipBadge flags={row.flags} />
              {/* The same direct action as the computer's row menu ("Send to the watch", "Open the conversation"). */}
              {attention ? (
                <Link to={attention.to} state={linkState} className="g-btn g-btn-sm" data-testid="peek-attention-action">{attention.label}</Link>
              ) : null}
            </div>
            <Link to="/planning" className="g-small text-g-accent-soft self-start no-underline">{t('Handle on the home screen ›')}</Link>
          </div>
        ) : null}

        <section className="g-peek-trend" aria-label={t('Trend')}>
          <p className="g-small m-0 text-g-text">{trend.text}</p>
          <div className="g-peek-bars" role="img" aria-label={trend.bars.map((bar) => `${bar.current ? t('This week') : bar.weekStart}: ${bar.value} ${unit}`).join(', ')}>
            {trend.bars.map((bar) => (
              <span key={bar.weekStart} className={cn('g-peek-bar', bar.current && 'is-current')}>
                <span className="g-peek-bar-value g-num" dir="ltr">{bar.value ? Math.round(bar.value) : ''}</span>
                <span className="g-peek-bar-fill" style={{ height: `${Math.max(4, (bar.value / maxBar) * 100)}%` }} />
              </span>
            ))}
          </div>
          <div className="g-peek-trend-axis flex justify-between g-small g-muted" aria-hidden="true">
            <span>{t('4 weeks ago')}</span>
            <span>{t('This week')}</span>
          </div>
        </section>

        <div className={cn('grid gap-2', onForecast ? 'grid-cols-4' : 'grid-cols-3')}>
          <Link to={getConversationLink(row.athleteId)} state={linkState} className="g-peek-action"><MessageCircle className="h-5 w-5" aria-hidden="true" />{t('Message')}</Link>
          <button type="button" className="g-peek-action" onClick={onSchedule}><CalendarPlus className="h-5 w-5" aria-hidden="true" />{t('Schedule')}</button>
          {onForecast ? <button type="button" className="g-peek-action" onClick={onForecast}><Timer className="h-5 w-5" aria-hidden="true" />{t('Forecast')}</button> : null}
          <button type="button" className="g-peek-action" onClick={onStatus}><CirclePause className="h-5 w-5" aria-hidden="true" />{t('Status')}</button>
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
