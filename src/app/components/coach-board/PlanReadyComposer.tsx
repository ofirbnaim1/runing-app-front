import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bell, CheckCircle2, Home, Loader2, Megaphone } from 'lucide-react';
import { ltr, t, tn } from '../../i18n/i18n.ts';
import { getPlanReadyStatus, sendPlanReady } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { AssignedWorkout, PlanReadyStatus } from '../../api/planning-contracts';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { cn } from '../ui/utils';
import { describeBoardDay, formatWeekRange } from '../planning/assignment-board';
import { defaultPlanMessage, rosterLines, type RosterLine } from './assign-flow';
import { planReadySummary } from '../home/plan-ready-card.ts';

// "The plan is ready": once the week is scheduled, one message to the chosen athletes — a push and/or a card on
// their Home. Athletes without workouts this week start unchecked; a second send in the same week asks first.

export type PlanReadyComposerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  weekStart: string;
  athletes: ReadonlyArray<{ athleteId: string; name: string }>;
  assignments: ReadonlyArray<AssignedWorkout>;
  notify: (message: string, tone: 'success' | 'error') => void;
  /** The athlete's weekly km target (null = none), for the Home card preview. */
  targetKmOf?: (athleteId: string) => number | null | undefined;
};

/** "Thu 20:14" in the coach's own time. */
export function formatSentAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const local = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${describeBoardDay(local)?.weekday ?? ''} ${ltr(time)}`.trim();
}

const STATUS_COPY: Record<RosterLine['status'], string> = {
  ready: 'Ready',
  no_quality: 'No quality workout',
  empty: 'No workouts this week',
};

export function PlanReadyComposer({ open, onOpenChange, weekStart, athletes, assignments, notify, targetKmOf }: PlanReadyComposerProps) {
  const range = formatWeekRange(weekStart);
  const lines = useMemo(() => rosterLines(athletes, assignments, weekStart), [assignments, athletes, weekStart]);
  const [status, setStatus] = useState<PlanReadyStatus | null>(null);
  const [message, setMessage] = useState('');
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [push, setPush] = useState(true);
  const [homeCard, setHomeCard] = useState(true);
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setMessage(defaultPlanMessage(range));
    setChecked(new Set(lines.filter((line) => line.status !== 'empty').map((line) => line.athleteId)));
    setPush(true);
    setHomeCard(true);
    setConfirming(false);
    setError('');
    setStatus(null);
    getPlanReadyStatus(weekStart)
      .then((next) => { if (!cancelled) setStatus(next); })
      .catch(() => { /* Unknown: treated as not sent yet. */ });
    return () => { cancelled = true; };
    // The roster is read when the composer opens; later board changes do not reset the coach's choices.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, weekStart]);

  const toggle = (athleteId: string) => setChecked((current) => {
    const next = new Set(current);
    if (next.has(athleteId)) next.delete(athleteId); else next.add(athleteId);
    return next;
  });
  const chosen = lines.filter((line) => checked.has(line.athleteId));
  const sample = chosen[0] ?? lines[0];
  const canSend = chosen.length > 0 && (push || homeCard) && message.trim().length > 0 && !sending;

  const send = async () => {
    if (!canSend) return;
    if (status?.sentAt && !confirming) {
      setConfirming(true);
      return;
    }
    setSending(true);
    setError('');
    try {
      const saved = await sendPlanReady({ weekStart, message: message.trim(), athleteIds: chosen.map((line) => line.athleteId), push, homeCard });
      setStatus(saved);
      notify(tn(chosen.length, '"The plan is ready" sent to {count} athlete', '"The plan is ready" sent to {count} athletes'), 'success');
      onOpenChange(false);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!sending) onOpenChange(next); }}>
      <DialogContent className="max-h-[88dvh] overflow-y-auto border-g-hair text-g-text sm:max-w-3xl" data-testid="plan-ready-composer">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Megaphone size={18} className="text-g-good" />{t('The weekly plan is ready')}</DialogTitle>
          <DialogDescription className="text-g-muted">{t('Week {range}', { range: ltr(range) })}</DialogDescription>
        </DialogHeader>

        <div className="g-pr-grid">
          <div className="g-pr-main">
            <label className="g-pr-label" htmlFor="plan-ready-message">{t('Message')}</label>
            <textarea id="plan-ready-message" className="g-pr-message" rows={3} value={message} maxLength={500} onChange={(event) => setMessage(event.target.value)} />

            <div className="g-pr-label g-pr-roster-head">
              <span>{t('Sent to')}</span>
              <span className="g-muted">{t('{checked} of {total} checked', { checked: chosen.length, total: lines.length })}</span>
            </div>
            <ul className="g-pr-roster">
              {lines.map((line) => (
                <li key={line.athleteId} className={cn(!checked.has(line.athleteId) && 'is-off')}>
                  <label>
                    <input type="checkbox" checked={checked.has(line.athleteId)} onChange={() => toggle(line.athleteId)} />
                    <b>{line.name}</b>
                    <span className="g-muted g-small">
                      {tn(line.runs, '{count} run', '{count} runs')} · {ltr(String(line.km))} {t('km')} · {ltr(`${line.quality.done}/${line.quality.planned}`)} {t('quality')}
                    </span>
                  </label>
                  <span className={cn('g-pr-status', `is-${line.status}`)}>
                    {line.status === 'ready' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                    {t(STATUS_COPY[line.status])}
                  </span>
                </li>
              ))}
            </ul>

            <div className="g-pr-channels">
              <label className={cn('g-af-pill', push && 'is-on')}><input type="checkbox" checked={push} onChange={(event) => setPush(event.target.checked)} /><Bell size={13} />{t('Phone notification')}</label>
              <label className={cn('g-af-pill', homeCard && 'is-on')}><input type="checkbox" checked={homeCard} onChange={(event) => setHomeCard(event.target.checked)} /><Home size={13} />{t('Card on the Home screen')}</label>
            </div>
          </div>

          <aside className="g-pr-preview" aria-label={t('What the athlete gets')}>
            <div className="g-pr-label">{t('What the athlete gets')}</div>
            {push ? (
              <div className="g-pr-push">
                <small className="g-muted">{t('Notification')}</small>
                <b>{t('The plan for the week is ready')}</b>
                <span>{message.trim() || '—'}</span>
              </div>
            ) : null}
            {homeCard ? (
              <div className="g-pr-home">
                <small className="g-muted">{t('From the coach')}</small>
                <b>{t('The plan for the week is ready')}</b>
                {sample ? (
                  <span className="g-small">
                    {planReadySummary(targetKmOf?.(sample.athleteId), sample.quality.planned)}
                  </span>
                ) : null}
                <span className="g-pr-link">{t('To the week plan')} ›</span>
              </div>
            ) : null}
          </aside>
        </div>

        {error ? <p className="g-small text-g-bad">{error}</p> : null}
        {confirming && status?.sentAt ? (
          <p className="g-pr-confirm" role="alert">
            {t('Already sent this week ({when}). Send again? The new message replaces the card.', { when: formatSentAt(status.sentAt) })}
          </p>
        ) : null}

        <DialogFooter className="items-center gap-2 sm:justify-between">
          <span className="g-small g-muted" data-testid="plan-ready-sent">
            {status?.sentAt ? t('Sent on {when}', { when: formatSentAt(status.sentAt) }) : t('Not sent yet this week')}
          </span>
          <div className="flex gap-2">
            <button type="button" className="g-btn" disabled={sending} onClick={() => onOpenChange(false)}>{t('Cancel')}</button>
            <button type="button" className="g-btn g-btn-good" disabled={!canSend} onClick={() => void send()} data-testid="plan-ready-send">
              {sending ? <Loader2 size={14} className="animate-spin" /> : <Megaphone size={14} />}
              {confirming ? t('Send again') : tn(chosen.length, 'Send to {count} athlete', 'Send to {count} athletes')}
            </button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
