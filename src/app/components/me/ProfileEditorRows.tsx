import { useEffect, useState } from 'react';
import { DateInputField } from '../DateRangeFields';
import { GroupedInputRow, GroupedRow, GroupedSection, ToneBadge } from '../glass';
import { t } from '../../i18n/i18n.ts';
import { personalRecordApprovalLabel } from '../../utils/athleteMetrics';
import { heartRateMarks } from '../../utils/editSheets.ts';
import { formatAppDate } from '../../utils/formatters';

// The running and heart-rate editors of the "You" screen, in the grouped-list language. The values, checks
// and saving stay in ProfileEditor; these only lay the fields out.

type PbKey = 'pb5k' | 'pb10k' | 'pb15k' | 'pbHalf' | 'pbMarathon';

export type RunningRowValues = Record<'basePace' | PbKey | `${PbKey}Date`, string>;
export type HeartRowValues = Record<'maxHr' | 'restingHr' | 'lthr', string>;

const PB_ROWS: ReadonlyArray<{ key: PbKey; label: string; placeholder: string; format: string }> = [
  { key: 'pb5k', label: '5K PB', placeholder: '26:32', format: 'Use mm:ss, for example 26:32. Leave empty if unknown.' },
  { key: 'pb10k', label: '10K PB', placeholder: '54:28', format: 'Use mm:ss, for example 54:28. Leave empty if unknown.' },
  { key: 'pb15k', label: '15K PB', placeholder: '1:22:10', format: 'Use h:mm:ss, for example 1:22:10. Leave empty if unknown.' },
  { key: 'pbHalf', label: 'Half Marathon PB', placeholder: '2:05:56', format: 'Use h:mm:ss, for example 2:05:56. Leave empty if unknown.' },
  { key: 'pbMarathon', label: 'Marathon PB', placeholder: '4:30:00', format: 'Use h:mm:ss, for example 4:30:00. Leave empty if unknown.' },
];

const PB_DATE_LABELS: Record<PbKey, string> = {
  pb5k: '5K result date',
  pb10k: '10K result date',
  pb15k: '15K result date',
  pbHalf: 'Half Marathon result date',
  pbMarathon: 'Marathon result date',
};

function ApprovalBadge({ status }: { status?: string | null }) {
  const label = personalRecordApprovalLabel(status);
  if (!label) return null;
  return <ToneBadge tone={status === 'rejected' ? 'missed' : 'neutral'} plain>{label}</ToneBadge>;
}

export type RunningRowsProps = {
  values: RunningRowValues;
  onChange: (key: keyof RunningRowValues, value: string) => void;
  basePaceError?: string;
  personalBestErrors?: Record<string, string>;
  /** "Waiting for your coach: 4:35" under the threshold pace. */
  basePaceNote?: string;
  /** Edits of the threshold pace go to the coach. */
  viaCoach: boolean;
  showDates: boolean;
  statuses?: Partial<Record<PbKey, string | null>>;
  disabled?: boolean;
};

export function RunningRows({ values, onChange, basePaceError, personalBestErrors = {}, basePaceNote, viaCoach, showDates, statuses, disabled }: RunningRowsProps) {
  const [openRow, setOpenRow] = useState<PbKey | null>(null);
  const firstPbError = PB_ROWS.find((row) => personalBestErrors[row.key])?.key ?? null;
  // A failed save opens the first record it complains about.
  useEffect(() => {
    if (firstPbError) setOpenRow(firstPbError);
  }, [firstPbError, personalBestErrors]);

  return (
    <div className="g-glist-stack">
      <GroupedSection title={t('Threshold pace')} note={viaCoach ? t('A change goes to your coach for approval.') : t('The pace you can hold for about 60 minutes at a controlled effort.')} data-testid="me-edit-pace">
        <GroupedInputRow
          label={t('Per kilometre')}
          value={values.basePace}
          onChange={(value) => onChange('basePace', value)}
          placeholder="05:30"
          unit={t('/km')}
          dir="ltr"
          autoComplete="off"
          disabled={disabled}
          note={basePaceNote}
          error={basePaceError}
          data-testid="me-edit-base-pace"
        />
      </GroupedSection>

      <GroupedSection title={t('Personal Bests')} note={t('A record with its date sets your training paces.')} data-testid="me-edit-bests">
        {PB_ROWS.map((row) => {
          const date = values[`${row.key}Date`];
          return (
            <GroupedRow
              key={row.key}
              label={t(row.label)}
              badge={<ApprovalBadge status={statuses?.[row.key]} />}
              value={values[row.key] ? <bdi dir="ltr">{values[row.key]}</bdi> : ''}
              placeholder={t('Add')}
              hint={showDates && date ? formatAppDate(date) : undefined}
              error={personalBestErrors[row.key]}
              open={openRow === row.key}
              onToggle={() => setOpenRow((current) => (current === row.key ? null : row.key))}
              data-testid={`me-edit-${row.key}`}
            >
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="g-label">{t('Time')}</span>
                <input
                  className="g-glist-input g-glist-input-wide"
                  dir="ltr"
                  autoComplete="off"
                  value={values[row.key]}
                  placeholder={row.placeholder}
                  disabled={disabled}
                  aria-invalid={personalBestErrors[row.key] ? true : undefined}
                  onChange={(event) => onChange(row.key, event.target.value)}
                />
                <span className="g-small g-muted">{t(row.format)}</span>
              </label>
              {showDates ? (
                <DateInputField label={t(PB_DATE_LABELS[row.key])} value={date} onChange={(value) => onChange(`${row.key}Date`, value)} />
              ) : null}
            </GroupedRow>
          );
        })}
      </GroupedSection>
    </div>
  );
}

export type HeartRowsProps = {
  values: HeartRowValues;
  onChange: (key: keyof HeartRowValues, value: string) => void;
  /** Resting HR and LTHR (servers from D5 on); otherwise only max HR. */
  full: boolean;
  errors?: Partial<Record<keyof HeartRowValues, string>>;
  notes?: Partial<Record<keyof HeartRowValues, string>>;
  viaCoach: boolean;
  disabled?: boolean;
};

const HEART_ROWS: ReadonlyArray<{ key: keyof HeartRowValues; label: string; placeholder: string; fullOnly: boolean }> = [
  { key: 'maxHr', label: 'Max HR', placeholder: '188', fullOnly: false },
  { key: 'restingHr', label: 'Resting HR', placeholder: '50', fullOnly: true },
  { key: 'lthr', label: 'LTHR', placeholder: '170', fullOnly: true },
];

const MARK_LABELS: Record<keyof HeartRowValues, string> = { restingHr: 'Resting HR (short)', lthr: 'LTHR (short)', maxHr: 'Max HR (short)' };

export function HeartRows({ values, onChange, full, errors = {}, notes = {}, viaCoach, disabled }: HeartRowsProps) {
  const { marks, ordered } = heartRateMarks(values);
  const hasErrors = Object.values(errors).some(Boolean);
  return (
    <div className="g-glist-stack">
      <GroupedSection
        note={full ? t('Resting HR 25–120, LTHR 80–230.') : undefined}
        data-testid="me-edit-heart"
      >
        {HEART_ROWS.filter((row) => full || !row.fullOnly).map((row) => (
          <GroupedInputRow
            key={row.key}
            label={t(row.label)}
            value={values[row.key]}
            onChange={(value) => onChange(row.key, value.replace(/\D/g, '').slice(0, 3))}
            placeholder={row.placeholder}
            unit={t('bpm')}
            inputMode="numeric"
            dir="ltr"
            autoComplete="off"
            disabled={disabled}
            note={notes[row.key]}
            error={errors[row.key]}
            data-testid={`me-edit-${row.key}`}
          />
        ))}
      </GroupedSection>

      {full && marks.length >= 2 ? (
        <div className="flex min-w-0 flex-col gap-2" data-testid="me-edit-hr-scale">
          <div className="g-hr-scale" aria-hidden="true">
            <div className="g-hr-scale-rail" />
            {marks.map((mark, index) => (
              <div key={mark.key} className="g-hr-scale-mark" data-up={index % 2 === 1 ? '' : undefined} style={{ insetInlineStart: `${mark.percent}%` }}>
                <span><bdi dir="ltr" className="g-num">{mark.bpm}</bdi> · {t(MARK_LABELS[mark.key])}</span>
              </div>
            ))}
          </div>
          {!hasErrors ? (
            <p className="g-glist-note" data-tone={ordered ? undefined : 'warn'} style={ordered ? undefined : { color: 'var(--g-warning)' }}>
              {ordered ? t('The order is right: resting, then threshold, then max.') : t('Resting HR has to be below LTHR, and LTHR below max HR.')}
            </p>
          ) : null}
        </div>
      ) : null}

      {viaCoach ? <p className="g-glist-note">{t('A change goes to your coach for approval.')}</p> : null}
    </div>
  );
}
