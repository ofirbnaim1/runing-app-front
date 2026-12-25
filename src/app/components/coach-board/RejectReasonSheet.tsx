import { useEffect, useState } from 'react';
import { t } from '../../i18n/i18n.ts';
import { BottomSheet } from '../glass';
import { saveProposalReviewNote } from '../../api/proposal-review';
import { formatDayLabel } from '../planning/schedule-weeks';
import { rejectReasonKey, type RejectReasonTarget } from './reject-reason.ts';

const REASON_MAX = 2000;

/**
 * Opens right after דחיית ההצעה: why the suggestion did not fit, in the coach's own words. Optional: דילוג closes it
 * and the rejection stays as it is. Phone: bottom sheet; computer: dialog.
 */
export function RejectReasonSheet({ target, onClose, onSaved }: { target: RejectReasonTarget | null; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setText('');
    setFailed(false);
  }, [target?.athleteId, target?.date]);

  const save = async () => {
    if (!target || !text.trim()) return;
    setSaving(true);
    setFailed(false);
    try {
      await saveProposalReviewNote({ athleteId: target.athleteId, ...rejectReasonKey(target), text: text.trim() });
      onSaved();
      onClose();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={target !== null}
      onOpenChange={(open) => { if (!open && !saving) onClose(); }}
      dismissible={!saving}
      size="sm"
      title={t('Why was it rejected?')}
      description={target ? t('The suggestion for {name} · {day}', { name: target.athleteName, day: formatDayLabel(target.date) }) : undefined}
      data-testid="reject-reason-sheet"
      footer={(
        <>
          <button type="button" className="g-btn" onClick={onClose} disabled={saving} data-testid="reject-reason-skip">{t('Skip')}</button>
          <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={saving || !text.trim()} data-testid="reject-reason-save">
            {saving ? t('Saving…') : t('Save')}
          </button>
        </>
      )}
    >
      <div className="flex min-w-0 flex-col gap-2">
        {target?.code ? <bdi dir="ltr" className="g-small min-w-0 self-start text-g-muted" style={{ overflowWrap: 'anywhere' }}>{target.code}</bdi> : null}
        <textarea
          aria-label={t('Why was it rejected?')}
          className="g-input"
          rows={4}
          maxLength={REASON_MAX}
          value={text}
          autoFocus
          placeholder={t('What did not fit in the suggestion')}
          onChange={(event) => setText(event.target.value)}
          data-testid="reject-reason-input"
        />
        <p className="g-small m-0 text-g-muted">{t('Saved in the proposals debrief')}</p>
        {failed ? <p className="g-small m-0" role="alert" style={{ color: 'var(--g-missed)' }}>{t('The note was not saved. Try again')}</p> : null}
      </div>
    </BottomSheet>
  );
}
