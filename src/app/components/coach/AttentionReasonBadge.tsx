import type { LucideIcon } from 'lucide-react';
import {
  ArrowRightLeft,
  BellOff,
  CalendarMinus,
  CalendarPlus,
  CalendarX,
  CircleAlert,
  ClipboardCheck,
  ClipboardList,
  Clock,
  CloudOff,
  FileHeart,
  HeartPulse,
  History,
  MessageCircle,
  MessageSquareText,
  Smartphone,
  StarOff,
  Target,
  TrendingUp,
  Unplug,
  Watch,
} from 'lucide-react';
import { ToneBadge } from '../glass';
import { cn } from '../ui/utils';
import { getAttentionReasonInfo } from '../../utils/needsAttention';

// Each needs-attention reason gets a shape (icon) next to its colour and words, so the tone is
// never the only signal.
const REASON_ICONS: Record<string, LucideIcon> = {
  delivery_failed: CloudOff,
  unsent_workouts: Watch,
  pain_reported: HeartPulse,
  health_review: FileHeart,
  feedback_note: MessageSquareText,
  new_comment: MessageCircle,
  workout_to_review: ClipboardCheck,
  // The same mark as the intake tab and the athlete's Home card.
  intake_submitted: ClipboardList,
  missed_key_session: StarOff,
  missed_workouts: CalendarX,
  no_upcoming_plan: CalendarPlus,
  load_spike: TrendingUp,
  low_adherence: CalendarMinus,
  low_compliance: Target,
  garmin_reconnect: Unplug,
  no_recent_run: Clock,
  app_moved: ArrowRightLeft,
  garmin_move_pending: Watch,
  app_not_moved: ArrowRightLeft,
  app_not_installed: Smartphone,
  push_off: BellOff,
  app_installed: Smartphone,
  garmin_moved: ArrowRightLeft,
  history_file_pending: History,
  history_missing: History,
  history_imported: History,
};

export function AttentionReasonIcon({ reason, className }: { reason: string; className?: string }) {
  const Icon = REASON_ICONS[getAttentionReasonInfo(reason).reason] ?? CircleAlert;
  return <Icon className={cn('h-3.5 w-3.5 shrink-0', className)} aria-hidden="true" />;
}

type AttentionReasonBadgeProps = {
  reason: string;
  /** Replaces the default label, e.g. "2 missed workouts". */
  label?: string;
  /** Handled: grey instead of the reason's tone. */
  muted?: boolean;
  className?: string;
};

/** Reason pill: icon + words in the reason's tone ("Reported pain" in coral). */
export function AttentionReasonBadge({ reason, label, muted = false, className }: AttentionReasonBadgeProps) {
  const info = getAttentionReasonInfo(reason);
  return (
    <ToneBadge
      tone={muted ? 'neutral' : info.tone}
      plain
      className={cn('h-auto min-h-6 max-w-full whitespace-normal py-1 text-start', className)}
    >
      <AttentionReasonIcon reason={reason} />
      {label || info.label}
    </ToneBadge>
  );
}
