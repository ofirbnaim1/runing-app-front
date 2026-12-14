import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useSession } from '../session-provider';
import { isStrengthAudience } from '../utils/strengthAccess.ts';
import { ChevronLeft, Clock3, MapPin, Play } from 'lucide-react';
import { PageHeader } from '../components/glass';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { withBackNavigation } from '../navigation/backNavigation';
import { StrengthPlayer } from '../components/strength/StrengthPlayer';
import { StrengthWaiverGate } from '../components/strength/StrengthWaiverGate';
import { GROUPS } from '../components/strength/strength-exercises.ts';
import { LEVELS, STRENGTH_WORKOUTS, TOTAL_EXERCISES, exercisesOf, levelName, workoutById } from '../components/strength/strength-workouts.ts';

const HOME = { to: '/', label: 'Home' };
// Opened from the "עוד" tab: back is one step, to that page.
const MORE = { to: '/more', label: 'עוד' };
const LIBRARY = { to: '/strength', label: 'אימוני כוח' };

/** All the strength workouts, open to every athlete. Nothing is scheduled, tracked or sent to the coach. */
export function Strength() {
  const navigate = useNavigate();
  const { athleteEmail } = useSession();
  if (!isStrengthAudience(athleteEmail)) return <Navigate to="/" replace />;
  return (
    <StrengthWaiverGate>
    <div className="st-page g-page-stack flex min-w-0 flex-col gap-[var(--g-space-section)] px-4 pt-safe pb-8 lg:p-0" data-testid="strength-library">
      <PageHeader
        leading={<PageBackNavigation fallback={HOME} allowedOrigins={[HOME, MORE]} />}
        title="אימוני כוח"
        subtitle={`${STRENGTH_WORKOUTS.length} אימונים לרצים · ${TOTAL_EXERCISES} תרגילים`}
      />
      <p className="st-intro">בניתי לכם {STRENGTH_WORKOUTS.length} אימוני כוח לרצים, בשלוש רמות. בוחרים אימון ועושים אותו מתי שנוח לכם. הסטים והחזרות הם הצעה שלי, ואת המשקל והקצב קובעים אתם</p>
      {LEVELS.map((level, li) => (
        <section key={level.id} className="st-level" aria-labelledby={`st-l-${level.id}`}>
          <header className="st-level-head">
            <span className="st-level-num" data-level={level.id}>{li + 1}</span>
            <div className="min-w-0">
              <h2 id={`st-l-${level.id}`} className="g-h3 m-0">{level.name}</h2>
              <p className="g-small g-sub m-0">{level.note}</p>
            </div>
          </header>
          <div className="st-grid">
            {STRENGTH_WORKOUTS.filter((workout) => workout.level === level.id).map((workout) => {
              const n = STRENGTH_WORKOUTS.indexOf(workout) + 1;
              return (
                <button
                  key={workout.id}
                  type="button"
                  className="st-card g-milky"
                  data-level={level.id}
                  onClick={() => navigate(`/strength/${workout.id}`, { state: withBackNavigation({}, LIBRARY) })}
                  data-testid="strength-card"
                >
                  <span className="st-card-top"><span className="st-card-n">אימון {n}</span><span className="st-card-min"><Clock3 aria-hidden="true" />כ־{workout.minutes} דק׳</span></span>
                  <b className="st-card-name">{workout.name}</b>
                  <span className="st-card-why">{workout.why}</span>
                  <span className="st-card-foot">
                    <span className="st-card-gear"><MapPin aria-hidden="true" />{workout.gear}</span>
                    <span className="st-card-go">{workout.exercises.length} תרגילים<ChevronLeft aria-hidden="true" /></span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
    </StrengthWaiverGate>
  );
}

/** One workout: its exercises in order, each with a suggested dose. A tap opens the figure on that exercise. */
export function StrengthWorkoutScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const workout = workoutById(id) ?? STRENGTH_WORKOUTS[0];
  const exercises = exercisesOf(workout);
  const [player, setPlayer] = useState<number | null>(null);
  const n = STRENGTH_WORKOUTS.indexOf(workout);
  const next = STRENGTH_WORKOUTS[n + 1];
  const { athleteEmail } = useSession();
  if (!isStrengthAudience(athleteEmail)) return <Navigate to="/" replace />;
  return (
    <StrengthWaiverGate>
    <div className="st-page st-workout g-page-stack flex min-w-0 flex-col gap-[var(--g-space-section)] px-4 pt-safe pb-8 lg:p-0" data-testid="strength-workout">
      <PageHeader
        leading={<PageBackNavigation fallback={LIBRARY} allowedOrigins={[LIBRARY]} />}
        eyebrow={`אימון ${n + 1} · ${levelName(workout.level)}`}
        title={workout.name}
        subtitle={`${exercises.length} תרגילים · כ־${workout.minutes} דק׳ · ${workout.gear}`}
      />
      <div className="st-workout-grid">
        <section className="st-list-card g-milky" aria-label="התרגילים">
          <ol className="st-rows">
            {exercises.map((ex, i) => (
              <li key={ex.id}>
                <button type="button" className="st-row" onClick={() => setPlayer(i)} data-testid="strength-row">
                  <span className="st-row-n">{i + 1}</span>
                  <span className="st-row-body">
                    <b><bdi dir="ltr">{ex.name}</bdi></b>
                    <span className="st-row-hint">{GROUPS[ex.group]} · {ex.hint}</span>
                  </span>
                  <span className="st-row-dose">{ex.dose}</span>
                  <ChevronLeft className="st-row-go" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
        </section>
        <aside className="st-side">
          <button type="button" className="g-btn g-btn-accent g-btn-block st-start" onClick={() => setPlayer(0)} data-testid="strength-start">
            <Play aria-hidden="true" />התחלה מהתרגיל הראשון
          </button>
          <div className="st-note g-milky">
            <b>למה האימון הזה</b>
            <p>{workout.why}</p>
            <b>איך עושים</b>
            <p>לפי הסדר מלמעלה למטה. מנוחה של דקה עד שתיים בין סט לסט. הסטים והחזרות הם הצעה שלי, ואת המשקל קובעים לפי ההרגשה</p>
          </div>
          {next ? (
            <button type="button" className="st-next" onClick={() => navigate(`/strength/${next.id}`, { state: withBackNavigation({}, LIBRARY), replace: true })}>
              <span><em>האימון הבא</em><b>{next.name}</b></span><ChevronLeft aria-hidden="true" />
            </button>
          ) : null}
        </aside>
      </div>
      <StrengthPlayer title={workout.name} exercises={exercises} start={player ?? 0} open={player !== null} onOpenChange={(open) => { if (!open) setPlayer(null); }} />
    </div>
    </StrengthWaiverGate>
  );
}
