import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Bell, CheckCircle2, Home, Loader2, Megaphone, Pencil, Watch } from 'lucide-react';
import { ltr, t, tn } from '../../i18n/i18n.ts';
import { getPlanReadyPreview, getPlanReadyStatus, sendPlanReady } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { PlanReadyAthletePreview, PlanReadyStatus } from '../../api/planning-contracts';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { cn } from '../ui/utils';
import { describeBoardDay, formatWeekRange } from '../planning/assignment-board';
import { planReadyHeading, planReadyTitle } from '../home/plan-ready-card.ts';
import { PlanReadyPersonalNote } from '../home/PlanReadyHomeCard';

// "The plan is ready": once the week is scheduled, one message per athlete — a push and/or a card on their
// Home. The text is the coach's own: the message written for everyone reaches every athlete, and the coach may add
// a personal line for any one athlete under it on the Home card (never instead of it). The notification carries the
// message for everyone only. Nothing is composed for them. The roster shows each athlete's week (runs, km, quality) to check before
// sending. Athletes without workouts this week start unchecked; a second send in the same week asks first.

export type PlanReadyComposerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  weekStart: string;
  notify: (message: string, tone: 'success' | 'error') => void;
};

/** "Thu 20:14" in the coach's own time. */
export function formatSentAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const local = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${describeBoardDay(local)?.weekday ?? ''} ${ltr(time)}`.trim();
}

export type RosterStatus = 'ready' | 'no_quality' | 'empty';

export function rosterStatus(line: Pick<PlanReadyAthletePreview, 'runs' | 'qualityCount'>): RosterStatus {
  return line.runs === 0 ? 'empty' : line.qualityCount === 0 ? 'no_quality' : 'ready';
}

const STATUS_COPY: Record<RosterStatus, string> = {
  ready: 'Ready',
  no_quality: 'Easy runs only',
  empty: 'No workouts this week',
};

export function PlanReadyComposer({ open, onOpenChange, weekStart, notify }: PlanReadyComposerProps) {
  const range = formatWeekRange(weekStart);
  const [status, setStatus] = useState<PlanReadyStatus | null>(null);
  const [coachName, setCoachName] = useState('');
  const [lines, setLines] = useState<PlanReadyAthletePreview[]>([]);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState('');
  // The coach's personal line per athlete, added under the message for everyone.
  const [edits, setEdits] = useState<Map<string, string>>(new Map());
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState('');
  const [push, setPush] = useState(true);
  const [homeCard, setHomeCard] = useState(true);
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const requestSeq = useRef(0);

  const loadPreview = (first: boolean) => {
    const seq = ++requestSeq.current;
    setLoading(true);
    getPlanReadyPreview(weekStart, '')
      .then((preview) => {
        if (seq !== requestSeq.current) return;
        setCoachName(preview.coachName);
        setLines(preview.athletes);
        if (first) {
          setChecked(new Set(preview.athletes.filter((line) => line.runs > 0).map((line) => line.athleteId)));
          setSelected(preview.athletes.find((line) => line.runs > 0)?.athleteId ?? preview.athletes[0]?.athleteId ?? '');
        }
      })
      .catch((err) => { if (seq === requestSeq.current) setError(toApiError(err).message); })
      .finally(() => { if (seq === requestSeq.current) setLoading(false); });
  };

  useEffect(() => {
    if (!open) return;
    setNote('');
    setEdits(new Map());
    setPush(true);
    setHomeCard(true);
    setConfirming(false);
    setError('');
    setStatus(null);
    setLines([]);
    loadPreview(true);
    getPlanReadyStatus(weekStart)
      .then((next) => setStatus(next))
      .catch(() => { /* Unknown: treated as not sent yet. */ });
    // The roster is read when the composer opens; later board changes do not reset the coach's choices.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, weekStart]);

  const toggle = (athleteId: string) => setChecked((current) => {
    const next = new Set(current);
    if (next.has(athleteId)) next.delete(athleteId); else next.add(athleteId);
    return next;
  });
  const personalOf = (line: PlanReadyAthletePreview) => (edits.get(line.athleteId) ?? '').trim();
  const chosen = lines.filter((line) => checked.has(line.athleteId));
  const current = useMemo(() => lines.find((line) => line.athleteId === selected) ?? null, [lines, selected]);
  const canSend = chosen.length > 0 && (push || homeCard) && !sending && !loading
    // The notification carries only the message for everyone; the card may carry a personal line alone.
    && (push ? note.trim().length > 0 : chosen.every((line) => note.trim().length > 0 || personalOf(line).length > 0));
  const currentPersonal = current ? personalOf(current) : '';

  const send = async () => {
    if (!canSend) return;
    if (status?.sentAt && !confirming) {
      setConfirming(true);
      return;
    }
    setSending(true);
    setError('');
    try {
      const saved = await sendPlanReady({
        weekStart,
        note: note.trim(),
        athleteIds: chosen.map((line) => line.athleteId),
        // Only the personal lines: the server adds each under the message for everyone.
        personalNotes: chosen
          .filter((line) => personalOf(line).length > 0)
          .map((line) => ({ athleteId: line.athleteId, message: personalOf(line) })),
        push,
        homeCard,
      });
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
            <label className="g-pr-label" htmlFor="plan-ready-note">{t('The message for everyone')}</label>
            <textarea
              id="plan-ready-note"
              className="g-pr-message"
              rows={3}
              value={note}
              maxLength={500}
              placeholder={t('Example: the workouts are on your watch, time to look at the weekly plan. Have a great week!')}
              onChange={(event) => setNote(event.target.value)}
              data-testid="plan-ready-note"
            />

            <div className="g-pr-label g-pr-roster-head">
              <span>{t('Sent to')}</span>
              <span className="g-muted">{t('{checked} of {total} checked', { checked: chosen.length, total: lines.length })}</span>
            </div>
            {loading && lines.length === 0 ? (
              <p className="g-small g-muted m-0 flex items-center gap-2"><Loader2 size={14} className="animate-spin" />{t('Loading the athletes...')}</p>
            ) : null}
            <ul className="g-pr-roster" data-testid="plan-ready-roster">
              {lines.map((line) => {
                const lineStatus = rosterStatus(line);
                return (
                  <li
                    key={line.athleteId}
                    className={cn(!checked.has(line.athleteId) && 'is-off', selected === line.athleteId && 'is-selected')}
                    data-testid="plan-ready-roster-line"
                    data-athlete-id={line.athleteId}
                  >
                    <label>
                      <input type="checkbox" checked={checked.has(line.athleteId)} onChange={() => toggle(line.athleteId)} />
                    </label>
                    {/* The name opens this athlete's text: what they get, editable. */}
                    <button type="button" className="g-pr-athlete" onClick={() => setSelected(line.athleteId)} aria-pressed={selected === line.athleteId}>
                      <b>{line.name}</b>
                      <span className="g-muted g-small">
                        {tn(line.runs, '{count} run', '{count} runs')} · {ltr(String(Math.round(line.km)))} {t('km')}
                        {line.qualityCount > 0 ? ` · ${tn(line.qualityCount, '{count} quality workout', '{count} quality workouts')}` : ''}
                      </span>
                      {personalOf(line) ? <span className="g-pr-edited"><Pencil size={11} />{t('Personal')}</span> : null}
                    </button>
                    <span className={cn('g-pr-status', `is-${lineStatus}`)} title={line.onWatch ? t('On the watch') : undefined}>
                      {lineStatus === 'ready' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                      {t(STATUS_COPY[lineStatus])}
                      {line.onWatch ? <Watch size={13} aria-label={t('On the watch')} /> : null}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="g-pr-channels">
              <label className={cn('g-af-pill', push && 'is-on')}><input type="checkbox" checked={push} onChange={(event) => setPush(event.target.checked)} /><Bell size={13} />{t('Phone notification')}</label>
              <label className={cn('g-af-pill', homeCard && 'is-on')}><input type="checkbox" checked={homeCard} onChange={(event) => setHomeCard(event.target.checked)} /><Home size={13} />{t('Card on the Home screen')}</label>
            </div>
          </div>

          <aside className="g-pr-preview" aria-label={t('What the athlete gets')}>
            <div className="g-pr-label g-pr-roster-head">
              <span>{current ? t('What {name} gets', { name: current.name }) : t('What the athlete gets')}</span>
              {loading && lines.length > 0 ? <Loader2 size={13} className="animate-spin" /> : null}
            </div>
            {current ? (
              <>
                <label className="g-pr-label" htmlFor="plan-ready-text">{t('A personal line for {name}', { name: current.name })}</label>
                <textarea
                  id="plan-ready-text"
                  className="g-pr-message"
                  rows={4}
                  value={edits.get(current.athleteId) ?? ''}
                  maxLength={500}
                  placeholder={t('Optional. Added under the message for everyone, only {name} sees it.', { name: current.name })}
                  onChange={(event) => setEdits((all) => new Map(all).set(current.athleteId, event.target.value))}
                  data-testid="plan-ready-text"
                />
                {push ? (
                  <div className="g-pr-push" data-testid="plan-ready-push-preview">
                    <small className="g-muted">{t('Notification')}</small>
                    <b>{t('The weekly plan is ready')}</b>
                    <span className="whitespace-pre-line">{note.trim() || '—'}</span>
                  </div>
                ) : null}
                {homeCard ? (
                  <div className="g-pr-home" data-testid="plan-ready-home-preview">
                    <small className="g-muted">{planReadyHeading(coachName)}</small>
                    <b>{planReadyTitle(weekStart)}</b>
                    {note.trim() || !currentPersonal ? <span className="whitespace-pre-line">{note.trim() || '—'}</span> : null}
                    {currentPersonal ? <PlanReadyPersonalNote text={currentPersonal} /> : null}
                    <span className="g-pr-link">{t('To the week plan')} ›</span>
                  </div>
                ) : null}
              </>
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
