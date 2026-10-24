import { ChevronDown } from 'lucide-react';
import type { WorkoutTemplateCoachTip } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';

// Coach-only professional tips on a library workout (volume caps, rest ratios, level). Shown in the
// Library preview and the library editor; the server never copies them to an athlete's workout.

function TipDot({ warn }: { warn?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`mt-[0.45em] h-1.5 w-1.5 shrink-0 rounded-full ${warn ? 'bg-partial' : 'bg-g-accent/40'}`}
    />
  );
}

function visibleTips(tips: ReadonlyArray<WorkoutTemplateCoachTip> | undefined) {
  return (tips ?? []).filter((tip) => tip.title.trim() || tip.body.trim());
}

/** Compact list for the hover card and the touch sheet: title and the start of each tip. */
export function CoachTipsPreview({ tips }: { tips?: ReadonlyArray<WorkoutTemplateCoachTip> }) {
  const items = visibleTips(tips);
  if (items.length === 0) return null;
  return (
    <section className="g-tile flex min-w-0 flex-col gap-1.5 px-3 py-2.5" aria-label={t('Professional tips')} data-testid="template-coach-tips">
      <span className="g-label">{t('Professional tips')}</span>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {items.map((tip, index) => (
          <li key={index} className="flex min-w-0 items-start gap-2" data-warn={tip.warn ? 'true' : undefined}>
            <TipDot warn={tip.warn} />
            <span className="g-small min-w-0 break-words">
              {tip.title ? <span className="font-semibold text-g-text">{tip.title}</span> : null}
              {tip.title && tip.body ? ' · ' : null}
              {tip.body ? <span className="g-muted line-clamp-2">{tip.body}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Read-only grouped rows for the library editor; each row opens in place to the full tip. */
export function CoachTipsPanel({ tips }: { tips?: ReadonlyArray<WorkoutTemplateCoachTip> }) {
  const items = visibleTips(tips);
  if (items.length === 0) return null;
  return (
    <section className="flex min-w-0 flex-col gap-1.5" aria-label={t('Professional tips')} data-testid="builder-coach-tips">
      <span className="g-field-label">
        {t('Professional tips')} <span className="g-muted g-num">· {items.length}</span>
      </span>
      <div className="g-tile flex min-w-0 flex-col divide-y divide-g-hair overflow-hidden">
        {items.map((tip, index) => (
          <details key={index} className="group min-w-0" data-warn={tip.warn ? 'true' : undefined}>
            <summary className="flex min-h-11 cursor-pointer list-none items-start gap-2 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
              <TipDot warn={tip.warn} />
              <span className="min-w-0 flex-1 break-words text-sm font-medium text-g-text">{tip.title || tip.body}</span>
              <ChevronDown aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-g-muted transition-transform group-open:rotate-180" />
            </summary>
            {tip.title && tip.body ? (
              <p className="g-small g-sub m-0 whitespace-pre-line break-words px-3 pb-3 ps-[1.625rem]">{tip.body}</p>
            ) : null}
          </details>
        ))}
      </div>
      <span className="g-small g-muted">{t('Only coaches see these tips.')}</span>
    </section>
  );
}
