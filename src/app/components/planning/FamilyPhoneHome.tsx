import type { CSSProperties } from 'react';
import { ChevronLeft, Plus } from 'lucide-react';
import { t, tn } from '../../i18n/i18n.ts';
import type { WorkoutTemplate } from '../../api/planning-contracts';
import { typeColor } from '../coach-board/mobile-board';
import { usageLine } from './family-browser-model';
import type { TemplateUse } from './library-families';
import { WORKOUT_TYPE_LABELS } from './library-folders';
import { liveWorkoutCode, type OfferedWorkoutType } from './workout-code';
import { StepsStructureBar, formatWorkoutMeta } from './WorkoutStructureBar';

// Assign step 1 on the phone (mobile spec, screen 1 option B): the last workouts scheduled as a row of cards (one tap
// goes on to the athletes), then the workout types as tiles in the board's type colours, then "Other" to build one.

type Props = {
  recent: ReadonlyArray<WorkoutTemplate>;
  usage: ReadonlyMap<string, TemplateUse>;
  types: ReadonlyArray<{ type: OfferedWorkoutType; families: number }>;
  onPick: (template: WorkoutTemplate) => void;
  onAllRecent: () => void;
  onType: (type: OfferedWorkoutType) => void;
  onBuildNew?: () => void;
};

export function FamilyPhoneHome({ recent, usage, types, onPick, onAllRecent, onType, onBuildNew }: Props) {
  return (
    <div className="g-lfp" data-testid="family-phone-home">
      {recent.length ? (
        <section className="g-lfp-section" aria-label={t('Recent')}>
          <header className="g-lfp-head">
            <h3>{t('Recent')}</h3>
            <button type="button" className="g-lfp-link" onClick={onAllRecent}>{t('All')} <ChevronLeft size={14} aria-hidden /></button>
          </header>
          <div className="g-lfp-recent">
            {recent.map((template) => (
              // The structure bar has its own buttons (tap for a block's details), so the card's tap is a cover button
              // beside it and the bar is inert here.
              <div key={template.templateId} className="g-lfp-card" style={{ '--type': typeColor(template.workoutType) } as CSSProperties}>
                <bdi dir="ltr" className="g-lfp-code">{liveWorkoutCode(template)}</bdi>
                <span className="g-lfp-name">{template.name}</span>
                <div className="g-lfp-bar" aria-hidden {...{ inert: '' }}>
                  <StepsStructureBar steps={template.steps} height={18} />
                </div>
                <span className="g-lfp-meta">{formatWorkoutMeta(template.steps)}</span>
                <span className="g-lfp-meta">{usageLine(usage.get(template.templateId) ?? null).text}</span>
                <button type="button" className="g-lfp-hit" aria-label={`${template.name} · ${liveWorkoutCode(template)}`} onClick={() => onPick(template)} data-testid="family-recent" />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="g-lfp-section" aria-label={t('Workout types')}>
        <header className="g-lfp-head"><h3>{t('Workout types')}</h3></header>
        <div className="g-lfp-types">
          {types.map(({ type, families }) => (
            <button
              key={type}
              type="button"
              className="g-lfp-type"
              style={{ '--type': typeColor(type) } as CSSProperties}
              onClick={() => onType(type)}
              data-testid={`family-type-${type}`}
            >
              <span className="g-lfp-type-dot" aria-hidden />
              <b>{t(WORKOUT_TYPE_LABELS[type])}</b>
              <span className="g-lfp-type-count">{families ? tn(families, '{count} family', '{count} families') : t('Catalog')}</span>
            </button>
          ))}
          {onBuildNew ? (
            <button type="button" className="g-lfp-type is-new" onClick={onBuildNew} data-testid="family-build-new">
              <Plus size={18} aria-hidden />
              <b>{t('Other')}</b>
              <span className="g-lfp-type-count">{t('Build from scratch')}</span>
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}
