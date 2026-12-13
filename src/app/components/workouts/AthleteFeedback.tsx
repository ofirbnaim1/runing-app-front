// B14-lite: athlete post-run feedback. The athlete rates their own run on workout details (two taps:
// pick an RPE, Save); coaches see the same feedback read-only wherever they see the run.
import { t } from '../../i18n/i18n.ts';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, Check, Pencil } from 'lucide-react';
import type { AthleteFeedbackDto } from '../../api/contracts';
import { saveMyWorkoutFeedback } from '../../api/runcompare';
import { toApiError } from '../../api/client';
import { GlassCard } from '../glass/GlassCard';
import { BottomSheet } from '../ui/bottom-sheet';
import { ToneBadge } from '../glass/StatusBadge';
import { getRovingIndex } from '../glass/glass-utils.ts';
import { cn } from '../ui/utils';
import { BodyMap } from '../body/BodyMap';
import { PainPointsField } from '../body/PainPointsField';
import { PainPointChips } from '../body/PainPointChips';
import {
  FEEDBACK_NOTE_MAX,
  FEEDBACK_PAIN_NOTE_MAX,
  RPE_VALUES,
  buildFeedbackPayload,
  describeRpe,
  draftFromFeedback,
  formatRpeLabel,
  formatRpeScale,
  getRpeAnchor,
  hasFeedbackChanged,
  isValidRpe,
  type FeedbackDraft,
} from '../../utils/athleteFeedback.ts';

export const FEEDBACK_CARD_ID = 'how-did-it-feel';

/** The pain flag: an icon plus the word, so it never depends on colour alone. */
export function PainFlag({ className }: { className?: string }) {
  return (
    <ToneBadge tone="missed" plain className={cn('gap-1', className)}>
      <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
      {t('Pain')}
    </ToneBadge>
  );
}

/** RPE chip and, when reported, the pain flag. Renders nothing without feedback. */
export function FeedbackChips({ feedback, className }: { feedback: AthleteFeedbackDto | null | undefined; className?: string }) {
  if (!feedback || !isValidRpe(feedback.rpe)) return null;
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-1.5', className)} data-testid="feedback-chips">
      <ToneBadge tone="neutral" plain>
        <span aria-hidden="true">{formatRpeLabel(feedback.rpe)}</span>
        <span className="sr-only">{describeRpe(feedback.rpe)}</span>
      </ToneBadge>
      {feedback.pain ? <PainFlag /> : null}
    </span>
  );
}

/** Chips, the note and the pain note. Read-only. */
export function AthleteFeedbackDetails({ feedback }: { feedback: AthleteFeedbackDto }) {
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="athlete-feedback-details">
      <FeedbackChips feedback={feedback} />
      {feedback.note ? <p className="g-body m-0 whitespace-pre-wrap break-words text-g-text-2">{feedback.note}</p> : null}
      {feedback.pain && feedback.painPoints?.length ? (
        <div className="flex min-w-0 flex-col gap-2" data-testid="athlete-feedback-body-map">
          <BodyMap points={feedback.painPoints} size="sm" />
          <PainPointChips points={feedback.painPoints} />
        </div>
      ) : null}
      {feedback.pain && feedback.painNote ? (
        <p className="g-small m-0 whitespace-pre-wrap break-words text-missed"><span className="font-semibold">{t('Pain:')}</span> {feedback.painNote}</p>
      ) : null}
    </div>
  );
}

/** Coach view on workout details: what the athlete said, no editing. */
export function AthleteFeedbackReadOnlyCard({ feedback }: { feedback: AthleteFeedbackDto | null | undefined }) {
  return (
    <GlassCard as="section" aria-labelledby="athlete-feedback-heading" className="flex min-w-0 flex-col gap-3" data-testid="athlete-feedback-readonly">
      <h2 id="athlete-feedback-heading" className="g-label m-0">{t('Athlete feedback')}</h2>
      {feedback && isValidRpe(feedback.rpe)
        ? <AthleteFeedbackDetails feedback={feedback} />
        : <p className="g-small g-muted m-0">{t('No feedback from the athlete yet.')}</p>}
    </GlassCard>
  );
}

/** RPE 1–10 as one radio group: 44px targets, two rows of five on phones, one row from `sm`. */
export function RpeSelector({ value, onChange, disabled = false }: { value: number | null; onChange: (rpe: number) => void; disabled?: boolean }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = isValidRpe(value) ? RPE_VALUES.indexOf(value) : -1;
  const focusIndex = selectedIndex >= 0 ? selectedIndex : 0;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = getRovingIndex(index, event.key, RPE_VALUES.length);
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
    onChange(RPE_VALUES[next]);
  };

  return (
    <div
      role="radiogroup"
      aria-label={t('How hard it felt, from 1 to 10')}
      className="grid grid-cols-5 gap-1 rounded-[18px] border border-[var(--g-hair)] bg-black/25 p-1 shadow-[var(--g-inset)] sm:grid-cols-10"
      data-testid="rpe-selector"
    >
      {RPE_VALUES.map((rpe, index) => (
        <button
          key={rpe}
          ref={(element) => {
            refs.current[index] = element;
          }}
          type="button"
          role="radio"
          aria-checked={value === rpe}
          aria-label={describeRpe(rpe)}
          tabIndex={index === focusIndex ? 0 : -1}
          disabled={disabled}
          className="g-chip g-num h-11 min-w-0 justify-center px-0 text-sm"
          onClick={() => onChange(rpe)}
          onKeyDown={(event) => handleKeyDown(event, index)}
        >
          {rpe}
        </button>
      ))}
    </div>
  );
}

export type AthleteFeedbackFormProps = {
  draft: FeedbackDraft;
  onChange: (draft: FeedbackDraft) => void;
  onSave: () => void;
  onCancel?: () => void;
  saving?: boolean;
  error?: string;
  /** False while nothing would change, so Save is not offered for a no-op. */
  canSave?: boolean;
  saveLabel?: string;
};

export function AthleteFeedbackForm({ draft, onChange, onSave, onCancel, saving = false, error = '', canSave = true, saveLabel }: AthleteFeedbackFormProps) {
  const idPrefix = useId();
  const anchor = getRpeAnchor(draft.rpe);
  const noteNearLimit = draft.note.length >= FEEDBACK_NOTE_MAX - 50;
  // Turning "Something hurts" on grows the form below the fold; bring the body map into view so the athlete
  // does not stay at the top of the sheet with only the upper body showing. Only on the athlete's own toggle.
  const painRef = useRef<HTMLDivElement>(null);
  const revealPain = useRef(false);
  useEffect(() => {
    if (!draft.pain || !revealPain.current) return;
    revealPain.current = false;
    const id = window.requestAnimationFrame(() => {
      painRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(id);
  }, [draft.pain]);

  return (
    <form
      className="flex min-w-0 max-w-xl flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
      data-testid="athlete-feedback-form"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <span className="g-field-label">{t('How hard was it?')}</span>
          <span className="g-small font-semibold text-g-text" aria-live="polite">{anchor ? `${draft.rpe} · ${anchor}` : t('Pick 1–10')}</span>
        </div>
        <RpeSelector value={draft.rpe} onChange={(rpe) => onChange({ ...draft, rpe })} disabled={saving} />
        <p className="g-small g-muted m-0">{formatRpeScale()}</p>
      </div>

      <div className="g-field">
        <label htmlFor={`${idPrefix}-note`}>{t('Note for your coach (optional)')}</label>
        <textarea
          id={`${idPrefix}-note`}
          rows={2}
          maxLength={FEEDBACK_NOTE_MAX}
          value={draft.note}
          onChange={(event) => onChange({ ...draft, note: event.target.value })}
          placeholder={t('Anything worth knowing about this run')}
          className="min-h-[72px] resize-y"
          disabled={saving}
        />
        {noteNearLimit ? <span className="g-small g-muted self-end">{draft.note.length}/{FEEDBACK_NOTE_MAX}</span> : null}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={draft.pain}
        onClick={() => {
          revealPain.current = !draft.pain;
          onChange({ ...draft, pain: !draft.pain });
        }}
        disabled={saving}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border-0 bg-transparent p-0 text-start text-sm font-medium text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
        data-testid="pain-switch"
      >
        <span className="inline-flex items-center gap-2">
          <AlertTriangle aria-hidden="true" className={cn('h-4 w-4', draft.pain ? 'text-missed' : 'text-g-muted')} />
          {t('Something hurts')}
        </span>
        <span aria-hidden="true" className={cn('g-toggle', draft.pain && 'is-on')} />
      </button>

      {draft.pain ? (
        <div ref={painRef} className="min-w-0 scroll-mt-3" data-testid="pain-reveal">
          <PainPointsField
            points={draft.painPoints ?? []}
            onChange={(painPoints) => onChange({ ...draft, painPoints })}
            disabled={saving}
          />
        </div>
      ) : null}

      {draft.pain ? (
        <div className="g-field">
          <label htmlFor={`${idPrefix}-pain`}>{t('More about the pain (optional)')}</label>
          <input
            id={`${idPrefix}-pain`}
            type="text"
            maxLength={FEEDBACK_PAIN_NOTE_MAX}
            value={draft.painNote}
            onChange={(event) => onChange({ ...draft, painNote: event.target.value })}
            placeholder={t('For example: left knee, after 8 km')}
            disabled={saving}
          />
        </div>
      ) : null}

      {error ? <p role="alert" className="g-small m-0 text-missed">{error}</p> : null}

      <p className="g-small g-muted m-0" data-testid="athlete-feedback-chat-hint">{t('Also shown in the conversation with your coach')}</p>

      <div className="flex flex-wrap items-center gap-2.5">
        <button type="submit" className="g-btn g-btn-accent" disabled={saving || !canSave || !isValidRpe(draft.rpe)}>
          {saving ? t('Saving…') : (saveLabel ?? t('Save'))}
        </button>
        {onCancel ? <button type="button" className="g-btn" onClick={onCancel} disabled={saving}>{t('Cancel')}</button> : null}
      </div>
    </form>
  );
}

export type AthleteFeedbackCardProps = {
  activityId: string;
  feedback: AthleteFeedbackDto | null | undefined;
  /** Called with the saved feedback so the screen can keep it. */
  onSaved: (feedback: AthleteFeedbackDto) => void;
  /** Render without the card (inside a sheet that already has a title). */
  bare?: boolean;
};

/** Athlete view on workout details: rate the run, then see it saved with an Edit button. */
export function AthleteFeedbackCard({ activityId, feedback, onSaved, bare = false }: AthleteFeedbackCardProps) {
  const hasFeedback = Boolean(feedback && isValidRpe(feedback.rpe));
  const [editing, setEditing] = useState(!hasFeedback);
  const [draft, setDraft] = useState<FeedbackDraft>(() => draftFromFeedback(feedback));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setDraft(draftFromFeedback(feedback));
    setEditing(!(feedback && isValidRpe(feedback.rpe)));
    setError('');
    // Reset only when another run is shown; a save updates `feedback` and must not reopen the form.
  }, [activityId]);

  const save = async () => {
    const result = buildFeedbackPayload(draft);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    try {
      setSaving(true);
      setError('');
      const saved = await saveMyWorkoutFeedback(activityId, result.payload);
      onSaved(saved);
      setDraft(draftFromFeedback(saved));
      setEditing(false);
    } catch (err) {
      setError(toApiError(err).message || t('Could not save your feedback. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const startEditing = () => {
    setDraft(draftFromFeedback(feedback));
    setError('');
    setEditing(true);
  };

  const body = (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {bare ? null : <h2 id={`${FEEDBACK_CARD_ID}-heading`} className="g-h3 m-0">{t('How did it feel?')}</h2>}
        {/* Always mounted so the "Saved" confirmation is announced when it appears. */}
        <span role="status" className="g-small inline-flex items-center gap-1 text-g-text-2">
          {!editing && hasFeedback ? (
            <>
              <Check aria-hidden="true" className="h-4 w-4 text-actual" />
              {t('Saved')}
            </>
          ) : null}
        </span>
      </div>
      {editing || !feedback || !hasFeedback ? (
        <AthleteFeedbackForm
          draft={draft}
          onChange={(next) => {
            setDraft(next);
            if (error) setError('');
          }}
          onSave={() => void save()}
          onCancel={hasFeedback ? () => {
            setDraft(draftFromFeedback(feedback));
            setError('');
            setEditing(false);
          } : undefined}
          saving={saving}
          error={error}
          canSave={hasFeedbackChanged(draft, hasFeedback ? feedback : null)}
          saveLabel={hasFeedback ? t('Save changes') : t('Save')}
        />
      ) : (
        <>
          <AthleteFeedbackDetails feedback={feedback} />
          <button type="button" className="g-btn self-start" onClick={startEditing}>
            <Pencil aria-hidden="true" />
            {t('Edit')}
          </button>
        </>
      )}
    </>
  );

  if (bare) return <div className="flex min-w-0 flex-col gap-3" data-testid="athlete-feedback-card">{body}</div>;
  return (
    <GlassCard as="section" id={FEEDBACK_CARD_ID} aria-labelledby={`${FEEDBACK_CARD_ID}-heading`} className="flex min-w-0 scroll-mt-4 flex-col gap-3" data-testid="athlete-feedback-card">
      {body}
    </GlassCard>
  );
}

/**
 * Activity details: the "How did it feel?" chip. It shows the saved rating (or invites one) and opens the
 * feedback form in a bottom sheet. The element carries the #how-did-it-feel anchor that notifications link to.
 */
/** `variant="link"`: a purple text action inside the run's date row (approved 2026-10-19) instead of a button. */
export function AthleteFeedbackChip({ activityId, feedback, onSaved, autoOpen = false, variant = 'button', openRequest = 0 }: AthleteFeedbackCardProps & { autoOpen?: boolean; variant?: 'button' | 'link'; /** Bump to open the form (the chat card's "Edit feedback"). */ openRequest?: number }) {
  const [open, setOpen] = useState(false);
  const hasFeedback = Boolean(feedback && isValidRpe(feedback.rpe));

  useEffect(() => {
    if (openRequest > 0) setOpen(true);
  }, [openRequest]);

  // Arriving from the Home prompt or a notification link opens the form once per run.
  useEffect(() => {
    if (autoOpen && !hasFeedback) setOpen(true);
  }, [activityId, autoOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <span id={FEEDBACK_CARD_ID} className={variant === 'link' ? 'inline-flex min-w-0 scroll-mt-28' : 'block scroll-mt-28'} data-testid="athlete-feedback-chip">
      <button type="button" className={variant === 'link' ? 'g-meta-action min-w-0' : 'g-btn g-btn-sm'} onClick={() => setOpen(true)} aria-haspopup="dialog" data-testid="athlete-feedback-chip-button">
        {hasFeedback && feedback ? <Check aria-hidden="true" className="h-4 w-4 text-actual" /> : <Pencil aria-hidden="true" className="h-4 w-4" />}
        <span className="shrink-0">{t('How did it feel?')}</span>
        {hasFeedback && feedback ? (
          // One label on every screen: "RPE 5 · Hard".
          <span className={cn('g-num g-muted font-normal', variant === 'link' && 'min-w-0 truncate')} aria-hidden="true">{formatRpeLabel(feedback.rpe)}</span>
        ) : null}
      </button>
      <BottomSheet open={open} onOpenChange={setOpen} title={t('How did it feel?')} size="md" data-testid="athlete-feedback-sheet">
        <AthleteFeedbackCard
          bare
          activityId={activityId}
          feedback={feedback}
          onSaved={(saved) => {
            onSaved(saved);
            setOpen(false);
          }}
        />
      </BottomSheet>
    </span>
  );
}
