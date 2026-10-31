import { useState } from 'react';
import { t } from '../../i18n/i18n.ts';
import { BottomSheet } from '../ui/bottom-sheet';
import { blocksCode, blocksToSteps, type WorkoutBlock } from '../planning/workout-blocks';
import type { AthletePaceContext } from './athlete-estimate';
import { AssignFlowEdit } from './AssignFlowEdit';

// The one editor as a layer (approved sketch, 2026-10-31): full screen on the phone, a centered dialog on desktop.
// The same editor as the flow's step 2; only the purple scope line (and a note for a sent workout or a proposal)
// changes. Nothing in the header: the footer's ביטול / שמירה, and ביטול with changes asks first.

export type AssignEditLayerProps = {
  open: boolean;
  /** Who the change is for: "רק ל{name} · שאר הספורטאים לא משתנים", "האימון של {name} · {day}". */
  scope: string;
  /** "האימון כבר בשעון…", "זו הצעה…". */
  note?: string;
  workoutType: string;
  /** The workout's own code, as its card names it; the editor shows it until the blocks change. */
  code?: string;
  blocks: WorkoutBlock[];
  pace: AthletePaceContext;
  /** Whose paces they are (the fixed-pace convert bar names them). */
  paceName?: string;
  /** The save is on its way (a workout on the board): שמירה waits. */
  saving?: boolean;
  /** Why the last save failed, shown above the buttons. */
  error?: string;
  onCancel: () => void;
  onSave: (blocks: WorkoutBlock[]) => void;
};

export function AssignEditLayer({ open, scope, note, workoutType, code, blocks, pace, paceName, saving = false, error, onCancel, onSave }: AssignEditLayerProps) {
  const [draft, setDraft] = useState(blocks);
  const [confirm, setConfirm] = useState(false);
  // Each opening starts from the blocks given; closing keeps the draft so the sheet leaves as it was.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(blocks);
      setConfirm(false);
    }
  }
  const changed = JSON.stringify(draft) !== JSON.stringify(blocks);
  const cancel = () => {
    if (saving) return;
    if (changed) setConfirm(true); else onCancel();
  };

  return (
    <>
      <BottomSheet
        open={open}
        onOpenChange={(next) => { if (!next) cancel(); }}
        dismissible={false}
        focusDialog
        size="xl"
        title={t('Edit workout')}
        className="g-edit-layer"
        data-testid="assign-edit-layer"
        footer={(
          <>
            {error ? <p className="g-edit-layer-error" role="alert" data-testid="assign-edit-layer-error">{error}</p> : null}
            <button type="button" className="g-btn" onClick={cancel} disabled={saving} data-testid="assign-edit-layer-cancel">{t('Cancel')}</button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => onSave(draft)} disabled={saving} data-testid="assign-edit-layer-save">{saving ? t('Saving…') : t('Save')}</button>
          </>
        )}
      >
        {note ? <p className="g-edit-layer-note" data-testid="assign-edit-layer-note">{note}</p> : null}
        <AssignFlowEdit
          scope={scope}
          code={!changed && code ? code : blocksCode(workoutType, draft)}
          workoutType={workoutType}
          steps={blocksToSteps(draft)}
          blocks={draft}
          onBlocksChange={setDraft}
          pace={pace}
          paceName={paceName}
        />
      </BottomSheet>
      <BottomSheet
        open={confirm}
        onOpenChange={setConfirm}
        size="sm"
        title={t('Discard your changes?')}
        description={t('What you changed in the editor will not be saved')}
        data-testid="assign-edit-discard"
        footer={(
          <>
            <button type="button" className="g-btn g-btn-accent" onClick={() => setConfirm(false)}>{t('Continue editing')}</button>
            <button type="button" className="g-btn g-btn-danger" onClick={() => { setConfirm(false); onCancel(); }} data-testid="assign-edit-discard-leave">{t('Discard changes')}</button>
          </>
        )}
      />
    </>
  );
}
