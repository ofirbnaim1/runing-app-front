// Time in easy / moderate / hard heart-rate zones over the chosen period, against the 80/20 guideline.
import { t, ltr, tk } from '../../i18n/i18n';
import { EASY_GOOD_PERCENT, EASY_TARGET_PERCENT, buildIntensity, type PeriodWindow, type ProgressRun } from '../../utils/progressPeriods';
import { byGender, currentPeriodName } from '../../utils/progressText';
import { INTENSITY_COLORS, IntensityBar } from './ProgressCharts';
import { ProgressCard, ProgressLead, ProgressNote } from './ProgressCardParts';

export function IntensityCard({ runs, window, gender }: { runs: ReadonlyArray<ProgressRun>; window: PeriodWindow; gender: unknown }) {
  const split = buildIntensity(runs, window.start, window.today);
  const question = byGender(gender, {
    male: tk('Am I training right? (male)'),
    female: tk('Am I training right? (female)'),
    neutral: tk('Am I training right?'),
  });
  const sub = `${t('Easy = zones 1–2 · moderate = 3 · hard = 4–5')} · ${currentPeriodName(window)}`;

  if (!split) {
    return (
      <ProgressCard question={question} title={t('Intensity split')} sub={sub} testId="progress-intensity">
        <ProgressNote>{t('No heart-rate zone data for this period yet.')}</ProgressNote>
      </ProgressCard>
    );
  }

  const parts = [
    { key: 'easy', value: split.easy, label: t('Easy'), color: INTENSITY_COLORS.easy },
    { key: 'moderate', value: split.moderate, label: t('Moderate'), color: INTENSITY_COLORS.moderate },
    { key: 'hard', value: split.hard, label: t('Hard'), color: INTENSITY_COLORS.hard },
  ];
  const good = split.easy >= EASY_GOOD_PERCENT;

  return (
    <ProgressCard question={question} title={t('Intensity split')} sub={sub} testId="progress-intensity">
      <IntensityBar
        easy={split.easy}
        moderate={split.moderate}
        hard={split.hard}
        target={EASY_TARGET_PERCENT}
        targetLabel={t('Target {percent}%', { percent: EASY_TARGET_PERCENT })}
      />
      <dl className="m-0 grid grid-cols-3 gap-2">
        {parts.map((part) => (
          <div key={part.key} className="flex min-w-0 flex-col-reverse" data-testid={`progress-intensity-${part.key}`}>
            <dt className="inline-flex items-center gap-1.5 text-[14px] text-g-muted lg:text-[15px]">
              <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: part.color }} />
              {part.label}
            </dt>
            <dd className="g-num m-0 text-[20px] font-semibold text-g-text lg:text-[22px]">{ltr(`${part.value}%`)}</dd>
          </div>
        ))}
      </dl>
      <ProgressLead>
        {good ? (
          <>
            <b>{t('Good split.')}</b> {t('Most of the time easy, the hard kept for quality sessions.')}
          </>
        ) : (
          <>
            <b>{t('A little too much moderate and hard.')}</b> {t('Run the easy runs slower.')}
          </>
        )}
      </ProgressLead>
    </ProgressCard>
  );
}
