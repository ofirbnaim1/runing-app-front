import { useEffect, useState } from 'react';
import { EyeOff, RotateCcw, Eye } from 'lucide-react';
import { BottomSheet } from '../glass';
import { WORKOUT_TYPE_LABELS } from './library-folders';
import { DEFAULT_WORKOUT_TYPE_PREFIX, WORKOUT_TYPE_VALUES, type WorkoutTypeValue } from './workout-code';
import {
  effectivePrefix,
  normalizePrefix,
  settingsFromDraft,
  type PrefixProblem,
  type WorkoutTypeSettings,
} from './workout-type-settings';
import { t } from '../../i18n/i18n.ts';

type TypePrefixesSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: WorkoutTypeSettings;
  onSave: (settings: WorkoutTypeSettings) => void;
};

function problemText(problem: PrefixProblem): string {
  return problem === 'duplicate' ? t('This prefix is used by another type.') : t('Use 2 to 4 letters or digits.');
}

/**
 * The coach's own setup of the workout types: the code prefix of each type (an automatic filter in the
 * Library and the start of every suggested code) and which types are offered. Nothing here is built in for good.
 */
export function TypePrefixesSheet({ open, onOpenChange, settings, onSave }: TypePrefixesSheetProps) {
  const [draft, setDraft] = useState<Partial<Record<WorkoutTypeValue, string>>>({});
  const [hidden, setHidden] = useState<WorkoutTypeValue[]>([]);
  const [errors, setErrors] = useState<Partial<Record<WorkoutTypeValue, PrefixProblem>>>({});

  useEffect(() => {
    if (!open) return;
    const next: Partial<Record<WorkoutTypeValue, string>> = {};
    for (const type of WORKOUT_TYPE_VALUES) next[type] = effectivePrefix(type, settings);
    setDraft(next);
    setHidden(settings.hidden);
    setErrors({});
  }, [open, settings]);

  const save = () => {
    const result = settingsFromDraft(draft, hidden);
    if (!result.settings) {
      setErrors(result.errors);
      return;
    }
    onSave(result.settings);
    onOpenChange(false);
  };

  const footer = (
    <>
      <button type="button" className="g-btn" onClick={() => onOpenChange(false)}>{t('Cancel')}</button>
      <button type="button" className="g-btn g-btn-accent" onClick={save} data-testid="type-prefixes-save">{t('Save')}</button>
    </>
  );

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('Type prefixes')}
      description={t('The prefix starts the code of every workout of that type and filters the Library. Change it, or remove a type you do not use.')}
      size="lg"
      footer={footer}
      data-testid="type-prefixes-sheet"
    >
      <ul className="m-0 flex min-w-0 list-none flex-col gap-2 p-0">
        {WORKOUT_TYPE_VALUES.map((type) => {
          const isHidden = hidden.includes(type);
          const value = draft[type] ?? '';
          const problem = errors[type];
          const changed = normalizePrefix(value) !== DEFAULT_WORKOUT_TYPE_PREFIX[type];
          return (
            <li key={type} className="g-tile flex min-w-0 flex-wrap items-center gap-2 p-2.5" data-type-row={type} data-hidden={isHidden ? 'true' : undefined}>
              <span className={`min-w-0 flex-1 basis-32 break-words font-semibold ${isHidden ? 'g-muted' : ''}`}>{t(WORKOUT_TYPE_LABELS[type])}</span>
              <input
                dir="ltr"
                value={value}
                maxLength={4}
                aria-label={t('Prefix of {type}', { type: t(WORKOUT_TYPE_LABELS[type]) })}
                aria-invalid={problem ? true : undefined}
                onChange={(event) => setDraft({ ...draft, [type]: normalizePrefix(event.target.value) })}
                className="g-input g-num h-11 w-24 text-center text-base uppercase"
                disabled={isHidden}
              />
              <button
                type="button"
                className="g-icon-btn"
                title={t('Restore the built-in prefix')}
                aria-label={t('Restore the built-in prefix of {type}', { type: t(WORKOUT_TYPE_LABELS[type]) })}
                disabled={!changed || isHidden}
                onClick={() => setDraft({ ...draft, [type]: DEFAULT_WORKOUT_TYPE_PREFIX[type] })}
              >
                <RotateCcw aria-hidden="true" />
              </button>
              <button
                type="button"
                className="g-icon-btn"
                title={isHidden ? t('Show this type again') : t('Remove this type from the lists')}
                aria-label={isHidden ? t('Show {type} again', { type: t(WORKOUT_TYPE_LABELS[type]) }) : t('Remove {type} from the lists', { type: t(WORKOUT_TYPE_LABELS[type]) })}
                onClick={() => setHidden(isHidden ? hidden.filter((item) => item !== type) : [...hidden, type])}
              >
                {isHidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
              </button>
              {problem ? <p className="g-small m-0 basis-full text-missed" role="alert">{problemText(problem)}</p> : null}
            </li>
          );
        })}
      </ul>
      <p className="g-small g-muted mt-3 mb-0">{t('Workouts already saved keep their code. A removed type stays on its workouts.')}</p>
    </BottomSheet>
  );
}
