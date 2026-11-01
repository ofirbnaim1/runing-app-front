import { useEffect, useState } from 'react';
import { ChevronLeft, Megaphone, X } from 'lucide-react';
import { GlassCard } from '../glass';
import { t } from '../../i18n/i18n.ts';
import { getAthletePlanReadyCard } from '../../api/runcompare';
import { nextWeekStart, planReadySummary } from './plan-ready-card.ts';

type PlanReadyCard = { weekStart: string; message: string; sentAt: string; qualityCount?: number; targetKm?: number | null };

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

/** "The plan for the week is ready" from the coach: on Home for the week it was sent for, until the athlete closes it.
 * A coach usually sends it at the end of the week, so with no card for this week, next week's card shows already. */
export function PlanReadyHomeCard({ weekStart, targetKm, onOpenWeek }: { weekStart: string; targetKm?: number | null; onOpenWeek: () => void }) {
  const [card, setCard] = useState<PlanReadyCard | null>(null);

  useEffect(() => {
    if (!weekStart) return undefined;
    let cancelled = false;
    const load = async () => {
      for (const week of [weekStart, nextWeekStart(weekStart)]) {
        if (dismissedWeeks().includes(week)) continue;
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
  const isNextWeek = card.weekStart > weekStart;
  // The card's own week target from the server; older servers send none, so this week falls back to Home's target.
  const cardTargetKm = card.targetKm !== undefined ? card.targetKm : isNextWeek ? null : targetKm;
  const weekSummary = card.qualityCount == null && !cardTargetKm ? '' : planReadySummary(cardTargetKm, card.qualityCount ?? 0);
  const title = isNextWeek ? t('The plan for next week is ready') : t('The plan for the week is ready');
  return (
    <GlassCard as="section" padding="sm" aria-label={title} data-testid="plan-ready-home-card">
      <div className="flex min-w-0 items-start gap-3">
        <span aria-hidden="true" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: 'rgba(95,212,154,0.14)', color: 'var(--g-good)' }}>
          <Megaphone className="h-4 w-4" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="t-small g-sub">{t('From the coach')}</span>
          <span className="t-small font-semibold">{title}</span>
          {weekSummary ? <span className="t-small g-sub">{weekSummary}</span> : null}
          <span className="t-small break-words">{card.message}</span>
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
