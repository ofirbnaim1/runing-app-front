import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Apple, Check, ChevronDown, ChevronLeft, Dumbbell, Flag, Footprints, HeartPulse, Lightbulb, Moon, Timer } from 'lucide-react';
import { PageHeader } from '../components/glass';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { BottomSheet } from '../components/ui/bottom-sheet';
import { RACE_STEPS, TIPS, TIP_TOPICS, daysBeforeLabel, tipsOf, topicName, type Tip, type TipTopicId } from '../components/tips/tips-content.ts';

const HOME = { to: '/', label: 'Home' };
const ICONS: Record<TipTopicId, typeof Flag> = { race: Flag, food: Apple, sleep: Moon, recovery: HeartPulse, strength: Dumbbell, gear: Footprints, training: Timer };

/**
 * PROTOTYPE (owner sketch 2026-12-14): the tips corner in three layouts, picked with ?v=a|b|c.
 * a = library by topic, b = the road to the race + topics, c = topic tiles that open a swipe deck.
 */
export function Tips() {
  const [params] = useSearchParams();
  const variant = params.get('v') ?? 'a';
  const [openTip, setOpenTip] = useState<Tip | null>(TIPS.find((tip) => tip.id === params.get('tip')) ?? null);
  const [deck, setDeck] = useState<TipTopicId | null>((params.get('deck') as TipTopicId | null) ?? null);
  const [filter, setFilter] = useState<TipTopicId | 'all'>((params.get('topic') as TipTopicId | null) ?? 'all');
  const [openTopic, setOpenTopic] = useState<TipTopicId | null>((params.get('acc') as TipTopicId | null) ?? null);
  const daysLeft = Number(params.get('days') ?? 3);

  const card = (tip: Tip) => (
    <button key={tip.id} type="button" className="tp-card g-milky" onClick={() => setOpenTip(tip)} data-testid="tip-card">
      <span className="tp-card-top">{topicName(tip.topic)}{tip.daysBefore !== undefined ? <em>{daysBeforeLabel(tip.daysBefore)}</em> : null}</span>
      <b className="tp-card-name">{tip.title}</b>
      <span className="tp-card-line">{tip.line}</span>
      <span className="tp-card-go">לקריאה<ChevronLeft aria-hidden="true" /></span>
    </button>
  );

  const next = openTip ? TIPS[(TIPS.indexOf(openTip) + 1) % TIPS.length] : null;

  return (
    <div className="tp-page g-page-stack flex min-w-0 flex-col gap-[var(--g-space-section)] px-4 pt-safe pb-8 lg:p-0" data-testid="tips-page" data-variant={variant}>
      <PageHeader
        leading={<PageBackNavigation fallback={HOME} allowedOrigins={[HOME]} />}
        title="טיפים"
        subtitle={`${TIPS.length} טיפים קצרים ממני · ${TIP_TOPICS.length} נושאים`}
      />

      {variant === 'a' ? (
        <>
          <div className="tp-chips" role="tablist" aria-label="נושאים">
            <button type="button" className="g-chip g-chip-sm" aria-pressed={filter === 'all'} data-on={filter === 'all'} onClick={() => setFilter('all')}>הכול</button>
            {TIP_TOPICS.map((topic) => (
              <button key={topic.id} type="button" className="g-chip g-chip-sm" aria-pressed={filter === topic.id} data-on={filter === topic.id} onClick={() => setFilter(topic.id)}>{topic.name}</button>
            ))}
          </div>
          {TIP_TOPICS.filter((topic) => filter === 'all' || filter === topic.id).map((topic) => {
            const Icon = ICONS[topic.id];
            return (
              <section key={topic.id} className="tp-topic">
                <header className="tp-topic-head">
                  <span className="tp-ic" data-topic={topic.id}><Icon aria-hidden="true" /></span>
                  <div className="min-w-0"><h2 className="g-h3 m-0">{topic.name}</h2><p className="g-small g-sub m-0">{topic.note}</p></div>
                </header>
                <div className="tp-grid">{tipsOf(topic.id).map(card)}</div>
              </section>
            );
          })}
        </>
      ) : null}

      {variant === 'b' ? (
        <div className="tp-road-grid">
          <section className="tp-road g-milky" aria-label="הדרך למירוץ">
            <span className="tp-road-eyebrow"><Flag aria-hidden="true" />הדרך למירוץ</span>
            <b className="tp-road-name">חצי מרתון טבריה</b>
            <span className="tp-road-count">עוד {daysLeft} ימים</span>
            <ol className="tp-steps">
              {RACE_STEPS.map((tip) => {
                const days = tip.daysBefore ?? 0;
                const state = days > daysLeft ? 'done' : days === daysLeft ? 'now' : 'next';
                return (
                  <li key={tip.id} data-state={state}>
                    <span className="tp-dot">{state === 'done' ? <Check aria-hidden="true" /> : null}</span>
                    <button type="button" className="tp-step" onClick={() => setOpenTip(tip)}>
                      <em>{state === 'now' ? 'היום' : daysBeforeLabel(days)}</em>
                      <b>{tip.title}</b>
                      {state === 'now' ? <span>{tip.line}</span> : null}
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
          <section className="tp-acc" aria-label="כל הנושאים">
            <h2 className="g-h3 m-0">כל הנושאים</h2>
            <div className="tp-acc-card g-milky">
              {TIP_TOPICS.map((topic) => {
                const Icon = ICONS[topic.id];
                const open = openTopic === topic.id;
                return (
                  <div key={topic.id} className="tp-acc-item" data-open={open}>
                    <button type="button" className="tp-acc-row" aria-expanded={open} onClick={() => setOpenTopic(open ? null : topic.id)}>
                      <span className="tp-ic" data-topic={topic.id}><Icon aria-hidden="true" /></span>
                      <span className="tp-acc-body"><b>{topic.name}</b><span>{topic.note}</span></span>
                      <span className="tp-acc-n">{tipsOf(topic.id).length}</span>
                      <ChevronDown className="tp-acc-go" aria-hidden="true" />
                    </button>
                    {open ? (
                      <div className="tp-acc-list">
                        {tipsOf(topic.id).map((tip) => (
                          <button key={tip.id} type="button" className="tp-acc-tip" onClick={() => setOpenTip(tip)}>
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
      ) : null}

      {variant === 'c' ? (
        <div className="tp-tiles">
          {TIP_TOPICS.map((topic) => {
            const Icon = ICONS[topic.id];
            return (
              <button key={topic.id} type="button" className="tp-tile g-milky" data-topic={topic.id} onClick={() => setDeck(topic.id)} data-testid="tip-tile">
                <span className="tp-ic tp-ic-lg" data-topic={topic.id}><Icon aria-hidden="true" /></span>
                <b>{topic.name}</b>
                <span className="tp-tile-note">{topic.note}</span>
                <span className="tp-tile-n">{tipsOf(topic.id).length} טיפים<ChevronLeft aria-hidden="true" /></span>
              </button>
            );
          })}
        </div>
      ) : null}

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
          <div className="tp-read">
            <p className="tp-read-line"><Lightbulb aria-hidden="true" />{openTip.line}</p>
            {openTip.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            <span className="tp-sign">Coach Ofir</span>
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet
        open={deck !== null}
        onOpenChange={(open) => { if (!open) setDeck(null); }}
        size="lg"
        focusDialog
        closeButton
        className="tp-sheet"
        title={deck ? topicName(deck) : ''}
        description={deck ? `${tipsOf(deck).length} טיפים · מחליקים הצידה` : undefined}
      >
        {deck ? (
          <div className="tp-deck" dir="rtl">
            {tipsOf(deck).map((tip, index, list) => (
              <article key={tip.id} className="tp-slide g-milky">
                <span className="tp-slide-n">{index + 1} מתוך {list.length}</span>
                <b>{tip.title}</b>
                <p className="tp-read-line"><Lightbulb aria-hidden="true" />{tip.line}</p>
                {tip.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                <span className="tp-sign">Coach Ofir</span>
              </article>
            ))}
          </div>
        ) : null}
      </BottomSheet>
    </div>
  );
}
