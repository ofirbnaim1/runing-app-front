import { useState, type ReactNode } from 'react';
import { t } from '../../../i18n/i18n.ts';
import { GlassCard, ToneBadge } from '../../glass';
import type { GlassTone } from '../../glass/glass-utils.ts';
import { raceDayText } from '../../../utils/raceForecast.ts';
import { weekRangeText } from './proposal-review.ts';
import { noteKeyOf, type AthleteWeekDebrief, type DebriefFinding, type DebriefItem, type DebriefSide, type DebriefStatus } from './proposal-debrief.ts';

/** Saves the coach's note on one entry (empty text removes it); rejects when it was not saved. */
export type SaveDebriefNote = (item: DebriefItem, itemKey: string, text: string) => Promise<void>;

const NOTE_MAX = 2000;

/** The coach's own words on one entry: why he approved, rejected or changed it. Free text, only he sees it. */
function NoteField({ item, note, onSave }: { item: DebriefItem; note: string; onSave: SaveDebriefNote }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const open = () => {
    setText(note);
    setFailed(false);
    setEditing(true);
  };
  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await onSave(item, noteKeyOf(item), text.trim());
      setEditing(false);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <div className="flex min-w-0 flex-col gap-2" data-testid="debrief-note-editor">
        <span className="g-label">{t('My note')}</span>
        <textarea
          aria-label={t('My note')}
          className="g-input"
          rows={3}
          maxLength={NOTE_MAX}
          value={text}
          autoFocus
          placeholder={t('Why I approved, rejected or changed it')}
          onChange={(event) => setText(event.target.value)}
          data-testid="debrief-note-input"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={saving || text.trim() === note.trim()} data-testid="debrief-note-save">
            {saving ? t('Saving...') : t('Save')}
          </button>
          <button type="button" className="g-btn" onClick={() => setEditing(false)} disabled={saving}>
            {t('Cancel')}
          </button>
        </div>
        {failed ? <p className="g-small m-0" role="alert" style={{ color: 'var(--g-missed)' }}>{t('The note was not saved. Try again')}</p> : null}
      </div>
    );
  }
  if (note) {
    return (
      <div className="flex min-w-0 flex-col" data-testid="debrief-note">
        <span className="flex min-w-0 items-center gap-2">
          <span className="g-label">{t('My note')}</span>
          <button type="button" className="g-link g-small" onClick={open} data-testid="debrief-note-edit">{t('Edit')}</button>
        </span>
        <span className="g-small min-w-0 break-words text-g-text" style={{ whiteSpace: 'pre-wrap' }}>{note}</span>
      </div>
    );
  }
  return (
    <button type="button" className="g-link g-small self-start" onClick={open} data-testid="debrief-note-add">
      + {t('Add my note')}
    </button>
  );
}

// The debrief blocks of "תחקיר הצעות": per athlete and week, the goal the week was built for, and per session what
// was proposed, what the coach did, the score and the conclusion. The same blocks on the phone and on the computer.

const STATUS_TONE: Readonly<Record<DebriefStatus, GlassTone>> = {
  kept: 'good',
  edited: 'partial',
  replaced: 'bad',
  added: 'planned',
  dropped: 'bad',
  rejected: 'bad',
  pending: 'neutral',
  unmeasured: 'neutral',
};

export function debriefStatusLabel(status: DebriefStatus): string {
  switch (status) {
    case 'kept': return t('Approved as proposed');
    case 'edited': return t('Edited');
    case 'replaced': return t('Replaced');
    case 'added': return t('Added by you');
    case 'dropped': return t('Proposed, not scheduled');
    case 'rejected': return t('Rejected');
    case 'pending': return t('Not scheduled yet');
    default: return t('Not measured');
  }
}

/** The short name of a finding, for the week's main conclusion. */
function findingLabel(finding: DebriefFinding): string {
  switch (finding) {
    case 'day': return t('the day I proposed did not fit');
    case 'dose': return t('the session was right, its dose was not');
    case 'length': case 'long_length': return t('the long run length was off');
    case 'day_and_dose': return t('the day and the dose did not fit');
    case 'same_type': return t('the type was right, the session was not');
    case 'other_type': return t('the session type did not fit the week');
    case 'missing': return t('a session was missing from the proposal');
    case 'not_needed': return t('a proposed session was not needed');
    case 'rejected': return t('a proposed session was rejected');
    default: return '';
  }
}

const kmText = (value?: number | null) => (value ? `${Math.round(value * 10) / 10}` : '');

function conclusion(item: DebriefItem): string {
  const from = item.proposed ? raceDayText(item.proposed.date) : '';
  const to = item.scheduled ? raceDayText(item.scheduled.date) : '';
  switch (item.finding) {
    case 'fit': return t('The proposal fit: scheduled as proposed.');
    case 'day': return t('The session was right, the day was not: I proposed {from}, you chose {to}.', { from, to });
    case 'dose': return t('The session was right, the dose was not: you changed its content.');
    case 'length': return t('The long run was right, its length was not: I proposed {from} km, you set {to} km.', { from: kmText(item.proposed?.distanceKm), to: kmText(item.scheduled?.distanceKm) });
    case 'day_and_dose': return t('The session was right, but you moved it from {from} to {to} and changed its content.', { from, to });
    case 'long_length': return t('The long run length was far off: I proposed {from} km, you set {to} km.', { from: kmText(item.proposed?.distanceKm), to: kmText(item.scheduled?.distanceKm) });
    case 'same_type': return t('The type was right, the session was not: you chose another session of the same type.');
    case 'other_type': return t('The session type did not fit this week: you chose another type.');
    case 'missing': return t('Missing from my proposal: you scheduled a session I did not propose.');
    case 'not_needed': return t('Not needed: I proposed it and nothing was scheduled.');
    case 'rejected': return t('You rejected this proposal.');
    case 'pending': return t('Its day is still ahead: nothing is scheduled yet.');
    default: return t('No saved proposal for this week, so there is nothing to compare with.');
  }
}

const scoreTone = (score: number): GlassTone => (score >= 85 ? 'good' : score >= 50 ? 'partial' : 'bad');

function ScoreBadge({ score }: { score: number | null }) {
  if (score == null) return null;
  return <ToneBadge tone={scoreTone(score)}>{t('Score {score}', { score: String(score) })}</ToneBadge>;
}

/** The workout as one line: its code when it has one, else its name. Codes are Latin, so they stay left to right. */
function WorkoutLine({ side, showDay }: { side: DebriefSide; showDay?: boolean }) {
  const text = (side.code || side.name || '').trim();
  return (
    <span className="min-w-0 break-words text-g-text">
      {text ? <bdi dir={side.code ? 'ltr' : undefined}>{text}</bdi> : <span className="g-muted">—</span>}
      {side.distanceKm ? <span className="g-small g-muted"> · {kmText(side.distanceKm)} {t('km')}</span> : null}
      {showDay ? <span className="g-small g-muted"> · {raceDayText(side.date)}</span> : null}
    </span>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="g-label">{label}</span>
      <span className="min-w-0 break-words">{children}</span>
    </div>
  );
}

function Entry({ item, note, onSaveNote }: { item: DebriefItem; note: string; onSaveNote?: SaveDebriefNote }) {
  const moved = Boolean(item.proposed && item.scheduled && item.proposed.date !== item.scheduled.date);
  return (
    <li className="flex min-w-0 flex-col gap-2 border-t border-g-hair-soft pt-3" data-testid="debrief-entry" data-status={item.status}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <span className="t-body font-semibold text-g-text">{raceDayText(item.date)}</span>
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <ToneBadge tone={STATUS_TONE[item.status]}>{debriefStatusLabel(item.status)}</ToneBadge>
          <ScoreBadge score={item.score} />
        </span>
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-2">
        <Field label={t('I proposed')}>
          {item.proposed ? <WorkoutLine side={item.proposed} showDay={moved} /> : <span className="g-small g-muted">{t('Nothing was proposed here')}</span>}
        </Field>
        <Field label={t('Scheduled')}>
          {item.scheduled ? <WorkoutLine side={item.scheduled} showDay={moved} /> : <span className="g-small g-muted">{t('Nothing was scheduled')}</span>}
        </Field>
      </div>
      {item.why ? <Field label={t('Why I proposed it')}><span className="g-small text-g-text">{item.why}</span></Field> : null}
      <Field label={t('Conclusion')}><span className="g-small text-g-text">{conclusion(item)}</span></Field>
      {onSaveNote ? <NoteField item={item} note={note} onSave={onSaveNote} /> : null}
    </li>
  );
}

function ContextLines({ block }: { block: AthleteWeekDebrief }) {
  const context = block.context;
  if (!context) return <p className="g-small g-muted m-0">{t('No saved proposal for this week, so there is nothing to compare with.')}</p>;
  const goal = [context.goalName, context.goalDate ? raceDayText(context.goalDate) : '', context.goalKm ? `${kmText(context.goalKm)} ${t('km')}` : ''].filter(Boolean).join(' · ');
  const season = context.seasonWeek && context.seasonWeeks
    ? t('Week {week} of {total} in the season plan', { week: String(context.seasonWeek), total: String(context.seasonWeeks) })
    : t('No approved season plan');
  const volume = context.proposedKm != null
    ? context.targetKm
      ? t('Proposed volume {km} km, weekly goal {target} km', { km: kmText(context.proposedKm) || '0', target: kmText(context.targetKm) })
      : t('Proposed volume {km} km', { km: kmText(context.proposedKm) || '0' })
    : '';
  const lines = [...(context.whyLines ?? []), ...(context.notes ?? [])];
  return (
    <div className="flex min-w-0 flex-col gap-1" data-testid="debrief-context">
      <span className="g-small text-g-text">{goal ? <>{t('Goal')}: {goal}</> : t('No goal race ahead')}</span>
      <span className="g-small g-muted">{[season, context.phase, volume].filter(Boolean).join(' · ')}</span>
      {context.reason ? <span className="g-small g-muted">{context.reason}</span> : null}
      {lines.length ? (
        <details className="min-w-0">
          <summary className="g-link g-small cursor-pointer">{t('Why the week was built this way')}</summary>
          <ul className="g-small g-muted m-0 mt-1 flex list-disc flex-col gap-1 ps-5">
            {lines.map((line, index) => <li key={index}>{line}</li>)}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

export function ProposalDebrief({
  blocks,
  notes = new Map(),
  onSaveNote,
}: {
  blocks: readonly AthleteWeekDebrief[];
  /** "athlete|week|itemKey" → the coach's note. */
  notes?: ReadonlyMap<string, string>;
  onSaveNote?: SaveDebriefNote;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="proposal-debrief">
      {blocks.map((block) => {
        const scored = block.items.filter((item) => item.score != null).length;
        return (
          <GlassCard key={`${block.athleteId}|${block.weekStart}`} as="article">
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col">
                  <h3 className="t-body m-0 font-semibold text-g-text">{block.name || '—'}</h3>
                  <span className="g-small g-muted"><bdi dir="ltr">{weekRangeText(block.weekStart)}</bdi></span>
                </div>
                <ScoreBadge score={block.score} />
              </div>
              <ContextLines block={block} />
              {scored ? (
                <p className="g-small m-0 text-g-text" data-testid="debrief-week-conclusion">
                  {block.main
                    ? t('This week: {kept} of {total} as proposed. Most common: {finding} ({count}).', { kept: String(block.counts.kept), total: String(scored), finding: findingLabel(block.main.finding), count: String(block.main.count) })
                    : t('This week: {kept} of {total} as proposed.', { kept: String(block.counts.kept), total: String(scored) })}
                </p>
              ) : null}
              <ul className="m-0 flex min-w-0 list-none flex-col gap-3 p-0">
                {block.items.map((item) => (
                  <Entry key={item.key} item={item} note={notes.get(`${item.athleteId}|${item.weekStart}|${noteKeyOf(item)}`) ?? ''} onSaveNote={onSaveNote} />
                ))}
              </ul>
            </div>
          </GlassCard>
        );
      })}
    </div>
  );
}
