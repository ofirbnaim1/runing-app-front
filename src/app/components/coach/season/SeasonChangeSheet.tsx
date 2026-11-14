import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { applySeasonPlanChange } from '../../../api/coach';
import type { SeasonChangeRow } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { formatMonthDay } from '../../../utils/coachGlass';
import { BottomSheet, GlassErrorState, GlassLoadingState, ToneBadge } from '../../glass';
import { changeLabel, changeText, initialChangePicks } from './season-apply.ts';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  athleteId: string;
  sourceName: string;
  nameOf: (athleteId: string) => string;
};

/**
 * "Apply the change also to": the plans made from this one, what would change in each, and the coach's choice of
 * which to update. Weeks already run or sent, and numbers the coach typed, never move.
 */
export function SeasonChangeSheet({ open, onOpenChange, athleteId, sourceName, nameOf }: Props) {
  const [rows, setRows] = useState<SeasonChangeRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [done, setDone] = useState<SeasonChangeRow[] | null>(null);
  const run = useRef(0);

  const load = useCallback(async () => {
    const mine = ++run.current;
    setFailed(false);
    setRows(null);
    try {
      const loaded = await applySeasonPlanChange(athleteId, { save: false, athleteIds: [] });
      if (mine !== run.current) return;
      setRows(loaded.rows);
      setPicked(new Set(initialChangePicks(loaded.rows)));
    } catch {
      if (mine === run.current) setFailed(true);
    }
  }, [athleteId]);

  useEffect(() => {
    if (!open) return;
    setDone(null);
    setSaveFailed(false);
    void load();
  }, [open, load]);

  const toggle = (id: string) => setPicked((before) => {
    const next = new Set(before);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const chosen = (rows ?? []).filter((row) => picked.has(row.athleteId) && row.weeksChanged > 0 && !row.blocked);

  const save = async () => {
    setSaving(true);
    setSaveFailed(false);
    try {
      const answer = await applySeasonPlanChange(athleteId, { save: true, athleteIds: chosen.map((row) => row.athleteId) });
      setDone(answer.rows);
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  };

  let body: ReactNode;
  let footer: ReactNode;
  if (done) {
    const saved = done.filter((row) => row.saved);
    body = (
      <div className="flex min-w-0 flex-col gap-3" data-testid="season-change-done">
        <p className="g-body m-0 font-semibold">{saved.length === 1 ? t('One plan was updated') : t('{count} plans were updated', { count: saved.length })}</p>
        <p className="g-small g-muted m-0 min-w-0 break-words">{saved.map((row) => nameOf(row.athleteId)).join(', ')}</p>
        <p className="g-small g-muted m-0">{t('Weeks already run or sent did not change, and neither did what you typed for a week.')}</p>
      </div>
    );
    footer = <button type="button" className="g-btn g-btn-accent" onClick={() => onOpenChange(false)} data-testid="season-change-finish">{t('Finish')}</button>;
  } else {
    body = failed ? (
      <GlassErrorState title={t('Could not load the athletes')} onRetry={() => void load()} />
    ) : !rows ? (
      <GlassLoadingState />
    ) : (
      <div className="flex min-w-0 flex-col gap-3">
        <p className="g-small g-muted m-0 min-w-0 break-words">
          {t('The structure of the plan of {name}, as it is now, on the plans made from it. Each athlete keeps their own race, numbers and status.', { name: sourceName })}
        </p>
        {rows.length === 0 ? <p className="g-small g-muted m-0">{t('No plan was made from this one.')}</p> : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="season-change-list">
            {rows.map((row) => {
              const can = row.weeksChanged > 0 && !row.blocked;
              return (
                <li key={row.athleteId} className="g-milky flex min-w-0 items-start gap-3 rounded-2xl p-3" data-blocked={can ? undefined : 'true'} data-testid={`season-change-row-${row.athleteId}`}>
                  <input
                    type="checkbox"
                    id={`season-change-pick-${row.athleteId}`}
                    className="g-apply-check"
                    checked={can && picked.has(row.athleteId)}
                    disabled={!can}
                    onChange={() => toggle(row.athleteId)}
                    data-testid={`season-change-pick-${row.athleteId}`}
                  />
                  <label htmlFor={`season-change-pick-${row.athleteId}`} className="min-w-0 flex-1">
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <b className="min-w-0 break-words">{nameOf(row.athleteId)}</b>
                      <ToneBadge tone="neutral" plain>{row.status === 'approved' ? t('Approved plan') : t('Draft')}</ToneBadge>
                    </span>
                    <span className="g-small g-muted block min-w-0 break-words">
                      {changeText(row, row.firstChangedWeek ? formatMonthDay(row.firstChangedWeek) : '')}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {saveFailed ? <p className="g-small g-warn m-0" role="alert">{t('Could not update the plans')}</p> : null}
      </div>
    );
    footer = (
      <>
        <span className="g-small g-muted basis-full md:basis-auto md:me-auto">{t('Nothing here reaches the athlete.')}</span>
        <button type="button" className="g-btn" onClick={() => onOpenChange(false)} disabled={saving}>{t('Cancel')}</button>
        <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={saving || chosen.length === 0} data-testid="season-change-save">
          {saving ? t('Saving…') : changeLabel(chosen.length)}
        </button>
      </>
    );
  }

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => { if (!saving) onOpenChange(next); }}
      title={t('Apply the change also to…')}
      size="lg"
      footer={footer}
      data-testid="season-change-sheet"
    >
      {body}
    </BottomSheet>
  );
}
