// The WhatsApp-style head of an open conversation (athlete Messages, coach Conversations): back, the other
// side's avatar, two lines (their name, then the workout · date) and the "To the workout ›" chip.
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ChevronLeft } from 'lucide-react';
import { GlassAvatar } from '../glass';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';

/** "2026-10-27" -> "27.10" (the year only when it is not this year). */
export function formatConversationDate(value: string | null | undefined, now = new Date()): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  if (!match) return '';
  const [, year, month, day] = match;
  const short = `${Number(day)}.${Number(month)}`;
  return Number(year) === now.getFullYear() ? short : `${short}.${year.slice(2)}`;
}

export function ConversationHeader({
  name,
  email,
  title,
  date,
  route,
  onBack,
  backLabel,
  linkLabel,
  avatar,
  className,
}: {
  name: string;
  email?: string;
  title: string;
  date?: string | null;
  route?: { to: string; state?: unknown } | null;
  onBack?: () => void;
  backLabel?: string;
  /** The text of the workout link; "To the workout" by default. */
  linkLabel?: string;
  /** Replaces the round initials avatar (a workout chat shows its type colour). */
  avatar?: ReactNode;
  className?: string;
}) {
  const when = formatConversationDate(date);
  return (
    <header className={cn('flex min-w-0 shrink-0 items-center gap-2 border-b border-[var(--g-hair-soft)] px-2 pb-2', className)} data-testid="conversation-header">
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-transparent text-g-text-2 hover:bg-white/[0.06] hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
          data-testid="message-back"
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5 rtl:rotate-180" />
        </button>
      ) : <span className="w-1 shrink-0" aria-hidden="true" />}
      {avatar ?? <GlassAvatar name={name} email={email} size="md" />}
      <div className="flex min-w-0 flex-1 flex-col leading-tight">
        <h2 className="t-body m-0 min-w-0 truncate font-bold text-g-text" data-testid="message-title">{name}</h2>
        <span className="t-small min-w-0 truncate text-g-text-2" data-testid="message-subtitle">
          {when ? `${title} · ${when}` : title}
        </span>
      </div>
      {route ? (
        <Link
          to={route.to}
          state={route.state}
          className="me-1 inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full border border-[rgba(227,160,255,0.35)] bg-[rgba(227,160,255,0.14)] ps-3 pe-2 t-small font-semibold text-g-accent no-underline hover:bg-[rgba(227,160,255,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
          data-testid="message-open-workout"
        >
          {linkLabel ?? t('To the workout')}
          <ChevronLeft aria-hidden="true" className="h-4 w-4 ltr:rotate-180" />
        </Link>
      ) : null}
    </header>
  );
}
