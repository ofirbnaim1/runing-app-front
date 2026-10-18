import { useId } from 'react';
import { SegmentedControl } from '../glass';
import type { Gender } from '../../api/contracts';
import { t } from '../../i18n/i18n.ts';

type GenderFieldProps = {
  value: Gender;
  onChange: (value: Gender) => void;
  disabled?: boolean;
};

/**
 * Optional gender choice. It only decides how the app words things to the person ("אני כרץ" / "אני כרצה"),
 * so "prefer not to say" is a normal answer and the field is never required.
 */
export function GenderField({ value, onChange, disabled = false }: GenderFieldProps) {
  const uid = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5" aria-disabled={disabled || undefined}>
      <span id={`${uid}-label`} className="g-label">{t('Gender')}</span>
      <SegmentedControl<Gender>
        ariaLabel={t('Gender')}
        value={value}
        onChange={(next) => { if (!disabled) onChange(next); }}
        options={[
          { value: 'male', label: t('Man'), disabled },
          { value: 'female', label: t('Woman'), disabled },
          { value: '', label: t('Prefer not to say'), disabled },
        ]}
        className="g-seg-fill"
      />
      <p className="g-small g-muted m-0">{t('Only used to word the app for you. You can skip it.')}</p>
    </div>
  );
}
