import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Eye, Info, Pencil, RotateCcw, X } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { ToneBadge } from '../glass';
import { cn } from '../ui/utils';
import { formatDayLabel } from '../planning/schedule-weeks';
import type { AssignedWorkout } from '../../api/planning-contracts';
import type { WeekAutofillApi } from './useWeekAutofill';
import { ProposalPreviewSheet } from './ProposalPreviewSheet';
import type { ProposalMode } from './week-autofill.ts';
import { SuggestionEditor, WeekMeter } from './WeekAutofillParts';
import { easyHrOf } from './weekly-targets.ts';
import { RaceDayEditor, RaceGhostChip, RaceGoalMarker } from './RaceDayParts';
import { ghostDetail, ghostLabel, warningText } from './week-autofill-view.ts';
import { PROPOSAL_MODES, PROPOSAL_MODE_LABELS } from './week-proposal.ts';
import {
  buildPanelCards,
  cardCompareLine,
  cardKmLine,
  filterPanelCards,
  selectedIds,
  type PanelCard,
  type PanelFilter,
} from './suggestions-panel.ts';

// The "Suggestions" tab beside the Library (desktop) or a bottom sheet (phone): one card per athlete with
// suggested runs to review. ✓ approves, ✕ rejects the whole week (this week only), ✎ edits the runs in place,
// and ✕ on a run rejects that day only. Rejections are saved; "↺ Restore" brings them back.

const ltrIsolate = { unicodeBidi: 'isolate' as const };

type Row = { athleteId: string; name: string };

export type SuggestionsPanelProps = {
  autofill: WeekAutofillApi;
  rows: ReadonlyArray<Row>;
  /** The card the coach pointed at from the board (a ghost chip click): scrolled into view and highlighted. */
  highlightedId?: string | null;
  /** Hovering a card highlights the athlete's row on the board. */
  onHoverAthlete?: (athleteId: string | null) => void;
  /** Phone: inside a bottom sheet, the footer stays at the bottom of the sheet. */
  compact?: boolean;
  /** Opens a race event (by id) to add its goal time or distance. */
  onRaceEvent?: (eventId: string) => void;
  /** Week proposal: the coach changes an athlete's week mode (normal, light, no quality, break). */
  onMode?: (athleteId: string, mode: ProposalMode) => void;
  /** A proposed key session opens the board's one workout card. */
  onOpenPick?: (athleteId: string, date: string) => void;
  /** The board's week and its workouts: with them each card offers "how the athlete will see the week". */
  preview?: { weekStart: string; assignments: readonly AssignedWorkout[] };
};

export function useSuggestionCards(autofill: WeekAutofillApi, rows: ReadonlyArray<Row>): PanelCard[] {
  return useMemo(() => buildPanelCards(rows, autofill.results, autofill.contextByAthlete), [autofill.contextByAthlete, autofill.results, rows]);
}

export function SuggestionsPanel({ autofill, rows, highlightedId = null, onHoverAthlete, compact = false, onRaceEvent, onMode = autofill.setMode, onOpenPick, preview }: SuggestionsPanelProps) {
  const cards = useSuggestionCards(autofill, rows);
  const [filter, setFilter] = useState<PanelFilter>('all');
  const [picks, setPicks] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const weekKey = autofill.context?.weekStart ?? '';

  // A new week starts with the default selection and no card in edit.
  useEffect(() => {
    setPicks({});
    setEditingId(null);
  }, [weekKey]);

  const shown = filterPanelCards(cards, filter);
  const selected = selectedIds(cards, picks);
  const selectable = cards.filter((card) => card.hasWork);
  const busy = autofill.busyIds.length > 0;
  const counts = {
    all: filterPanelCards(cards, 'all').length,
    warned: filterPanelCards(cards, 'warned').length,
    ready: filterPanelCards(cards, 'ready').length,
    rejected: filterPanelCards(cards, 'rejected').length,
  };

  const previewRow = previewId ? rows.find((row) => row.athleteId === previewId) : undefined;
  const setAll = (value: boolean) => setPicks(Object.fromEntries(selectable.map((card) => [card.athleteId, value])));

  if (!autofill.active) {
    return (
      <div className="flex min-w-0 flex-col items-start gap-2 p-1" data-testid="suggestions-hidden">
        <p className="g-small g-muted m-0">{t('Suggestions are hidden on the board.')}</p>
        <button type="button" className="g-btn g-btn-sm" onClick={() => autofill.setShow(true)}>{t('Show suggestions')}</button>
      </div>
    );
  }

  return (
    <div className={cn('flex min-w-0 flex-col gap-2', compact ? '' : 'min-h-0 flex-1')} data-testid="suggestions-panel">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <div className="g-chips min-w-0 flex-1" role="group" aria-label={t('Filter suggestions')}>
          {(['all', 'warned', 'ready', 'rejected'] as const).map((key) => (
            <button
              key={key}
              type="button"
              className="g-chip g-chip-sm shrink-0"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              data-filter={key}
            >
              {key === 'all' ? t('All') : key === 'warned' ? t('To review') : key === 'ready' ? t('Ready ones') : t('Rejected ones')}
              <span className="g-num opacity-70">{counts[key]}</span>
            </button>
          ))}
        </div>
        {/* No separate "אישור N מוכנים" here: the ready weeks are the ones selected by default, so
            "אישור המסומנים" below already approves exactly them. */}
      </div>
      {filter !== 'rejected' && selectable.length > 0 ? (
        <div className="flex min-w-0 items-center gap-2 t-small">
          <button type="button" className="g-btn g-btn-sm" onClick={() => setAll(true)} data-testid="suggestions-select-all">{t('Select all')}</button>
          <button type="button" className="g-btn g-btn-sm" disabled={selected.length === 0} onClick={() => setAll(false)}>{t('Clear')}</button>
          <span className="g-num g-muted ms-auto">{t('{selected} of {total} selected', { selected: selected.length, total: selectable.length })}</span>
        </div>
      ) : null}

      <ul className={cn('m-0 flex min-w-0 list-none flex-col gap-2 p-0', compact ? '' : 'min-h-0 overflow-y-auto lg:max-h-[calc(100dvh-20rem)]')} data-testid="suggestion-cards">
        {shown.length === 0 ? (
          <li className="g-small g-muted p-2">{filter === 'rejected' ? t('Nothing was rejected this week.') : filter === 'warned' ? t('No week waits for review.') : filter === 'ready' ? t('No ready weeks') : t('No suggestions left for this week.')}</li>
        ) : shown.map((card) => (
          <SuggestionCard
            key={card.athleteId}
            card={card}
            autofill={autofill}
            selected={selected.includes(card.athleteId)}
            onSelect={(value) => setPicks((current) => ({ ...current, [card.athleteId]: value }))}
            editing={editingId === card.athleteId}
            onEdit={() => setEditingId((current) => (current === card.athleteId ? null : card.athleteId))}
            highlighted={highlightedId === card.athleteId}
            onHover={onHoverAthlete}
            onRaceEvent={onRaceEvent}
            onMode={onMode}
            onOpenPick={onOpenPick}
            onPreview={preview ? () => setPreviewId(card.athleteId) : undefined}
          />
        ))}
      </ul>

      {selectable.length > 0 ? (
        <div className={cn('flex min-w-0 items-center gap-2 border-t border-g-hair-soft pt-2', compact ? 'sticky bottom-0 bg-g-bg/95 pb-1 backdrop-blur' : '')} data-testid="suggestions-footer">
          <button
            type="button"
            className="g-btn g-btn-sm flex-1"
            disabled={busy || selected.length === 0}
            onClick={() => { void autofill.rejectWeeks(selected); setPicks({}); }}
            data-testid="suggestions-reject-selected"
          >
            {t('Reject selected')}
          </button>
          <button
            type="button"
            className="g-btn g-btn-sm g-btn-accent flex-1"
            disabled={busy || selected.length === 0}
            onClick={() => void autofill.approve(selected)}
            data-testid="suggestions-approve-selected"
          >
            <Check aria-hidden="true" />
            {t('Approve selected ({count})', { count: selected.length })}
          </button>
        </div>
      ) : null}
      {preview ? (
        <ProposalPreviewSheet weekStart={preview.weekStart} autofill={autofill} assignments={preview.assignments} athlete={previewRow} onClose={() => setPreviewId(null)} />
      ) : null}
    </div>
  );
}

/** "לבדיקה" / "מוכן" beside the name, as on the week proposal screen, and the season plan's week when it built it. */
function CardStatus({ card }: { card: PanelCard }) {
  const season = card.result.proposal?.season;
  if (!card.hasWork && !season) return null;
  // Hover over "לבדיקה" names what to review, as the tag beside the name on the board does (2026-12-05).
  const review = card.warned
    ? [...card.result.warnings.map((item) => warningText(item.code)), ...(card.result.proposal?.review ?? [])].join(' · ')
    : undefined;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1" data-testid="card-status">
      {card.hasWork ? <ToneBadge tone={card.warned ? 'partial' : 'good'} className="shrink-0" title={review || undefined}>{card.warned ? t('To review') : t('Ready')}</ToneBadge> : null}
      {season ? <ToneBadge tone="neutral" className="min-w-0">{t('Season plan · week {n} of {total}', { n: season.weekNumber, total: season.totalWeeks })}</ToneBadge> : null}
    </span>
  );
}

/** "למה השבוע הזה": the engine's reasons, folded so the card stays short. */
function WhyThisWeek({ lines }: { lines: readonly string[] }) {
  const [open, setOpen] = useState(false);
  if (lines.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-1" data-testid="card-why">
      <button type="button" className="inline-flex min-h-8 items-center gap-1 self-start t-caption font-semibold text-g-text-2 hover:text-g-text" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {t('Why this week')}
        <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open ? (
        <ul className="m-0 flex min-w-0 list-disc flex-col gap-0.5 ps-4">
          {lines.map((line) => <li key={line} className="t-caption min-w-0 break-words text-g-text-2">{line}</li>)}
        </ul>
      ) : null}
    </div>
  );
}

function SuggestionCard({
  card, autofill, selected, onSelect, editing, onEdit, highlighted, onHover, onRaceEvent, onMode, onOpenPick, onPreview,
}: {
  onPreview?: () => void;
  onMode?: (athleteId: string, mode: ProposalMode) => void;
  onOpenPick?: SuggestionsPanelProps['onOpenPick'];
  card: PanelCard;
  autofill: WeekAutofillApi;
  selected: boolean;
  onSelect: (value: boolean) => void;
  editing: boolean;
  onEdit: () => void;
  highlighted: boolean;
  onHover?: (athleteId: string | null) => void;
  onRaceEvent?: (eventId: string) => void;
}) {
  const ref = useRef<HTMLLIElement | null>(null);
  const [editDate, setEditDate] = useState<string | null>(null);
  const [whyDate, setWhyDate] = useState<string | null>(null);
  const { result } = card;
  const busy = autofill.busyIds.includes(card.athleteId);
  const solid = result.plannedQualityKm + result.plannedAutofillKm + result.unplannedKm;
  const extension = result.extension;
  const dates = Array.from(new Set(result.suggestions.map((item) => item.date)));
  const races = result.racePlans ?? [];
  const [raceDate, setRaceDate] = useState<string | null>(null);
  const compare = card.hasWork ? cardCompareLine(result, autofill.contextByAthlete.get(card.athleteId)) : null;

  useEffect(() => {
    if (highlighted) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [highlighted]);
  useEffect(() => { if (!editing) setEditDate(null); }, [editing]);

  return (
    <li
      ref={ref}
      className={cn('g-milky flex min-w-0 shrink-0 flex-col gap-2 p-3 transition-shadow', highlighted ? 'ring-2 ring-g-accent' : '', card.rejectedAll ? 'opacity-70' : '')}
      onPointerEnter={() => onHover?.(card.athleteId)}
      onPointerLeave={() => onHover?.(null)}
      data-suggestion-card={card.athleteId}
      data-highlighted={highlighted ? 'true' : 'false'}
    >
      <div className="flex min-w-0 items-start gap-2">
        {card.hasWork ? (
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[var(--g-accent)]"
            checked={selected}
            onChange={(event) => onSelect(event.target.checked)}
            aria-label={t('Select {name}', { name: card.name })}
          />
        ) : null}
        <span className="min-w-0 flex-1 break-words pt-0.5 text-sm font-semibold text-g-text">{card.name}</span>
        {card.hasWork ? (
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" className="g-icon-btn" aria-label={t('Approve {name}', { name: card.name })} title={t('Approve')} disabled={busy} onClick={() => void autofill.approve([card.athleteId])} data-testid="card-approve">
              <Check aria-hidden="true" />
            </button>
            <button type="button" className="g-icon-btn" aria-label={t("Reject {name}'s week", { name: card.name })} title={t('Reject the week')} disabled={busy} onClick={() => void autofill.rejectWeeks([card.athleteId])} data-testid="card-reject">
              <X aria-hidden="true" />
            </button>
            {onPreview ? (
              <button type="button" className="g-icon-btn" aria-label={t('How {name} will see the week after approval', { name: card.name })} onClick={onPreview} data-testid="card-preview">
                <Eye aria-hidden="true" />
              </button>
            ) : null}
            {result.suggestions.length > 0 ? (
              <button type="button" className={cn('g-icon-btn', editing ? 'g-btn-accent' : '')} aria-pressed={editing} aria-label={t('Edit {name}', { name: card.name })} title={t('Edit')} onClick={onEdit} data-testid="card-edit">
                <Pencil aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* The details take the card's full width under the name: beside four buttons they broke every few words. */}
      <div className="flex min-w-0 flex-col gap-0.5">
          <CardStatus card={card} />
          <span className="g-num t-caption text-g-text-2">{cardKmLine(result)}</span>
          {compare ? (
            <span className={cn('t-caption min-w-0 break-words', compare.tone === 'ok' ? 'g-wp-ok' : compare.tone === 'warn' ? 'g-wp-warn' : 'text-g-muted')} data-testid="card-compare">{compare.text}</span>
          ) : null}
          {result.proposal ? (
            <span className="t-caption min-w-0 break-words text-g-muted" data-testid="card-proposal-reason">
              <span className="font-semibold text-g-text-2">{result.proposal.phase}</span> · {result.proposal.reason}
            </span>
          ) : null}
          {result.proposal?.notes.map((line) => (
            <span key={line} className="t-caption min-w-0 break-words text-g-muted" data-testid="card-proposal-note">{line}</span>
          ))}
      </div>

      {card.hasWork ? <WhyThisWeek lines={result.proposal?.whyLines ?? []} /> : null}

      {(card.hasWork || card.missingGoal) && result.targetKm != null ? <WeekMeter targetKm={result.targetKm} solidKm={solid} raceKm={result.raceKm ?? 0} suggestedKm={result.suggestedKm + (extension ? extension.toKm - extension.fromKm : 0)} /> : null}

      {result.proposal && onMode ? (
        <div className="g-chips min-w-0" role="group" aria-label={t('Week mode')} data-testid="card-proposal-mode">
          {PROPOSAL_MODES.map((mode) => (
            <button key={mode} type="button" className="g-chip g-chip-sm shrink-0" aria-pressed={result.proposal?.mode === mode} disabled={busy} onClick={() => onMode(card.athleteId, mode)}>
              {t(PROPOSAL_MODE_LABELS[mode])}
            </button>
          ))}
        </div>
      ) : null}

      {races.length > 0 ? (
        <ul className="m-0 flex min-w-0 list-none flex-col gap-1 p-0" data-testid="card-races">
          {races.map((plan) => (
            <li key={plan.date} className="flex min-w-0 flex-col gap-1">
              <div className="flex min-w-0 items-start gap-2">
                <span className="t-small shrink-0 pt-2 font-semibold text-g-text">{formatDayLabel(plan.date)}</span>
                <div className="min-w-0 flex-1">
                  {plan.status === 'ok' ? (
                    <RaceGhostChip plan={plan} athleteName={card.name} onClick={() => setRaceDate((current) => (current === plan.date ? null : plan.date))} />
                  ) : (
                    <RaceGoalMarker plan={plan} onAddGoal={onRaceEvent ? () => onRaceEvent(plan.eventId) : undefined} />
                  )}
                </div>
              </div>
              {raceDate === plan.date && plan.status === 'ok' ? (
                <div className="rounded-g-sm border border-g-hair-soft p-2.5">
                  <RaceDayEditor
                    key={`${plan.date}|${plan.goalSeconds}|${plan.segments.map((item) => `${item.distanceKm}@${item.paceSeconds}`).join(',')}`}
                    plan={plan}
                    edit={autofill.raceEditOf(card.athleteId, plan.date)}
                    athleteName={card.name}
                    inSheet
                    busy={busy}
                    onChange={(edit) => { autofill.editRacePlan(card.athleteId, plan.date, edit); setRaceDate(null); }}
                    onApprove={(next) => { setRaceDate(null); void autofill.approveRace(card.athleteId, next); }}
                    onReject={() => { setRaceDate(null); void autofill.rejectDay(card.athleteId, plan.date); }}
                  />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {card.warned ? (
        <div className="flex min-w-0 flex-wrap gap-1" data-testid="card-warnings">
          {result.warnings.map((item) => (
            <ToneBadge key={item.code} tone="partial" plain className="max-w-full">
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{warningText(item.code)}</span>
            </ToneBadge>
          ))}
          {result.proposal?.review.map((line) => (
            <ToneBadge key={line} tone="partial" plain className="max-w-full">
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{line}</span>
            </ToneBadge>
          ))}
        </div>
      ) : null}

      {card.hasWork && dates.length > 0 ? (
        <ul className="m-0 flex min-w-0 list-none flex-col gap-1 p-0">
          {dates.map((date) => {
            const group = result.suggestions.filter((item) => item.date === date);
            // A key session opens the board's workout card, without the ✎ edit mode: its paces are what the coach checks.
            const pick = Boolean(onOpenPick) && group.some((item) => (item.kind === 'quality' || item.kind === 'long') && Boolean(item.templateId));
            const open = editing && !pick && editDate === date;
            // "למה האימון הזה": the engine's reason for each run of the day, opened only when asked.
            const whys = group.filter((item) => Boolean(item.why));
            const whyOpen = whyDate === date && whys.length > 0;
            return (
              <li key={date} className="flex min-w-0 flex-col gap-1">
                <div className="flex min-w-0 items-center gap-2 rounded-g-sm border border-dashed border-g-hair-strong px-2 py-1" data-testid="card-day" data-date={date}>
                  <button
                    type="button"
                    className="flex min-h-9 min-w-0 flex-1 flex-wrap items-center gap-x-2 text-start disabled:cursor-default"
                    disabled={!editing && !pick}
                    onClick={() => (pick ? onOpenPick?.(card.athleteId, date) : setEditDate((current) => (current === date ? null : date)))}
                    aria-expanded={editing && !pick ? open : undefined}
                    aria-haspopup={pick ? 'dialog' : undefined}
                    data-testid={pick ? 'card-quality-pick' : undefined}
                    data-pick-kind={pick ? group[0]?.kind : undefined}
                  >
                    <span className="t-small font-semibold text-g-text">{formatDayLabel(date)}</span>
                    {group.map((item) => {
                      const detail = ghostDetail(item);
                      return (
                        <span key={item.id} className="inline-flex min-w-0 items-center gap-1 t-caption text-g-text-2" data-testid="card-run" data-kind={item.kind} data-km={item.km} data-why={item.why || undefined}>
                          <span className="g-num">{ghostLabel(item)}</span>
                          {detail.slot ? <span>{detail.slot}</span> : null}
                          {detail.target ? <span className="g-num" dir="ltr" style={ltrIsolate}>{detail.target}</span> : null}
                        </span>
                      );
                    })}
                    {editing || pick ? <Pencil className="h-3 w-3 shrink-0 text-g-muted" aria-hidden="true" /> : null}
                  </button>
                  {whys.length > 0 ? (
                    <button
                      type="button"
                      className="g-icon-btn h-8 min-h-8 w-8 min-w-8 shrink-0"
                      aria-label={t('Why this workout')}
                      title={t('Why this workout')}
                      aria-expanded={whyOpen}
                      onClick={() => setWhyDate((current) => (current === date ? null : date))}
                      data-testid="card-why-run"
                    >
                      <Info aria-hidden="true" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="g-icon-btn h-8 min-h-8 w-8 min-w-8 shrink-0"
                    aria-label={t('Reject the run of {day}', { day: formatDayLabel(date) })}
                    title={t('Reject this run')}
                    disabled={busy}
                    onClick={() => void autofill.rejectDay(card.athleteId, date)}
                    data-testid="card-reject-run"
                  >
                    <X aria-hidden="true" />
                  </button>
                </div>
                {whyOpen ? (
                  <div className="flex min-w-0 flex-col gap-0.5 rounded-g-sm border border-g-hair-soft [background:var(--g-surface-tile)] px-2.5 py-1.5" data-testid="card-why-text">
                    {whys.map((item) => (
                      <span key={item.id} className="t-caption min-w-0 break-words text-g-text-2">
                        {whys.length > 1 ? <b className="g-num font-semibold">{ghostLabel(item)}: </b> : null}
                        {item.why}
                      </span>
                    ))}
                  </div>
                ) : null}
                {open ? (
                  <div className="rounded-g-sm border border-g-hair-soft p-2.5">
                    <SuggestionEditor
                      key={`${date}|${group.map((item) => `${item.slot}${item.km}`).join(',')}`}
                      athleteName={card.name}
                      inSheet
                      targetKm={result.targetKm}
                      date={date}
                      group={group}
                      days={autofill.moveTargets(card.athleteId, date)}
                      onSave={(edit) => { autofill.editSuggestion(card.athleteId, edit); setEditDate(null); }}
                      onDelete={() => { void autofill.rejectDay(card.athleteId, date); setEditDate(null); }}
                      easyHr={easyHrOf(autofill.contextByAthlete.get(card.athleteId))}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {card.hasWork && extension && result.suggestions.length === 0 ? (
        <span className="g-num t-caption min-w-0 break-words text-g-text-2" data-testid="card-extension">
          {t(extension.kind === 'long' ? 'Extend the long run of {day} from {from} to {to} km' : 'Extend the run of {day} from {from} to {to} km', {
            day: formatDayLabel(extension.date),
            from: extension.fromKm,
            to: extension.toKm,
          })}
          {extension.sent ? ` · ${t('updated on the watch too')}` : ''}
        </span>
      ) : null}

      {card.rejectedAll || card.rejectedDates.length > 0 ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 t-caption text-g-muted" data-testid="card-rejected">
          <span className="min-w-0 break-words">
            {card.rejectedAll
              ? t('This week was rejected')
              : t('Rejected: {days}', { days: card.rejectedDates.map((date) => formatDayLabel(date)).join(', ') })}
          </span>
          <button type="button" className="g-btn g-btn-sm" disabled={busy} onClick={() => void autofill.restoreRejections(card.athleteId)} data-testid="card-restore">
            <RotateCcw aria-hidden="true" />
            {t('Restore')}
          </button>
        </div>
      ) : null}
    </li>
  );
}
