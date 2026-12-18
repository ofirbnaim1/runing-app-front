import { useNavigate } from 'react-router';
import { Watch } from 'lucide-react';
import { BottomSheet } from '../ui/bottom-sheet';
import { withBackNavigation } from '../../navigation/backNavigation';
import { t } from '../../i18n/i18n.ts';
import { MOVE_TODAY_NEWS_CODE, markMoveTodayNewsSeen, newsFromIndex } from '../../utils/moveTodayNews.ts';
import { addDaysIso, todayIsoDate } from '../planning/assignment-board.ts';
import { startOfWeek } from '../planning/schedule-weeks.ts';

const DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

/**
 * One time only: "move to today", on Home. A small week strip (this week's real dates) where a workout chip slides from
 * another day to today, then the watch lights up. Without a connected watch the watch and its caption are left out.
 * Pure CSS, no library; under reduced motion it shows the end state.
 */
export function MoveTodayNews({ sendsToWatch }: { sendsToWatch: boolean }) {
  const navigate = useNavigate();
  const today = todayIsoDate();
  const weekStart = startOfWeek(today);
  const todayIndex = Math.max(0, Math.min(6, new Date(`${today}T00:00:00Z`).getUTCDay()));
  const fromIndex = newsFromIndex(todayIndex);
  // The strip runs right to left (Sunday on the right); a positive shift moves the chip to the right.
  const shift = fromIndex - todayIndex;
  const days = DAY_LETTERS.map((letter, index) => ({ letter, date: Number(addDaysIso(weekStart, index).slice(8, 10)) }));
  const go = () => {
    markMoveTodayNewsSeen();
    navigate('/workouts', { state: withBackNavigation({}, { to: '/', label: t('Home') }) });
  };
  return (
    <BottomSheet
      open
      onOpenChange={() => {}}
      dismissible={false}
      size="xl"
      focusDialog
      className="dw-news"
      data-testid="move-today-news"
      title={<><span className="dw-news-tag">{t('New tag')}</span><span className="dw-news-name">{t('Move a workout to today')}</span></>}
      description={t(sendsToWatch ? 'Move to today news text with watch' : 'Move to today news text')}
      footer={<button type="button" className="g-btn g-btn-accent g-btn-block" onClick={go} data-testid="move-today-news-go">{t('To the workouts')}</button>}
    >
      <div className="dw-news-stage mt-news-stage" aria-hidden="true">
        <div className="mt-news-inner" style={{ ['--mt-shift' as string]: String(shift) }}>
          <div className="mt-strip" dir="rtl">
            {days.map((day, index) => (
              <div key={day.letter} className={`mt-day${index === todayIndex ? ' is-today' : ''}`}>
                <span className="mt-day-letter">{day.letter}</span>
                <span className="mt-day-num">{day.date}</span>
              </div>
            ))}
            <div className="mt-chip-row">
              <span className="mt-chip-slot" style={{ gridColumn: fromIndex + 1 }}>
                <bdi className="mt-chip" dir="ltr">{MOVE_TODAY_NEWS_CODE}</bdi>
              </span>
            </div>
          </div>
          {sendsToWatch ? (
            <div className="mt-watch">
              <span className="mt-watch-face"><Watch size={22} strokeWidth={1.8} /></span>
              <span className="mt-watch-cap">{t('Sent to your watch')}</span>
            </div>
          ) : null}
        </div>
      </div>
    </BottomSheet>
  );
}
