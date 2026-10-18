import { useState } from 'react';
import { t } from '../../../i18n/i18n.ts';
import { GlassCard } from '../../glass';
import {
  formatClock,
  formatPaceClock,
  paceKmToMile,
  paceToSpeedKmh,
  parseClock,
  parseSpeed,
  speedKmhToPace,
  timesAtPace,
} from '../../../utils/raceCalculator.ts';
import { Field, Num } from './shared';

/** Pace <-> speed converter with finish times at the chosen pace. */
export function ConvertTab() {
  const [paceText, setPaceText] = useState('5:00');
  const [speedText, setSpeedText] = useState('12.00');
  const pace = parseClock(paceText);
  const speed = parseSpeed(speedText);

  const onPaceChange = (value: string) => {
    setPaceText(value);
    const seconds = parseClock(value);
    if (seconds) setSpeedText(paceToSpeedKmh(seconds).toFixed(2));
  };
  const onSpeedChange = (value: string) => {
    setSpeedText(value);
    const parsed = parseSpeed(value);
    if (parsed) setPaceText(formatPaceClock(Math.round(speedKmhToPace(parsed))));
  };

  return (
    <GlassCard as="section" aria-labelledby="rc-convert" className="flex min-w-0 flex-col gap-4">
      <h2 className="g-h3 m-0" id="rc-convert">{t('Pace, speed and time')}</h2>
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <Field id="conv-pace" label={t('Pace (min/km)')}>
          <input id="conv-pace" dir="ltr" inputMode="numeric" value={paceText} aria-invalid={paceText.trim() !== '' && !pace} onChange={(event) => onPaceChange(event.target.value)} />
        </Field>
        <Field id="conv-speed" label={t('Speed (km/h)')}>
          <input id="conv-speed" dir="ltr" inputMode="decimal" value={speedText} aria-invalid={speedText.trim() !== '' && !speed} onChange={(event) => onSpeedChange(event.target.value)} />
        </Field>
      </div>
      {pace ? (
        <div className="flex min-w-0 flex-col gap-3">
          <p className="g-small g-sub m-0">
            <Num>{formatPaceClock(pace)}</Num> {t('/km')} · <Num>{paceToSpeedKmh(pace).toFixed(2)}</Num> {t('km/h')} · <Num>{formatPaceClock(Math.round(paceKmToMile(pace)))}</Num> {t('/mile')}
          </p>
          <ul className="m-0 grid min-w-0 list-none grid-cols-2 gap-2 p-0 sm:grid-cols-5" aria-label={t('Finish times at this pace')}>
            {timesAtPace(pace).map((row) => (
              <li key={row.key} className="g-tile flex min-w-0 flex-col gap-0.5 p-3">
                <span className="g-small g-muted">{t(row.label)}</span>
                <Num className="g-mid">{formatClock(row.seconds)}</Num>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </GlassCard>
  );
}
