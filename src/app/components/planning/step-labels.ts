import { t, tk } from '../../i18n/i18n.ts';

// Display labels for step types and duration units. Stored values (warmup, meters, ...) never change;
// only what is shown does. Keys are English source strings (see i18n.ts).

const STEP_TYPE_TITLES: Record<string, string> = {
  warmup: tk('Warmup'),
  run: tk('Run'),
  recover: tk('Recover'),
  recovery: tk('Recovery'),
  rest: tk('Rest'),
  cooldown: tk('Cooldown'),
  repeat: tk('Repeat'),
};

/** "Warmup", "Run", "Cooldown"; an unknown type is shown capitalised, an empty one as "Step". */
export function formatStepTypeTitle(stepType: string | null | undefined): string {
  if (!stepType) return t('Step');
  const key = STEP_TYPE_TITLES[stepType.trim().toLowerCase()];
  return key ? t(key) : stepType[0].toUpperCase() + stepType.slice(1);
}

const UNIT_WORDS: Record<string, string> = {
  seconds: tk('seconds'),
  minutes: tk('minutes'),
  meters: tk('meters'),
  km: tk('km'),
};

/** "seconds", "minutes", "meters", "km"; an unknown unit is shown as stored. */
export function formatUnitWord(unit: string | null | undefined): string {
  const key = UNIT_WORDS[(unit ?? '').trim()];
  return key ? t(key) : (unit ?? '');
}

/** "60 seconds" with the unit translated. */
export function formatValueWithUnit(value: number | string, unit: string): string {
  return `${value} ${formatUnitWord(unit)}`;
}
