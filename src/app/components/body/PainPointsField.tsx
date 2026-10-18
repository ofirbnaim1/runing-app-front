// S10-03: the athlete's "where does it hurt" control: body map, chips with an optional intensity,
// and the standard dropdown as a precise fallback on small screens. Max 5 areas.
import { X } from 'lucide-react';
import type { AthletePainPointDto } from '../../api/contracts';
import { t } from '../../i18n/i18n.ts';
import {
  ALL_REGION_CODES,
  FRONT_REGION_CODES,
  PAIN_LEVELS,
  PAIN_POINTS_MAX,
  canAddPainPoint,
  levelLabel,
  regionLabel,
  setPainLevel,
  togglePainPoint,
} from '../../utils/bodyMap.ts';
import { AppSelect, type AppSelectOption } from '../ui/app-select';
import { BodyMap } from './BodyMap';

export type PainPointsFieldProps = {
  points: readonly AthletePainPointDto[];
  onChange: (points: AthletePainPointDto[]) => void;
  disabled?: boolean;
};

function buildAreaOptions(points: readonly AthletePainPointDto[]): AppSelectOption[] {
  const taken = new Set(points.map((point) => point.region));
  const frontCodes = new Set<string>(FRONT_REGION_CODES);
  return ALL_REGION_CODES.filter((code) => !taken.has(code)).map((code) => ({
    value: code,
    label: regionLabel(code),
    group: frontCodes.has(code) ? t('Front view') : t('Back view'),
  }));
}

export function buildLevelOptions(): AppSelectOption[] {
  return [
    { value: '', label: t('Not set') },
    ...PAIN_LEVELS.map((level) => ({ value: String(level), label: levelLabel(level) })),
  ];
}

export function PainPointsField({ points, onChange, disabled = false }: PainPointsFieldProps) {
  const canAdd = canAddPainPoint(points);

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="pain-points-field">
      <div className="flex flex-col gap-1">
        <span className="g-field-label">{t('Tap the area that hurts')}</span>
        <span className="g-small g-muted">{t('Up to {max} areas. Left and right are your own side.', { max: PAIN_POINTS_MAX })}</span>
      </div>

      <BodyMap
        points={points}
        disabled={disabled}
        onToggle={(region) => onChange(togglePainPoint(points, region))}
      />

      {points.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label={t('Marked areas')} data-testid="pain-point-chips">
          {points.map((point) => (
            <li key={point.region} className="g-tile flex min-w-0 flex-col gap-2 p-2.5">
              <span className="g-chip is-on h-9 max-w-full cursor-default self-start px-3.5 text-sm" data-testid="pain-point-chip">
                <span className="min-w-0 break-words">{regionLabel(point.region)}</span>
              </span>
              <div className="flex min-w-0 items-center gap-2">
                <AppSelect
                  className="min-w-0 flex-1"
                  aria-label={t('Intensity of {area}', { area: regionLabel(point.region) })}
                  placeholder={t('Intensity')}
                  value={point.level ? String(point.level) : ''}
                  options={buildLevelOptions()}
                  disabled={disabled}
                  onChange={(value) => onChange(setPainLevel(points, point.region, value ? Number(value) : null))}
                />
                <button
                  type="button"
                  className="g-btn g-btn-sm h-11 w-11 shrink-0 justify-center px-0"
                  aria-label={t('Remove {area}', { area: regionLabel(point.region) })}
                  disabled={disabled}
                  onClick={() => onChange(togglePainPoint(points, point.region))}
                >
                  <X aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {canAdd ? (
        <AppSelect
          aria-label={t('Choose an area')}
          placeholder={t('Or choose from the list')}
          value=""
          options={buildAreaOptions(points)}
          disabled={disabled}
          searchable
          onChange={(value) => value && onChange(togglePainPoint(points, value))}
        />
      ) : (
        <p role="status" className="g-small m-0 text-g-text-2" data-testid="pain-points-max">
          {t('You marked the maximum of {max} areas. Remove one to add another.', { max: PAIN_POINTS_MAX })}
        </p>
      )}
    </div>
  );
}
