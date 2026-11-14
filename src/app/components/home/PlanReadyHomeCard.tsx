import { useEffect, useState } from 'react';
import { ChevronLeft, Megaphone, X } from 'lucide-react';
import { GlassCard } from '../glass';
import { t } from '../../i18n/i18n.ts';
import { getAthletePlanReadyCard } from '../../api/runcompare';
import type { PlanReadyCard } from '../../api/planning-contracts';
import { planReadyHeading, planReadyTitle, planReadyWeeksToShow } from './plan-ready-card.ts';

const DISMISS_KEY = 'rc.planReady.dismissed';

function dismissedWeeks(): string[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(DISMISS_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function dismissWeek(weekStart: string) {
  try {
    window.localStorage.setItem(DISMISS_KEY, JSON.stringify([...dismissedWeeks().filter((item) => item !== weekStart), weekStart].slice(-8)));
  } catch { /* The card simply comes back next time. */ }
}

/** "The plan for the week is ready" from the coach: on Home for the week it was sent for, until the athlete closes
 * it. The owner (2026-11-14): the text is only the coach's personal text to this athlete when there is one, else
 * the message for everyone. */
export function PlanReadyHomeCard({ weekStart, onOpenWeek }: { weekStart: string; onOpenWeek: () => void }) {
  const [card, setCard] = useState<PlanReadyCard | null>(null);

  useEffect(() => {
    if (!weekStart) return undefined;
    let cancelled = false;
    // A coach usually sends the plan at the end of the week: next week's card shows the moment it is sent,
    // ahead of this week's; with none, this week's card stays.
    const load = async () => {
      for (const week of planReadyWeeksToShow(weekStart, dismissedWeeks())) {
        const next = await getAthletePlanReadyCard(week);
        if (cancelled) return;
        if (next) { setCard(next); return; }
      }
      setCard(null);
    };
    load().catch(() => { /* No card: Home stays as it is. */ });
    return () => { cancelled = true; };
  }, [weekStart]);

  if (!card) return null;
  const message = card.personalNote?.trim() || card.message;
  return (
    <GlassCard as="section" padding="sm" aria-label={t('The plan for the week is ready')} data-testid="plan-ready-home-card">
      <div className="flex min-w-0 items-start gap-3">
        <span aria-hidden="true" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: 'rgba(95,212,154,0.14)', color: 'var(--g-good)' }}>
          <Megaphone className="h-4 w-4" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="t-small g-sub">{planReadyHeading(card.coachName)}</span>
          <span className="t-small font-semibold">{planReadyTitle(card.weekStart)}</span>
          {card.targetKm ? (
            <span className="t-small g-num font-semibold text-[var(--g-accent)]" data-testid="plan-ready-home-target">
              {t('Weekly volume target: {km} km', { km: Math.round(card.targetKm) })}
            </span>
          ) : null}
          {message ? <span className="t-small whitespace-pre-line break-words" data-testid="plan-ready-home-message">{message}</span> : null}
          <button type="button" onClick={onOpenWeek} className="mt-1 inline-flex w-fit items-center gap-1 bg-transparent p-0 text-start text-[var(--g-accent)] t-small font-semibold">
            {t('To the week plan')}<ChevronLeft aria-hidden="true" className="h-4 w-4 ltr:rotate-180" />
          </button>
        </div>
        <button
          type="button"
          className="g-icon-btn shrink-0"
          aria-label={t('Close')}
          onClick={() => { dismissWeek(card.weekStart); setCard(null); }}
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </GlassCard>
  );
}
