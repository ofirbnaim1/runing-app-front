import { useNavigate } from 'react-router';
import { BottomSheet, useIsDesktopDialog } from '../ui/bottom-sheet';
import { withBackNavigation } from '../../navigation/backNavigation';
import { writeFlag } from '../../utils/appMove.ts';
import { STRENGTH_NEWS_EXERCISE, STRENGTH_NEWS_KEY, strengthNewsText } from '../../utils/strengthNews.ts';
import { exerciseById } from '../strength/strength-exercises.ts';
import { StrengthStage } from '../strength/StrengthPlayer';

/**
 * One time only: the strength workouts, on Home. Built like the dynamic warm-up window: no close button, the moving
 * figure that turns all the way round, and one way out, to the strength library (the waiver comes first there).
 */
export function StrengthNews() {
  const navigate = useNavigate();
  const desktop = useIsDesktopDialog();
  const go = () => {
    writeFlag(STRENGTH_NEWS_KEY);
    navigate('/strength', { state: withBackNavigation({}, { to: '/', label: 'Home' }) });
  };
  return (
    <BottomSheet
      open
      onOpenChange={() => {}}
      dismissible={false}
      size="xl"
      focusDialog
      className="dw-news"
      data-testid="strength-news"
      title={<><span className="dw-news-tag">חדש</span><span className="dw-news-name">אימוני כוח</span></>}
      description={strengthNewsText()}
      footer={<button type="button" className="g-btn g-btn-accent g-btn-block" onClick={go}>לאימוני הכוח</button>}
    >
      <div className="dw-news-stage st-news-stage">
        <StrengthStage id={STRENGTH_NEWS_EXERCISE} name={exerciseById.get(STRENGTH_NEWS_EXERCISE)!.name} desktop={desktop} />
      </div>
    </BottomSheet>
  );
}
