import { useState } from 'react';
import type { SeasonPlan, SeasonWeek, SeasonWeekProgress } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { kmText, LADDER_STEPS, ladderStepText, minutesText, parseKm, SESSION_COUNTS } from '../../../utils/seasonPlan.ts';
import { ChoiceChips, GroupedInputRow, GroupedRow, GroupedSection } from '../../glass';
import { Check, X } from 'lucide-react';

/** One week of a ladder plan, in minutes. A repeated week keeps the step, and every week after it moves on by one. */
export function LadderWeekEditor({ plan, week, onChange }: { plan: SeasonPlan; week: SeasonWeek; onChange: (week: SeasonWeek) => void }) {
  const [openRow, setOpenRow] = useState('');
  const [minutes, setMinutes] = useState(kmText(week.weekMinutes));
  const [nonStop, setNonStop] = useState(kmText(week.continuousMinutes));
  const previous = plan.weeks.find((item) => item.number === week.number - 1);
  const toggle = (row: string) => setOpenRow((current) => (current === row ? '' : row));
  const yesNo = [{ value: 'yes', label: t('Yes') }, { value: 'no', label: t('No') }];
  const steps = LADDER_STEPS.map((row) => ({ value: String(row.step), label: t('Step {number}', { number: row.step }) }));
  const sessions = SESSION_COUNTS.map((count) => ({ value: String(count), label: String(count) }));

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="season-week-editor">
      <GroupedSection
        note={previous?.weekMinutes != null
          ? t('Previous week: {minutes}, non-stop {nonstop}', { minutes: minutesText(previous.weekMinutes), nonstop: minutesText(previous.continuousMinutes) })
          : undefined}
      >
        <GroupedInputRow
          label={t('Minutes a week')}
          value={minutes}
          inputMode="decimal"
          unit={t('Minutes')}
          onChange={(value) => { setMinutes(value); onChange({ ...week, weekMinutes: parseKm(value) }); }}
          data-testid="season-week-minutes"
        />
        <GroupedInputRow
          label={t('Longest non-stop run')}
          value={nonStop}
          inputMode="decimal"
          unit={t('Minutes')}
          onChange={(value) => { setNonStop(value); onChange({ ...week, continuousMinutes: parseKm(value) }); }}
        />
      </GroupedSection>

      <GroupedSection>
        {week.phase === 'ladder' ? (
          <GroupedRow
            label={t('Ladder step')}
            value={week.ladderStep != null ? t('Step {number}', { number: week.ladderStep }) : null}
            hint={week.ladderStep != null ? ladderStepText(week.ladderStep) : undefined}
            placeholder={t('Not chosen')}
            open={openRow === 'step'}
            onToggle={() => toggle('step')}
            data-testid="season-week-step"
          >
            <ChoiceChips ariaLabel={t('Ladder step')} options={steps} value={week.ladderStep != null ? String(week.ladderStep) : ''} onChange={(value) => onChange({ ...week, ladderStep: Number(value) })} />
          </GroupedRow>
        ) : null}
        <GroupedRow label={t('Sessions a week')} value={<bdi dir="ltr">{week.sessions ?? 3}</bdi>} open={openRow === 'sessions'} onToggle={() => toggle('sessions')}>
          <ChoiceChips ariaLabel={t('Sessions a week')} options={sessions} value={String(week.sessions ?? 3)} onChange={(value) => onChange({ ...week, sessions: Number(value) })} />
        </GroupedRow>
        {week.number > 1 ? (
          <GroupedRow
            label={t('Repeat the week')}
            value={week.repeat ? t('Yes') : t('No')}
            note={t('A week that is repeated does not count as "not done". All the weeks after it move by a week.')}
            open={openRow === 'repeat'}
            onToggle={() => toggle('repeat')}
            data-testid="season-week-repeat"
          >
            <ChoiceChips ariaLabel={t('Repeat the week')} options={yesNo} value={week.repeat ? 'yes' : 'no'} onChange={(value) => onChange({ ...week, repeat: value === 'yes' })} />
          </GroupedRow>
        ) : null}
        <GroupedInputRow
          label={t('Note')}
          value={week.note ?? ''}
          maxLength={500}
          className="g-season-note"
          onChange={(value) => onChange({ ...week, note: value || null })}
        />
      </GroupedSection>
    </div>
  );
}

function Mark({ met }: { met: boolean | null | undefined }) {
  if (met == null) return null;
  const Icon = met ? Check : X;
  return <Icon role="img" aria-label={met ? t('Goal met') : t('Goal not met')} className={`inline h-4 w-4 ${met ? 'g-tone-good' : 'g-tone-bad'}`} />;
}

/** A ladder week that is over: minutes and sessions, planned against run. */
export function LadderWeekDetail({ week, progress }: { week: SeasonWeek; progress: SeasonWeekProgress }) {
  const minutes = (value: number | null | undefined) => (value == null ? <span className="g-muted">—</span> : <bdi dir="ltr" className="g-num">{minutesText(value)}</bdi>);
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="season-week-detail">
      <div className="g-table-scroll">
        <table className="g-table">
          <thead>
            <tr>
              <th aria-label={t('Week')} />
              <th>{t('Season plan column')}</th>
              <th>{t('Done')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t('Time')}</td>
              <td>{minutes(week.weekMinutes)}</td>
              <td><span className="inline-flex items-center gap-1.5">{minutes(progress.doneMinutes)}<Mark met={progress.repeated ? null : progress.volumeMet} /></span></td>
            </tr>
            <tr>
              <td>{t('Sessions')}</td>
              <td><bdi dir="ltr" className="g-num">{progress.sessionsPlanned ?? week.sessions ?? '—'}</bdi></td>
              <td><span className="inline-flex items-center gap-1.5"><bdi dir="ltr" className="g-num">{progress.sessionsDone ?? 0}</bdi><Mark met={progress.repeated ? null : progress.sessionsMet} /></span></td>
            </tr>
          </tbody>
        </table>
      </div>
      {week.ladderStep != null ? <p className="g-small m-0">{t('Step {step}: {text}', { step: week.ladderStep, text: ladderStepText(week.ladderStep) })}</p> : null}
      {progress.repeated ? <p className="g-small g-muted m-0">{t('The next week repeats this one, so it is not judged.')}</p> : null}
    </div>
  );
}
