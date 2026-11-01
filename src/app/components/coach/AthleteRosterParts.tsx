import { useCallback, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, MoreVertical } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
import { GlassAvatar, ToneBadge } from '../glass';
import { WeekStrip } from './WeekStrip';
import { AttentionReasonBadge } from './AttentionReasonBadge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { LONG_PRESS_MS, describePaymentDot, formatWeekKm, pickReasonChip, reasonChipText } from '../../utils/athletesScreen.ts';
import { getAttentionLink, getAttentionReasonInfo, sortReasonsByUrgency } from '../../utils/needsAttention';
import type { WeekStripDay } from '../../utils/weekStrip.ts';

const DOT_COLOR: Record<string, string> = {
  good: 'var(--g-actual)',
  bad: 'var(--g-missed)',
  partial: 'var(--g-partial)',
  neutral: 'var(--g-text-2)',
};

/** Coach-only payment status as a small dot (hollow for exempt). It never carries an amount. */
export function PaymentDotMark({ status, withLabel = false }: { status: string | null | undefined; withLabel?: boolean }) {
  const dot = describePaymentDot(status);
  if (!dot) return withLabel ? <span className="g-muted">—</span> : null;
  const label = t('Payment: {status}', { status: dot.label });
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5" title={label} data-payment-dot={dot.tone}>
      <span
        role="img"
        aria-label={label}
        className="inline-block h-2.5 w-2.5 rounded-full"
        style={dot.tone === 'neutral'
          ? { border: `1.5px solid ${DOT_COLOR.neutral}` }
          : { background: DOT_COLOR[dot.tone] }}
      />
      {withLabel ? <span className="g-small g-sub whitespace-nowrap">{dot.label}</span> : null}
    </span>
  );
}

/** One reason chip (icon + words in the reason's tone); further reasons are counted. */
export function ReasonChipBadge({ flags, className }: { flags: ReadonlyArray<string>; className?: string }) {
  const chip = pickReasonChip(flags);
  if (!chip) return null;
  return <AttentionReasonBadge reason={chip.reason} label={reasonChipText(chip)} className={className} />;
}

/**
 * The reason chip as a way in: one reason opens what needs handling (the run to review, the board to resend, the
 * health declaration); "+N" opens a short list of every reason, each to its own place. `backState` brings the coach
 * back to where the chip was (the row, or the same athlete's peek).
 */
export function ReasonChipLink({ flags, athleteId, backState, className }: { flags: ReadonlyArray<string>; athleteId: string; backState?: Record<string, unknown>; className?: string }) {
  const chip = pickReasonChip(flags);
  if (!chip) return null;
  const linkFor = (reason: string) => {
    const link = getAttentionLink(reason, athleteId);
    return { ...link, state: { ...(link.state ?? {}), ...(backState ?? {}) } };
  };
  const badge = <AttentionReasonBadge reason={chip.reason} label={reasonChipText(chip)} className={className} />;
  if (chip.extra === 0) {
    const link = linkFor(chip.reason);
    return (
      <Link to={link.to} state={link.state} className="g-reason-link inline-flex max-w-full no-underline" aria-label={`${chip.label} · ${link.label}`} data-testid="reason-chip-link">
        {badge}
      </Link>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="g-reason-link inline-flex max-w-full" aria-label={t('{count} reasons to handle', { count: chip.extra + 1 })} data-testid="reason-chip-link">
          {badge}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} className="z-[60] min-w-56">
        {sortReasonsByUrgency(flags).map((reason) => {
          const link = linkFor(reason);
          return (
            <DropdownMenuItem key={reason} asChild className="min-h-11 cursor-pointer">
              <Link to={link.to} state={link.state} className="flex min-w-0 items-center justify-between gap-3 no-underline">
                <AttentionReasonBadge reason={reason} label={getAttentionReasonInfo(reason).label} />
                <span className="g-small g-sub whitespace-nowrap">{link.label}</span>
              </Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type AthleteMenuAction = {
  key: string;
  label: string;
  onSelect?: () => void;
  to?: string;
  /** Router state for a link (the back-navigation hint). */
  state?: unknown;
  destructive?: boolean;
  separatorBefore?: boolean;
};

/** The ⋯ menu of an athlete: open, select, edit, delete. Menus of actions stay DropdownMenu. */
export function AthleteActionsMenu({ name, actions, className }: { name: string; actions: ReadonlyArray<AthleteMenuAction>; className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn('g-icon-btn shrink-0', className)}
          aria-label={t('Actions for {name}', { name })}
          title={t('Actions')}
          data-testid="athlete-actions"
        >
          <MoreVertical className="h-4 w-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} className="z-[60] min-w-48">
        {actions.map((action) => (
          <div key={action.key}>
            {action.separatorBefore ? <DropdownMenuSeparator /> : null}
            {action.to ? (
              <DropdownMenuItem asChild className={action.destructive ? 'text-missed focus:text-missed' : undefined}>
                <Link to={action.to} state={action.state}>{action.label}</Link>
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                className={action.destructive ? 'text-missed focus:text-missed' : undefined}
                onSelect={() => action.onSelect?.()}
              >
                {action.label}
              </DropdownMenuItem>
            )}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Long press (touch / pen / mouse hold) without extra dependencies. Moving more than 10px or lifting early
 * cancels; after a long press the next click is swallowed so the row does not also open.
 */
export function useLongPress(onLongPress: () => void, ms = LONG_PRESS_MS) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    origin.current = null;
  }, []);

  return {
    onPointerDown: (event: ReactPointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      fired.current = false;
      clear();
      origin.current = { x: event.clientX, y: event.clientY };
      timer.current = setTimeout(() => {
        fired.current = true;
        timer.current = null;
        onLongPress();
      }, ms);
    },
    onPointerMove: (event: ReactPointerEvent) => {
      const start = origin.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) clear();
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (event: { preventDefault: () => void }) => {
      if (fired.current) event.preventDefault();
    },
    /** True once (and resets) when the click that follows a long press should be ignored. */
    consumeClick: () => {
      const wasFired = fired.current;
      fired.current = false;
      return wasFired;
    },
  };
}

export type AthleteRosterRowProps = {
  athleteId: string;
  name: string;
  email: string;
  imageUrl?: string | null;
  groupName: string;
  hasStats: boolean;
  weekDistanceKm: number | null;
  weekTargetKm: number | null;
  days: ReadonlyArray<WeekStripDay>;
  flags: ReadonlyArray<string>;
  /** undefined = payments unavailable (no dot). */
  paymentStatus?: string;
  href: string;
  linkState?: unknown;
  selectionMode: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  onStartSelect: () => void;
  menu: ReactNode;
};

/**
 * Compact mobile roster row (about 88px): avatar, name, group, km of the week, the week's 7 days,
 * one reason chip and the coach-only payment dot. The row opens the athlete view; with a selection
 * running it toggles the athlete instead. A long press starts a selection.
 */
export function AthleteRosterRow(props: AthleteRosterRowProps) {
  const {
    name, email, imageUrl, groupName, hasStats, weekDistanceKm, weekTargetKm, days, flags, paymentStatus,
    href, linkState, selectionMode, selected, onToggleSelect, onStartSelect, menu,
  } = props;
  const { consumeClick, ...pressHandlers } = useLongPress(onStartSelect);
  const km = hasStats ? formatWeekKm(weekDistanceKm, weekTargetKm) : '';
  const meta = [groupName || null, km || null].filter(Boolean);
  const body = (
    <>
      <span className="relative shrink-0">
        <GlassAvatar name={name} email={email} imageUrl={imageUrl} size="md" />
        {selectionMode ? (
          <span
            className={cn(
              'absolute -bottom-1 -end-1 flex h-5 w-5 items-center justify-center rounded-full border',
              selected ? 'border-transparent bg-[var(--g-accent-strong)] text-black' : 'border-g-hair-strong bg-[var(--g-surface-solid)]',
            )}
            aria-hidden="true"
          >
            {selected ? <Check className="h-3.5 w-3.5" /> : null}
          </span>
        ) : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="g-h3 min-w-0 break-words">{name}</span>
          <PaymentDotMark status={paymentStatus} />
        </span>
        {meta.length > 0 ? (
          <span className="g-small g-muted flex min-w-0 flex-wrap gap-x-1.5">
            {groupName ? <span className="break-words">{groupName}</span> : null}
            {groupName && km ? <span aria-hidden="true">·</span> : null}
            {km ? <span className="g-num" dir="auto">{km}</span> : null}
          </span>
        ) : null}
        <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <WeekStrip days={days} name={name} />
          <ReasonChipBadge flags={flags} />
        </span>
      </span>
    </>
  );
  const rowClass = 'flex min-h-[88px] min-w-0 flex-1 select-none items-center gap-3 px-4 py-2.5 text-start [-webkit-touch-callout:none]';

  return (
    <li className={cn('flex min-w-0 items-center border-b border-g-hair last:border-b-0', selected && 'bg-white/[0.06]')} data-athlete-row={props.athleteId}>
      {selectionMode ? (
        <button
          type="button"
          className={rowClass}
          aria-pressed={selected}
          aria-label={t('Select {name}', { name })}
          onClick={() => { if (!consumeClick()) onToggleSelect(); }}
          {...pressHandlers}
        >
          {body}
        </button>
      ) : (
        <Link
          to={href}
          state={linkState}
          className={rowClass}
          aria-label={t('Open {name}', { name })}
          onClick={(event) => { if (consumeClick()) event.preventDefault(); }}
          draggable={false}
          {...pressHandlers}
        >
          {body}
        </Link>
      )}
      <span className="pe-2">{menu}</span>
    </li>
  );
}
