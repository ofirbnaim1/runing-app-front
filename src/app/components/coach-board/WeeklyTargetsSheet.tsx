import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { toApiError } from '../../api/client';
import { getWeekAutofillContext, saveWeekAutofillSettings } from '../../api/coach';
import type { AutofillEasyMode, WeekAutofillAthleteContext, WeekAutofillSettingsItem } from '../../api/planning-contracts';
import { t, tn } from '../../i18n/i18n.ts';
import { SegmentedControl } from '../glass';
import { describeBoardDay, formatWeekRange } from '../planning/assignment-board';
import { shiftWeeks, startOfWeek } from '../planning/schedule-weeks';
import { BottomSheet } from '../ui/bottom-sheet';
import { Checkbox } from '../ui/checkbox';
import { weekDates } from './week-autofill.ts';
import { parseKmInput } from './week-autofill-view.ts';
import { adjustTarget, buildSettingsItems, draftFromContext, returnsToSeason, typedOverSeasonKm, type TargetDraft } from './weekly-targets.ts';

// "יעדים שבועיים": one table for the weekly target, rest days and the easy-run target of every athlete
// on the board, for the board's week or a later one. Saves with one call (PUT week-autofill/settings).

type Row = { athleteId: string; name: string };

export type WeeklyTargetsSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clubId: string;
  coachEmail: string;
  /** The board's week: the sheet opens on it. */
  weekStart: string;
  today: string;
  rows: ReadonlyArray<Row>;
  /** A group filter is active: the group target applies to these rows when none is ticked. */
  groupActive: boolean;
  onSaved: (weekStart: string) => void;
};

export function WeeklyTargetsSheet({ open, onOpenChange, clubId, coachEmail, weekStart: boardWeek, today, rows, groupActive, onSaved }: WeeklyTargetsSheetProps) {
  const thisWeek = startOfWeek(today);
  const [weekStart, setWeekStart] = useState(boardWeek);
  const [contexts, setContexts] = useState<Map<string, WeekAutofillAthleteContext>>(new Map());
  const [drafts, setDrafts] = useState<Record<string, TargetDraft>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [restScope, setRestScope] = useState<'week' | 'standing'>('week');
  const [targetScope, setTargetScope] = useState<'week' | 'standing'>('week');
  const [groupTarget, setGroupTarget] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { if (open) setWeekStart(boardWeek); }, [boardWeek, open]);

  // The board hands a new `rows` array on every render of its own. Reloading on that wiped what the coach had
  // typed (and a click on "back to the season plan") whenever the board re-rendered under the open sheet, so the
  // load follows the athletes themselves, not the array.
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const rowsKey = rows.map((row) => row.athleteId).join(',');

  const load = useCallback(async () => {
    const rows = rowsRef.current;
    setLoading(true);
    setError('');
    try {
      const response = await getWeekAutofillContext({ clubId, coachEmail, weekStart });
      const map = new Map(response.athletes.map((item) => [item.athleteId, item]));
      setContexts(map);
      setDrafts(Object.fromEntries(rows.map((row) => [row.athleteId, draftFromContext(map.get(row.athleteId))])));
      setSelected([]);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rowsKey stands for the rows read through the ref
  }, [clubId, coachEmail, rowsKey, weekStart]);

  useEffect(() => { if (open) void load(); }, [load, open]);

  const days = useMemo(() => weekDates(weekStart).map((date) => ({ date, letter: describeBoardDay(date)?.weekday.charAt(0) ?? '' })), [weekStart]);
  const patch = (athleteId: string, change: Partial<TargetDraft>) =>
    setDrafts((current) => ({ ...current, [athleteId]: { ...current[athleteId], ...change } }));
  const toggleSelected = (athleteId: string, on: boolean) =>
    setSelected((current) => (on ? [...current, athleteId] : current.filter((id) => id !== athleteId)));
  const allSelected = rows.length > 0 && selected.length === rows.length;

  const quickTargets = groupActive && selected.length === 0 ? rows.map((row) => row.athleteId) : selected;
  const applyQuick = (compute: (athleteId: string, ctx: WeekAutofillAthleteContext | undefined, draft: TargetDraft) => number | null) => {
    setDrafts((current) => {
      const next = { ...current };
      quickTargets.forEach((athleteId) => {
        const value = compute(athleteId, contexts.get(athleteId), current[athleteId]);
        if (value != null) next[athleteId] = { ...current[athleteId], target: String(value) };
      });
      return next;
    });
  };

  const save = async () => {
    const items: WeekAutofillSettingsItem[] = [];
    for (const row of rows) {
      const item = buildSettingsItems(row.athleteId, drafts[row.athleteId], contexts.get(row.athleteId), targetScope === 'week');
      if (item === 'invalid') { setError(t('Enter a target between 1 and 300 km for {name}', { name: row.name })); return; }
      if (item === 'invalid_hr') { setError(t('Enter a heart-rate range (low-high bpm) for {name}', { name: row.name })); return; }
      if (item) items.push(item);
    }
    if (items.length === 0) { onOpenChange(false); return; }
    setSaving(true);
    setError('');
    try {
      await saveWeekAutofillSettings({ clubId, coachEmail, weekStart, items });
      onSaved(weekStart);
      onOpenChange(false);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const footer = (
    <>
      <button type="button" className="g-btn" onClick={() => onOpenChange(false)} disabled={saving}>{t('Cancel')}</button>
      <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={saving || loading} data-testid="targets-save">
        {saving ? t('Saving…') : t('Save')}
      </button>
    </>
  );

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('Weekly targets')}
      description={t('Target, rest days and easy-run target for every athlete.')}
      size="xl"
      className="md:max-w-6xl"
      footer={footer}
      dismissible={!saving}
      data-testid="weekly-targets-sheet"
    >
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <button type="button" className="g-icon-btn shrink-0" aria-label={t('Previous week')} disabled={weekStart <= thisWeek} onClick={() => setWeekStart(shiftWeeks(weekStart, -1))}>
              <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
            </button>
            <button type="button" className="g-icon-btn shrink-0" aria-label={t('Next week')} onClick={() => setWeekStart(shiftWeeks(weekStart, 1))}>
              <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
            </button>
            <span className="g-h3 g-num whitespace-nowrap" aria-live="polite">{formatWeekRange(weekStart)}</span>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="g-small g-muted">{t('Target')}</span>
              <SegmentedControl
                ariaLabel={t('Target applies to')}
                value={targetScope}
                onChange={setTargetScope}
                options={[
                  { value: 'week', label: t('This week only') },
                  { value: 'standing', label: t('Every week') },
                ]}
              />
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <span className="g-small g-muted">{t('Rest days')}</span>
              <SegmentedControl
                ariaLabel={t('Rest days apply to')}
                value={restScope}
                onChange={setRestScope}
                options={[
                  { value: 'week', label: t('This week only') },
                  { value: 'standing', label: t('Every week') },
                ]}
              />
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-end gap-2" role="group" aria-label={t('Quick actions')}>
          <span className="g-small g-muted">{tn(selected.length, 'One athlete selected', '{count} athletes selected')}</span>
          <button type="button" className="g-btn g-btn-sm" disabled={quickTargets.length === 0} onClick={() => applyQuick((_id, ctx) => ctx?.previousWeekTargetKm ?? null)}>{t('Same as last week')}</button>
          <button type="button" className="g-btn g-btn-sm" disabled={quickTargets.length === 0} onClick={() => applyQuick((_id, ctx, draft) => adjustTarget(draft, ctx, 1.05))}><span dir="ltr">+5%</span></button>
          <button type="button" className="g-btn g-btn-sm" disabled={quickTargets.length === 0} onClick={() => applyQuick((_id, ctx, draft) => adjustTarget(draft, ctx, 0.9))}><span dir="ltr">&#8206;-10%</span></button>
          <input
            className="g-input g-num !h-9 w-24 !px-2 text-[16px]"
            inputMode="decimal"
            placeholder={t('km')}
            value={groupTarget}
            onChange={(event) => setGroupTarget(event.target.value)}
            aria-label={groupActive ? t('Group target (km)') : t('Target for the selected (km)')}
          />
          <button
            type="button"
            className="g-btn g-btn-sm"
            disabled={quickTargets.length === 0 || parseKmInput(groupTarget) == null}
            onClick={() => { const km = parseKmInput(groupTarget); if (km != null) applyQuick(() => km); }}
            data-testid="apply-group-target"
          >
            {groupActive ? t('Apply to the group') : t('Apply to selected')}
          </button>
        </div>

        {error ? <p className="g-small m-0 text-missed" role="alert">{error}</p> : null}
        {loading ? <p className="g-small g-muted m-0">{t('Loading…')}</p> : null}

        <div className="min-w-0 overflow-x-auto">
          <table className="w-full min-w-[52rem] border-separate border-spacing-0 text-start" data-testid="weekly-targets-table">
            <thead>
              <tr className="t-caption whitespace-nowrap text-g-muted">
                <th scope="col" className="w-10 px-2 py-2 text-start">
                  <Checkbox checked={allSelected} onCheckedChange={(on) => setSelected(on === true ? rows.map((row) => row.athleteId) : [])} aria-label={t('Select all athletes')} />
                </th>
                <th scope="col" className="sticky start-0 z-[1] bg-[var(--g-surface-popover)] px-2 py-2 text-start">{t('Athlete')}</th>
                <th scope="col" className="px-2 py-2 text-start">{t('Last week target')}</th>
                <th scope="col" className="px-2 py-2 text-start">{t('Last week done')}</th>
                <th scope="col" className="px-2 py-2 text-start">{t('Target (km)')}</th>
                <th scope="col" className="px-2 py-2 text-start">{t('Rest days')}</th>
                <th scope="col" className="px-2 py-2 text-start">{t('Easy-run target')}</th>
                <th scope="col" className="px-2 py-2 text-start">{t('Quality sessions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const ctx = contexts.get(row.athleteId);
                const draft = drafts[row.athleteId];
                if (!draft) return null;
                const restSet = restScope === 'week' ? draft.restWeek : draft.restStanding;
                return (
                  <tr key={row.athleteId} className="border-t border-g-hair-soft" data-target-row={row.athleteId}>
                    <td className="border-t border-g-hair-soft px-2 py-1.5 align-middle">
                      <Checkbox checked={selected.includes(row.athleteId)} onCheckedChange={(on) => toggleSelected(row.athleteId, on === true)} aria-label={row.name} />
                    </td>
                    <th scope="row" className="sticky start-0 z-[1] border-t border-g-hair-soft bg-[var(--g-surface-popover)] px-2 py-1.5 text-start align-middle font-semibold text-g-text">{row.name}</th>
                    <td className="g-num border-t border-g-hair-soft px-2 py-1.5 align-middle text-g-text-2">{ctx?.previousWeekTargetKm ?? '–'}</td>
                    <td className="g-num border-t border-g-hair-soft px-2 py-1.5 align-middle text-g-text-2">{ctx?.previousWeekCompletedKm != null ? Math.round(ctx.previousWeekCompletedKm * 10) / 10 : '–'}</td>
                    <td className="border-t border-g-hair-soft px-2 py-1.5 align-middle">
                      <input
                        className="g-input g-num !h-10 w-24 !px-2 text-[16px]"
                        inputMode="decimal"
                        value={draft.target}
                        onChange={(event) => patch(row.athleteId, { target: event.target.value })}
                        aria-label={t('Target for {name} (km)', { name: row.name })}
                      />
                      {ctx?.targetFromSeason && draft.target === String(ctx.targetKm ?? '') ? (
                        <span className="mt-0.5 block t-caption text-g-muted" data-testid="target-from-season">{t('From the season plan. A change here is for this week only')}</span>
                      ) : null}
                      {typedOverSeasonKm(ctx) != null ? (
                        returnsToSeason(draft, ctx) ? (
                          <span className="mt-0.5 block t-caption text-g-muted" data-testid="target-returns-to-season">{t('Returns to the season plan on save')}</span>
                        ) : (
                          <span className="mt-0.5 block whitespace-nowrap t-caption text-g-muted">
                            {t('In the season plan: {km} km', { km: typedOverSeasonKm(ctx) })}
                            <button
                              type="button"
                              className="block font-semibold text-g-accent underline-offset-2 hover:underline"
                              onClick={() => patch(row.athleteId, { target: String(typedOverSeasonKm(ctx)) })}
                              data-testid="target-back-to-season"
                            >
                              {t('Back to the season plan')}
                            </button>
                          </span>
                        )
                      ) : null}
                      {ctx?.targetIsCarried && draft.target === String(ctx.targetKm ?? '') ? (
                        <span className="mt-0.5 block t-caption text-g-muted">{t('Continues from the previous week')}</span>
                      ) : null}
                      {ctx?.standingTargetKm != null && ctx.standingTargetKm !== ctx.targetKm ? (
                        <span className="mt-0.5 block t-caption text-g-muted">{t('Every week: {km} km', { km: ctx.standingTargetKm })}</span>
                      ) : null}
                    </td>
                    <td className="border-t border-g-hair-soft px-2 py-1.5 align-middle">
                      <div className="flex min-w-0 items-center gap-1" role="group" aria-label={t('Rest days of {name}', { name: row.name })}>
                        {days.map(({ date, letter }, index) => {
                          const on = restSet.includes(index);
                          return (
                            <button
                              key={date}
                              type="button"
                              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full t-small font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 ${on ? 'bg-g-accent/25 text-g-text ring-1 ring-g-accent' : 'text-g-text-2 hover:bg-white/5'}`}
                              aria-pressed={on}
                              aria-label={describeBoardDay(date)?.weekday ?? letter}
                              onClick={() => patch(row.athleteId, restScope === 'week'
                                ? { restWeek: on ? draft.restWeek.filter((v) => v !== index) : [...draft.restWeek, index].sort() }
                                : { restStanding: on ? draft.restStanding.filter((v) => v !== index) : [...draft.restStanding, index].sort() })}
                            >
                              {letter}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                    <td className="border-t border-g-hair-soft px-2 py-1.5 align-middle">
                      <SegmentedControl<AutofillEasyMode>
                        ariaLabel={t('Easy-run target of {name}', { name: row.name })}
                        value={draft.easyMode}
                        onChange={(mode) => patch(row.athleteId, { easyMode: mode })}
                        options={[
                          { value: 'none', label: t('No target') },
                          { value: 'pace', label: t('Pace') },
                          { value: 'hr', label: t('Heart rate') },
                        ]}
                      />
                      {draft.easyMode === 'hr' ? (
                        <div className="mt-1.5 flex items-center gap-1" dir="ltr">
                          <input
                            className="g-input g-num !h-9 w-16 !px-2 text-center text-[16px]"
                            inputMode="numeric"
                            value={draft.hrLow}
                            onChange={(event) => patch(row.athleteId, { hrLow: event.target.value })}
                            aria-label={t('Lowest heart rate of {name}', { name: row.name })}
                          />
                          <span className="text-g-muted" aria-hidden="true">–</span>
                          <input
                            className="g-input g-num !h-9 w-16 !px-2 text-center text-[16px]"
                            inputMode="numeric"
                            value={draft.hrHigh}
                            onChange={(event) => patch(row.athleteId, { hrHigh: event.target.value })}
                            aria-label={t('Highest heart rate of {name}', { name: row.name })}
                          />
                        </div>
                      ) : null}
                    </td>
                    <td className="border-t border-g-hair-soft px-2 py-1.5 align-middle">
                      <SegmentedControl<'pace' | 'feel'>
                        ariaLabel={t('Quality sessions of {name}', { name: row.name })}
                        value={draft.byFeel ? 'feel' : 'pace'}
                        onChange={(mode) => patch(row.athleteId, { byFeel: mode === 'feel' })}
                        options={[
                          { value: 'pace', label: t('Pace') },
                          { value: 'feel', label: t('Feel') },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </BottomSheet>
  );
}
