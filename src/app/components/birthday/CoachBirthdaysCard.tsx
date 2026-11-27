import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { getCoachBirthdays, saveBirthdayGreeting } from '../../api/coach';
import type { CoachBirthdaysDto, CoachBirthdayTodayDto } from '../../api/contracts';
import { BottomSheet } from '../glass';
import { useIsDesktopDialog } from '../ui/bottom-sheet';
import { t } from '../../i18n/i18n.ts';
import { greetingChips, upcomingLabel, whatsAppLink } from './birthday.ts';

/** Israel time is past 08:00, so a saved greeting goes out at once (the server decides; this only picks the hint). */
function pastMorningPush(now = new Date()): boolean {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jerusalem' }).format(now));
  return hour >= 8;
}

/**
 * Coach Home: "Today's birthdays" with age, a greeting per athlete (push at 08:00 or at once after it, plus
 * WhatsApp when the profile has a phone) and the coming week's birthdays. Hidden when there are none.
 * "?birthday=<athleteId>" (the 07:30 push) opens that athlete's greeting; "?birthday=today" opens the first.
 */
export function CoachBirthdaysCard() {
  const [data, setData] = useState<CoachBirthdaysDto | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const wanted = searchParams.get('birthday');

  useEffect(() => {
    let cancelled = false;
    getCoachBirthdays()
      .then((next) => { if (!cancelled) setData(next); })
      .catch(() => { /* No card: Home stays as it is. */ });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!data || !wanted) return;
    const target = wanted === 'today' ? data.today[0] : data.today.find((item) => item.athleteId === wanted);
    if (target) setOpenId(target.athleteId);
    const next = new URLSearchParams(searchParams);
    next.delete('birthday');
    setSearchParams(next, { replace: true });
  }, [data, wanted, searchParams, setSearchParams]);

  if (!data || (data.today.length === 0 && data.upcoming.length === 0)) return null;
  const open = data.today.find((item) => item.athleteId === openId) ?? null;

  return (
    <section className="g-bday-coach" aria-label={t("Today's birthdays")} data-testid="coach-birthdays-card">
      {data.today.length > 0 ? (
        <>
          <h2 className="g-bday-coach-title"><span aria-hidden="true">🎂</span>{t("Today's birthdays")}</h2>
          <ul className="g-bday-coach-list">
            {data.today.map((item) => (
              <li key={item.athleteId} className="g-bday-coach-row">
                <span className="g-bday-avatar" aria-hidden="true">{item.firstName.trim().charAt(0) || '🎂'}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="g-bday-coach-name">{item.name}</span>
                  <span className="g-bday-coach-meta g-num">
                    {t('Age {age}', { age: item.age })}
                    {item.thanked ? <span className="g-bday-coach-thanks"> · {t('Thanks received ❤')}</span> : null}
                  </span>
                </span>
                {item.greetingSent ? (
                  <button type="button" className="g-bday-sent" onClick={() => setOpenId(item.athleteId)}>{t('✓ Greeting sent')}</button>
                ) : (
                  <button type="button" className="g-bday-write" onClick={() => setOpenId(item.athleteId)} data-testid="birthday-write">
                    {item.greeting ? t('Edit the greeting') : t('Write a greeting')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {data.upcoming.length > 0 ? (
        <p className="g-bday-coach-upcoming" data-testid="birthday-upcoming">
          {data.today.length === 0 ? <span aria-hidden="true">🎂 </span> : null}
          {t('In the coming week: {list}', { list: data.upcoming.map(upcomingLabel).join(' · ') })}
        </p>
      ) : null}
      <BirthdayGreetingSheet
        athlete={open}
        onClose={() => setOpenId(null)}
        onSaved={(next) => { setData(next); setOpenId(null); }}
      />
    </section>
  );
}

function BirthdayGreetingSheet({ athlete, onClose, onSaved }: {
  athlete: CoachBirthdayTodayDto | null;
  onClose: () => void;
  onSaved: (data: CoachBirthdaysDto) => void;
}) {
  const desktop = useIsDesktopDialog();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const athleteId = athlete?.athleteId;

  useEffect(() => {
    setText(athlete?.greeting ?? '');
    setFailed(false);
    // Only when another athlete opens: typing must not reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [athleteId]);

  const chips = athlete ? greetingChips(athlete.firstName) : [];
  const wa = athlete && text.trim() ? whatsAppLink(athlete.phone, text.trim()) : null;
  const hasPhone = Boolean(athlete && whatsAppLink(athlete.phone, 'x'));
  const textarea = useRef<HTMLTextAreaElement | null>(null);

  const send = async () => {
    if (!athlete || !text.trim()) return;
    setSaving(true);
    setFailed(false);
    try {
      onSaved(await saveBirthdayGreeting(athlete.athleteEmail, text.trim()));
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={athlete !== null}
      onOpenChange={(next) => { if (!next) onClose(); }}
      title={athlete ? t('Greeting for {name}', { name: athlete.firstName }) : ''}
      description={athlete ? (pastMorningPush()
        ? t('Reaches {name} right away as a push and in the banner on Home', { name: athlete.firstName })
        : t('Shows in the 08:00 push and in the banner on Home')) : undefined}
      side={desktop}
      dismissible={!saving}
      footer={(
        <>
          {hasPhone ? (
            <a
              className="g-btn"
              href={wa ?? undefined}
              aria-disabled={!wa}
              target="_blank"
              rel="noreferrer"
              onClick={(event) => { if (!wa) event.preventDefault(); }}
              data-testid="birthday-whatsapp"
            >
              {t('WhatsApp')}
            </a>
          ) : null}
          <button type="button" className="g-btn g-btn-accent" onClick={() => void send()} disabled={saving || !text.trim()} data-testid="birthday-send">
            {t('Send')}
          </button>
        </>
      )}
    >
      <div className="flex min-w-0 flex-col gap-3">
        <textarea
          ref={textarea}
          aria-label={t('Your greeting')}
          className="g-glist-textarea g-bday-textarea"
          rows={4}
          maxLength={500}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          {chips.map((chip) => (
            <button key={chip.id} type="button" className="g-chip g-bday-chip" aria-pressed={text === chip.text} onClick={() => setText(chip.text)}>
              {chip.label}
            </button>
          ))}
          <button
            type="button"
            className="g-chip g-bday-chip"
            aria-pressed={text !== '' && !chips.some((chip) => chip.text === text)}
            onClick={() => { if (chips.some((chip) => chip.text === text)) setText(''); textarea.current?.focus(); }}
          >
            {t('Other')}
          </button>
        </div>
        {failed ? <p className="t-small m-0" role="alert" style={{ color: 'var(--g-missed)' }}>{t('The greeting was not saved. Try again')}</p> : null}
      </div>
    </BottomSheet>
  );
}
