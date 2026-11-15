import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { applySeasonPlan } from '../../../api/coach';
import type { SeasonApplyRow, SeasonPlan } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { formatMonthDay } from '../../../utils/coachGlass';
import { phaseLabel, shownKm, warningText } from '../../../utils/seasonPlan.ts';
import { BottomSheet, GlassErrorState, GlassLoadingState } from '../../glass';
import { useIsDesktopDialog } from '../../ui/bottom-sheet';
import { blockedText, canApply, createLabel, existingText, initialPicks, matchText, orderRows, toTarget, type ApplyEdit } from './season-apply.ts';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  athleteId: string;
  /** The plan being applied: its structure is shown at the top, so the coach sees what the others get. */
  plan: SeasonPlan;
  sourceName: string;
  nameOf: (athleteId: string) => string;
};

const km = (value: number | null | undefined) => (value == null ? '—' : <><bdi dir="ltr">{shownKm(value)}</bdi> {t('km')}</>);

/** "Apply also to": the coach ticks athletes, sees each one's own numbers, and gets a draft for each. */
export function SeasonApplySheet({ open, onOpenChange, athleteId, plan, sourceName, nameOf }: Props) {
  const isDesktop = useIsDesktopDialog();
  const [rows, setRows] = useState<SeasonApplyRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [edits, setEdits] = useState<Record<string, ApplyEdit>>({});
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [created, setCreated] = useState<SeasonApplyRow[] | null>(null);
  const run = useRef(0);

  const load = useCallback(async () => {
    const mine = ++run.current;
    setFailed(false);
    setRows(null);
    try {
      const loaded = await applySeasonPlan(athleteId, { save: false, targets: [] });
      if (mine !== run.current) return;
      setRows(loaded.rows);
      setPicked(new Set(initialPicks(loaded.rows)));
    } catch {
      if (mine === run.current) setFailed(true);
    }
  }, [athleteId]);

  useEffect(() => {
    if (!open) return;
    setEdits({});
    setCreated(null);
    setSaveFailed(false);
    void load();
  }, [open, load]);

  const ordered = useMemo(() => (rows ? orderRows(rows, nameOf) : []), [rows, nameOf]);
  const chosen = ordered.filter((row) => picked.has(row.athleteId) && canApply(row));

  const toggle = (id: string) => setPicked((before) => {
    const next = new Set(before);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // A typed starting point or peak: that athlete's row is computed again, so the numbers shown are the plan's.
  // Only the newest answer for an athlete lands: start typed and then peak sends two requests, and the first
  // answer can come back last and bring the row back to "no numbers".
  const refreshRun = useRef<Record<string, number>>({});
  const refresh = async (row: SeasonApplyRow, edit: ApplyEdit) => {
    const mine = (refreshRun.current[row.athleteId] ?? 0) + 1;
    refreshRun.current[row.athleteId] = mine;
    try {
      const answer = await applySeasonPlan(athleteId, { save: false, targets: [toTarget(row, edit)] });
      const fresh = answer.rows[0];
      if (fresh && refreshRun.current[row.athleteId] === mine) setRows((before) => before?.map((item) => (item.athleteId === fresh.athleteId ? fresh : item)) ?? before);
    } catch {
      // The row keeps what it showed; saving computes it again on the server.
    }
  };

  const setEdit = (row: SeasonApplyRow, field: keyof ApplyEdit, value: string) =>
    setEdits((before) => ({ ...before, [row.athleteId]: { ...before[row.athleteId], [field]: value } }));

  const create = async () => {
    setSaving(true);
    setSaveFailed(false);
    try {
      const answer = await applySeasonPlan(athleteId, { save: true, targets: chosen.map((row) => toTarget(row, edits[row.athleteId])) });
      setCreated(answer.rows);
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const structure = plan.blocks.filter((block) => block.weeks > 0).map((block) => `${phaseLabel(block.phase)} ${block.weeks}`).join(' · ');
  const input = (row: SeasonApplyRow, field: keyof ApplyEdit, label: string, shown: number | null | undefined) => (
    <input
      id={`season-apply-${field}-${row.athleteId}`}
      className="g-apply-input"
      inputMode="decimal"
      aria-label={`${label}, ${nameOf(row.athleteId)}`}
      placeholder={shown == null ? '' : String(shownKm(shown))}
      value={edits[row.athleteId]?.[field] ?? ''}
      onChange={(event) => setEdit(row, field, event.target.value)}
      onBlur={() => void refresh(row, edits[row.athleteId] ?? {})}
      data-testid={`season-apply-${field}-${row.athleteId}`}
    />
  );
  const notes = (row: SeasonApplyRow) => {
    const lines = [existingText(row), ...row.warnings.map(warningText)].filter(Boolean);
    return lines.length ? lines.map((line, index) => <span key={index} className="g-small g-warn block min-w-0 break-words">{line}</span>) : null;
  };
  const tick = (row: SeasonApplyRow) => (
    <input
      type="checkbox"
      id={`season-apply-pick-${row.athleteId}`}
      className="g-apply-check"
      checked={picked.has(row.athleteId)}
      disabled={!canApply(row)}
      onChange={() => toggle(row.athleteId)}
      aria-label={nameOf(row.athleteId)}
      data-testid={`season-apply-pick-${row.athleteId}`}
    />
  );

  let body: ReactNode;
  let footer: ReactNode;
  if (created) {
    const saved = created.filter((row) => row.saved);
    body = (
      <div className="flex min-w-0 flex-col gap-3" data-testid="season-apply-done">
        <p className="g-body m-0 font-semibold">{saved.length === 1 ? t('One draft was created') : t('{count} drafts were created', { count: saved.length })}</p>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {saved.map((row) => (
            <li key={row.athleteId} className="g-milky flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl p-3">
              <span className="min-w-0">
                <b className="block min-w-0 break-words">{nameOf(row.athleteId)}</b>
                <span className="g-small g-muted">{row.raceName || t('Training block with no race')} · {row.raceDate ? formatMonthDay(row.raceDate) : ''} · {t('{count} weeks until their race', { count: row.weeks ?? 0 })}</span>
              </span>
              <Link className="g-btn" to={`/planning/athlete-view?athleteId=${encodeURIComponent(row.athleteId)}&tab=board`} data-testid={`season-apply-open-${row.athleteId}`}>{t('Open the plan')}</Link>
            </li>
          ))}
        </ul>
        {created.some((row) => !row.saved) ? <p className="g-small g-warn m-0">{t('Some athletes were left as they were.')}</p> : null}
        <p className="g-small g-muted m-0">{t('Each plan is a draft of its own. Nothing reaches an athlete until you approve their plan, and the plan of {name} did not change.', { name: sourceName })}</p>
      </div>
    );
    footer = <button type="button" className="g-btn g-btn-accent" onClick={() => onOpenChange(false)} data-testid="season-apply-finish">{t('Finish')}</button>;
  } else {
    body = failed ? (
      <GlassErrorState title={t('Could not load the athletes')} onRetry={() => void load()} />
    ) : !rows ? (
      <GlassLoadingState />
    ) : (
      <div className="flex min-w-0 flex-col gap-3">
        <p className="g-small g-muted m-0 min-w-0 break-words">
          {t('The structure of the plan of {name}: {structure}. The numbers are computed for each athlete from their own race, runs and target.', { name: sourceName, structure })}
        </p>
        {ordered.length === 0 ? <p className="g-small g-muted m-0">{t('There are no other athletes in the club.')}</p> : isDesktop ? (
          <div className="g-table-scroll">
            <table className="g-table g-apply-table" data-testid="season-apply-table">
              <thead>
                <tr>
                  <th aria-label={t('Choose athletes')} />
                  <th>{t('Athlete')}</th><th>{t('Target race')}</th><th>{t('Weeks')}</th><th>{t('Starting volume')}</th><th>{t('Peak volume')}</th><th>{t('Top week')}</th><th>{t('Longest run')}</th><th>{t('Notes')}</th>
                </tr>
              </thead>
              <tbody>
                {ordered.map((row) => (
                  <tr key={row.athleteId} data-blocked={canApply(row) ? undefined : 'true'} data-testid={`season-apply-row-${row.athleteId}`}>
                    <td>{tick(row)}</td>
                    <td><label htmlFor={`season-apply-pick-${row.athleteId}`} className="font-semibold">{nameOf(row.athleteId)}</label><span className="g-small g-muted block">{matchText(row)}</span></td>
                    <td>{row.raceName ? <>{row.raceName}<span className="g-small g-muted block">{row.raceDate ? formatMonthDay(row.raceDate) : ''}</span></> : '—'}</td>
                    <td><bdi dir="ltr">{row.weeks ?? '—'}</bdi></td>
                    <td>{canApply(row) ? input(row, 'start', t('Starting volume'), row.startingWeeklyKm) : '—'}</td>
                    <td>{canApply(row) ? input(row, 'peak', t('Peak volume'), row.peakWeeklyKm) : '—'}</td>
                    <td>{km(row.topWeekKm)}</td>
                    <td>{km(row.topLongKm)}</td>
                    <td>{notes(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="season-apply-list">
            {ordered.map((row) => (
              <li key={row.athleteId} className="g-milky flex min-w-0 flex-col gap-2 rounded-2xl p-3" data-blocked={canApply(row) ? undefined : 'true'} data-testid={`season-apply-row-${row.athleteId}`}>
                <span className="flex min-w-0 items-start gap-3">
                  {tick(row)}
                  <label htmlFor={`season-apply-pick-${row.athleteId}`} className="min-w-0 flex-1">
                    <b className="block min-w-0 break-words">{nameOf(row.athleteId)}</b>
                    <span className="g-small g-muted block min-w-0 break-words">{matchText(row)}</span>
                  </label>
                </span>
                {canApply(row) && (picked.has(row.athleteId) || row.existing !== 'none') ? (
                  <>
                    <span className="g-small g-muted min-w-0 break-words">{row.raceName || t('Training block with no race')} · {row.raceDate ? formatMonthDay(row.raceDate) : ''} · {t('{count} weeks until their race', { count: row.weeks ?? 0 })}</span>
                    {picked.has(row.athleteId) ? (
                      <span className="g-apply-grid">
                        <label htmlFor={`season-apply-start-${row.athleteId}`} className="g-small g-muted">{t('Starting volume')}</label>{input(row, 'start', t('Starting volume'), row.startingWeeklyKm)}
                        <label htmlFor={`season-apply-peak-${row.athleteId}`} className="g-small g-muted">{t('Peak volume')}</label>{input(row, 'peak', t('Peak volume'), row.peakWeeklyKm)}
                        <span className="g-small g-muted">{t('Top week')}</span><span>{km(row.topWeekKm)}</span>
                        <span className="g-small g-muted">{t('Longest run')}</span><span>{km(row.topLongKm)}</span>
                      </span>
                    ) : null}
                    {notes(row)}
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {saveFailed ? <p className="g-small g-warn m-0" role="alert">{t('Could not create the drafts')}</p> : null}
      </div>
    );
    footer = (
      <>
        <span className="g-small g-muted basis-full md:basis-auto md:me-auto">{t('Nothing here reaches the athlete.')}</span>
        <button type="button" className="g-btn" onClick={() => onOpenChange(false)} disabled={saving}>{t('Cancel')}</button>
        <button type="button" className="g-btn g-btn-accent" onClick={() => void create()} disabled={saving || chosen.length === 0} data-testid="season-apply-create">
          {saving ? t('Saving…') : createLabel(chosen.length)}
        </button>
      </>
    );
  }

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => { if (!saving) onOpenChange(next); }}
      title={t('Apply also to…')}
      description={plan.noRace ? t('Training block with no race') : plan.raceName}
      size="xl"
      className="max-w-5xl"
      footer={footer}
      data-testid="season-apply-sheet"
    >
      {body}
    </BottomSheet>
  );
}
