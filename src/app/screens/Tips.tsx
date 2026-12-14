import { useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { Apple, Check, ChevronDown, ChevronLeft, Dumbbell, Flag, Footprints, HeartPulse, Lightbulb, Moon, Timer } from 'lucide-react';
import { fetchMyGoals } from '../api/goals';
import { PageHeader } from '../components/glass';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { BottomSheet } from '../components/ui/bottom-sheet';
import { TIPS, TIP_TOPICS, daysBeforeLabel, tipsOf, topicName, type Tip, type TipTopicId } from '../components/tips/tips-content.ts';
import { daysLeftLabel, type RaceRoad } from '../components/tips/tips-road.ts';
import { roadFor } from '../components/tips/tipsDemo.ts';
import { useSession } from '../session-provider';
import { pickNearestGoal } from '../utils/goalsTimeline.ts';
import { isTipsAudience } from '../utils/tipsAccess.ts';

const HOME = { to: '/', label: 'Home' };
// Opened from the "עוד" tab: back is one step, to that page.
const MORE = { to: '/more', label: 'עוד' };
const ICONS: Record<TipTopicId, typeof Flag> = { race: Flag, food: Apple, sleep: Moon, recovery: HeartPulse, strength: Dumbbell, gear: Footprints, training: Timer };

/**
 * The tips corner: the road to the nearest race (from two weeks before it) and every topic below.
 * Static content, nothing is tracked. ?tip=<id> opens one tip (the race-week push lands on this page).
 */
export function Tips() {
  const { athleteEmail } = useSession();
  const [params] = useSearchParams();
  const [openTip, setOpenTip] = useState<Tip | null>(TIPS.find((tip) => tip.id === params.get('tip')) ?? null);
  const [openTopic, setOpenTopic] = useState<TipTopicId | null>(null);
  const [road, setRoad] = useState<RaceRoad | null>(null);
  const allowed = isTipsAudience(athleteEmail);

  useEffect(() => {
    if (!allowed) return undefined;
    let cancelled = false;
    fetchMyGoals()
      .then((data) => { if (!cancelled) setRoad(roadFor(pickNearestGoal(data.items ?? []), athleteEmail)); })
      .catch(() => { if (!cancelled) setRoad(roadFor(null, athleteEmail)); });
    return () => { cancelled = true; };
  }, [allowed, athleteEmail]);

  if (!allowed) return <Navigate to="/" replace />;

  const next = openTip ? TIPS[(TIPS.indexOf(openTip) + 1) % TIPS.length] : null;

  return (
    <div className="tp-page g-page-stack flex min-w-0 flex-col gap-[var(--g-space-section)] px-4 pt-safe pb-8 lg:p-0" data-testid="tips-page">
      <PageHeader
        leading={<PageBackNavigation fallback={HOME} allowedOrigins={[HOME, MORE]} />}
        title="טיפים"
        subtitle={`${TIPS.length} טיפים קצרים ממני · ${TIP_TOPICS.length} נושאים`}
      />

      <div className="tp-road-grid" data-road={road ? 'true' : 'false'}>
        {road ? (
          <section className="tp-road g-milky" aria-label="הדרך למירוץ" data-testid="tips-road">
            <span className="tp-road-eyebrow"><Flag aria-hidden="true" />הדרך למירוץ</span>
            <b className="tp-road-name"><bdi>{road.name}</bdi></b>
            <span className="tp-road-count">{daysLeftLabel(road.daysLeft)}</span>
            <ol className="tp-steps">
              {road.steps.map(({ tip, days, state }) => (
                <li key={tip.id} data-state={state}>
                  <span className="tp-dot">{state === 'done' ? <Check aria-hidden="true" /> : null}</span>
                  <button type="button" className="tp-step" onClick={() => setOpenTip(tip)}>
                    <em>{state === 'now' && days === road.daysLeft ? 'היום' : daysBeforeLabel(days)}</em>
                    <b>{tip.title}</b>
                    {state === 'now' ? <span>{tip.line}</span> : null}
                  </button>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        <section className="tp-acc" aria-label="כל הנושאים">
          <h2 className="g-h3 m-0">כל הנושאים</h2>
          <div className="tp-acc-card g-milky">
            {TIP_TOPICS.map((topic) => {
              const Icon = ICONS[topic.id];
              const open = openTopic === topic.id;
              return (
                <div key={topic.id} className="tp-acc-item" data-open={open}>
                  <button type="button" className="tp-acc-row" aria-expanded={open} onClick={() => setOpenTopic(open ? null : topic.id)} data-testid="tips-topic">
                    <span className="tp-ic" data-topic={topic.id}><Icon aria-hidden="true" /></span>
                    <span className="tp-acc-body"><b>{topic.name}</b><span>{topic.note}</span></span>
                    <span className="tp-acc-n">{tipsOf(topic.id).length}</span>
                    <ChevronDown className="tp-acc-go" aria-hidden="true" />
                  </button>
                  {open ? (
                    <div className="tp-acc-list">
                      {tipsOf(topic.id).map((tip) => (
                        <button key={tip.id} type="button" className="tp-acc-tip" onClick={() => setOpenTip(tip)} data-testid="tips-tip">
                          <span><b>{tip.title}</b><span>{tip.line}</span></span><ChevronLeft aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <BottomSheet
        open={openTip !== null}
        onOpenChange={(open) => { if (!open) setOpenTip(null); }}
        size="lg"
        focusDialog
        closeButton
        className="tp-sheet"
        title={openTip?.title ?? ''}
        description={openTip ? `${topicName(openTip.topic)}${openTip.daysBefore !== undefined ? ` · ${daysBeforeLabel(openTip.daysBefore)}` : ''}` : undefined}
        footer={next ? <button type="button" className="g-btn g-btn-block" onClick={() => setOpenTip(next)}>הטיפ הבא · {next.title}</button> : undefined}
      >
        {openTip ? (
          <div className="tp-read" data-testid="tips-read">
            <p className="tp-read-line"><Lightbulb aria-hidden="true" />{openTip.line}</p>
            {openTip.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            <span className="tp-sign">Coach Ofir</span>
          </div>
        ) : null}
      </BottomSheet>
    </div>
  );
}
