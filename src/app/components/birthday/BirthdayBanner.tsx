import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import { getAthleteBirthday, thankBirthday } from '../../api/runcompare';
import type { AthleteBirthdayDto } from '../../api/contracts';
import { t, tn } from '../../i18n/i18n.ts';
import { confettiPieces } from '../home/new-record.ts';
import { defaultBirthdayGreeting, shortDate, withClosed } from './birthday.ts';

const CLOSED_KEY = 'rc.birthday.closed';
const CONFETTI_KEY = 'rc.birthday.confetti';

function readList(key: string): string[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function addToList(key: string, date: string) {
  try {
    window.localStorage.setItem(key, JSON.stringify(withClosed(readList(key), date)));
  } catch { /* It may show once more on this device. */ }
}

/**
 * The athlete's birthday on Home: the coach's greeting (or the default line) in the coach's voice, the last
 * year's km and records, "Thank you!" (one push to the coach) and ✕ for the rest of the day. Confetti falls once
 * per device on the day.
 */
export function BirthdayBanner() {
  const [birthday, setBirthday] = useState<AthleteBirthdayDto | null>(null);
  const [confetti, setConfetti] = useState(false);
  const [thanking, setThanking] = useState(false);
  const pieces = useMemo(() => confettiPieces(28), []);

  useEffect(() => {
    let cancelled = false;
    getAthleteBirthday()
      .then((next) => {
        if (cancelled || !next.isBirthday || readList(CLOSED_KEY).includes(next.date)) return;
        setBirthday(next);
        if (!readList(CONFETTI_KEY).includes(next.date)) {
          setConfetti(true);
          addToList(CONFETTI_KEY, next.date);
        }
      })
      .catch(() => { /* No banner: Home stays as it is. */ });
    return () => { cancelled = true; };
  }, []);

  if (!birthday) return null;
  const greeting = birthday.greeting.trim() || defaultBirthdayGreeting();
  const km = Math.round(birthday.yearKm);

  const thank = async () => {
    setThanking(true);
    try {
      setBirthday(await thankBirthday());
    } catch { /* The button stays; they can press again. */ } finally {
      setThanking(false);
    }
  };

  return (
    <section className="g-bday" aria-label={t('Birthday')} data-testid="birthday-banner">
      {confetti ? (
        <div className="g-record-confetti" aria-hidden="true">
          {pieces.map((piece, index) => (
            <i
              key={index}
              className={piece.round ? 'is-round' : undefined}
              style={{
                insetInlineStart: `${piece.left}%`,
                background: piece.color,
                animationDelay: `${piece.delay}s`,
                animationDuration: `${piece.duration}s`,
                '--drift': `${piece.drift}px`,
                '--spin': `${piece.spin}deg`,
              } as CSSProperties}
            />
          ))}
        </div>
      ) : null}
      <button
        type="button"
        className="g-icon-btn g-bday-close"
        aria-label={t('Close')}
        onClick={() => { addToList(CLOSED_KEY, birthday.date); setBirthday(null); }}
      >
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
      <span className="g-bday-cake" aria-hidden="true">🎂</span>
      <span className="g-bday-tag">{t('{date} · your day', { date: shortDate(birthday.date) })}</span>
      <h2 className="g-bday-title">{t('Happy birthday, {name}!', { name: birthday.firstName })}</h2>
      <p className="g-bday-text">{greeting}</p>
      {birthday.coachName ? <p className="g-bday-sign">{birthday.coachName}</p> : null}
      {km > 0 || birthday.prCount > 0 ? (
        <div className="g-bday-stats">
          {km > 0 ? <span className="g-bday-stat g-num">{t('{km} km in the last year', { km })}</span> : null}
          {birthday.prCount > 0 ? (
            <span className="g-bday-stat g-num">{tn(birthday.prCount, '{count} personal record', '{count} personal records')}</span>
          ) : null}
        </div>
      ) : null}
      {birthday.thanked ? (
        <p className="g-bday-thanked" data-testid="birthday-thanked">{t('Your thanks reached me ❤')}</p>
      ) : (
        <button type="button" className="g-bday-thanks" onClick={() => void thank()} disabled={thanking} data-testid="birthday-thanks">
          {t('Thank you! ❤')}
        </button>
      )}
    </section>
  );
}
