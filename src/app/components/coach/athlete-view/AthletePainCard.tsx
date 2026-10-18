import { AlertTriangle, ChevronLeft } from 'lucide-react';
import type { AthleteFeedbackDto } from '../../../api/contracts';
import { t } from '../../../i18n/i18n.ts';
import { formatMonthDay } from '../../../utils/coachGlass';
import { BodyMap } from '../../body/BodyMap';
import { PainPointChips } from '../../body/PainPointChips';
import { CardHeaderAction, GlassCard } from '../../glass';

export type PainReport = { id: string; date: string; title: string; athleteFeedback?: AthleteFeedbackDto | null };

/**
 * Coach view of the athlete board: the pain the athlete reported lately, on top of the page, with the body map.
 * The newest report shows the map; older ones in the window stay one line each. Renders nothing without reports.
 */
export function AthletePainCard<T extends PainReport>({ reports, onOpen }: { reports: readonly T[]; onOpen: (report: T) => void }) {
  if (!reports.length) return null;
  const [latest, ...older] = reports;
  const feedback = latest.athleteFeedback!;
  return (
    <GlassCard as="section" id="athlete-pain" aria-labelledby="athlete-pain-heading" className="flex min-w-0 scroll-mt-24 flex-col gap-3 border-missed/40" data-testid="athlete-pain-card">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="g-label m-0 inline-flex items-center gap-1.5 text-missed" id="athlete-pain-heading">
            <AlertTriangle aria-hidden="true" className="h-4 w-4" />
            {t('Reported pain')}
          </h2>
          <p className="g-small g-muted m-0 break-words">{formatMonthDay(latest.date)} · {latest.title}</p>
        </div>
        <CardHeaderAction className="-mt-2.5 self-start" onClick={() => onOpen(latest)}>{t('Workout details')}</CardHeaderAction>
      </div>
      {feedback.painPoints?.length ? (
        <div className="flex min-w-0 flex-col items-center gap-2 sm:flex-row sm:items-start">
          <BodyMap points={feedback.painPoints} size="sm" />
          <PainPointChips points={feedback.painPoints} className="sm:pt-2" />
        </div>
      ) : null}
      {feedback.painNote ? (
        <p className="g-body m-0 whitespace-pre-wrap break-words"><span className="font-semibold text-missed">{t('Pain:')}</span> {feedback.painNote}</p>
      ) : null}
      {older.length ? (
        <ul className="m-0 flex list-none flex-col border-t border-g-hair p-0 pt-1">
          {older.map((report) => (
            <li key={report.id}>
              <button type="button" className="flex min-h-11 w-full min-w-0 items-center gap-2 border-0 bg-transparent p-0 text-start" onClick={() => onOpen(report)}>
                <span className="g-small g-muted shrink-0">{formatMonthDay(report.date)}</span>
                <span className="g-small min-w-0 flex-1 truncate">{report.athleteFeedback?.painNote || report.title}</span>
                <ChevronLeft aria-hidden="true" className="h-4 w-4 shrink-0 text-g-muted" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </GlassCard>
  );
}
