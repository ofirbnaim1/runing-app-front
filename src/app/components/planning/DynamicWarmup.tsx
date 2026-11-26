import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Rotate3d, RotateCcw } from 'lucide-react';
import { BottomSheet, useIsDesktopDialog } from '../ui/bottom-sheet';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import { readFlag, writeFlag } from '../../utils/appMove.ts';
import { DRILLS, DYNAMIC_WARMUP_MINUTES, DYN_BASE } from './dynamic-warmup.ts';

const SEEN_KEY = 'rc.dynamicWarmup.seen';
const file = (name: string) => `${import.meta.env.BASE_URL}${DYN_BASE}${name}`;

type Engine = {
  canvas: HTMLCanvasElement;
  mount: (box: HTMLElement, onTurned: () => void) => void;
  unmount: () => void;
  pick: (drillId: string) => void;
  reset: () => void;
  nudge: () => void;
};
type EngineWindow = { DrillEngine?: { create: () => Promise<Engine> } };

let engine: Promise<Engine> | null = null;
let attempts = 0;
/** The 3D figure loads once, on the first opening only. A failed load is tried again, past the cache, on the next opening. */
function loadEngine(): Promise<Engine> {
  engine ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = attempts === 0 ? file('kit.js') : file(`kit.js?r=${Date.now()}`);
    attempts += 1;
    script.onload = () => resolve();
    script.onerror = reject;
    document.head.appendChild(script);
  }).then(() => {
    const api = (window as unknown as EngineWindow).DrillEngine;
    if (!api) throw new Error('The drill player did not load');
    return api.create();
  });
  engine.catch(() => { engine = null; });
  return engine;
}

/** Turned once in this visit: the figure no longer sways to show that it can be turned. */
let turnedOnce = false;

/** The figure, turned all the way round by hand. Its recorded clip stands in until it is ready, and where there is no 3D. */
export function DrillStage({ id, name, desktop }: { id: string; name: string; desktop: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<Engine | null>(null);
  const wanted = useRef(id);
  const [ready, setReady] = useState(false);
  const [turned, setTurned] = useState(false);
  wanted.current = id;

  useEffect(() => {
    let live = true;
    loadEngine().then((loaded) => {
      if (!live || !box.current) return;
      player.current = loaded;
      loaded.pick(wanted.current);
      loaded.mount(box.current, () => { turnedOnce = true; setTurned(true); });
      if (!turnedOnce && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) loaded.nudge();
      setReady(true);
    }, () => undefined);
    return () => { live = false; player.current?.unmount(); player.current = null; };
  }, []);

  useEffect(() => { player.current?.pick(id); setTurned(false); }, [id]);

  useEffect(() => {
    player.current?.canvas.setAttribute('role', 'img');
    player.current?.canvas.setAttribute('aria-label', t('{drill}, the arrow keys turn the figure', { drill: name }));
  }, [name, ready]);

  return (
    <>
      <div ref={box} className="dw-3d" data-ready={ready ? 'true' : undefined} data-vaul-no-drag="" data-testid="drill-stage" />
      {ready ? null : <img src={file(`${id}.webp`)} alt={name} className="dw-fig" />}
      {!ready ? null : turned ? (
        <button type="button" className="dw-turn" onClick={() => { player.current?.reset(); setTurned(false); }}>
          <RotateCcw aria-hidden="true" />
          {t('Back to the first angle')}
        </button>
      ) : (
        <span className="dw-turn" aria-hidden="true">
          <Rotate3d aria-hidden="true" />
          <span>{desktop ? t('Drag with the mouse') : t('Drag with a finger')}<br />{t('for a 360° turn')}</span>
        </span>
      )}
    </>
  );
}

/** The drill player: a sheet on the phone, a two-column dialog on the computer. */
export function DynamicWarmupSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const desktop = useIsDesktopDialog();
  const [at, setAt] = useState(0);
  useEffect(() => { if (open) setAt(0); }, [open]);
  const drill = DRILLS[at];
  const last = at === DRILLS.length - 1;
  const text = (
    <div className="dw-text" aria-live="polite">
      <h3>{t(drill.name)}</h3>
      <p className="dw-dose">{t(drill.dose)}</p>
      <p className="dw-cue">{t(drill.cue)}</p>
    </div>
  );
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      closeButton
      focusDialog
      title={t('Dynamic warm-up')}
      description={t('Drill {current} of {total}', { current: at + 1, total: DRILLS.length })}
      data-testid="dynamic-warmup-sheet"
      // The arrows on the picture move between drills; only the last drill has a way back to the workout.
      footer={last ? <button type="button" className="g-btn g-btn-accent" onClick={() => onOpenChange(false)}>{t('Done, back to the workout')}</button> : undefined}
    >
      <div className={cn('dw', desktop && 'is-desk')}>
        <div className="dw-bar" aria-hidden="true">{DRILLS.map((item, i) => <i key={item.id} data-on={i <= at ? 'true' : undefined} />)}</div>
        <div className="dw-main">
          <div className="dw-stage">
            <DrillStage id={drill.id} name={t(drill.name)} desktop={desktop} />
            <span className="dw-chip"><i aria-hidden="true" />{t('Working now · {part}', { part: t(drill.part) })}</span>
            {/* Arrows on the picture, in reading order: the right one goes back, the left one goes on. */}
            {at > 0 ? (
              <button type="button" className="dw-nav" data-side="prev" aria-label={t('To the previous drill')} onClick={() => setAt(at - 1)}>
                <ChevronRight aria-hidden="true" />
              </button>
            ) : null}
            {last ? null : (
              <button type="button" className="dw-nav" data-side="next" aria-label={t('To the next drill')} onClick={() => setAt(at + 1)}>
                <ChevronLeft aria-hidden="true" />
              </button>
            )}
          </div>
          {desktop ? null : text}
          <div className="dw-list">
            {desktop ? text : null}
            {DRILLS.map((item, i) => (
              <button key={item.id} type="button" className="dw-item" data-on={i === at ? 'true' : undefined} aria-pressed={i === at} aria-label={t(item.name)} onClick={() => setAt(i)}>
                <img src={file(`${item.id}.png`)} alt="" />
                {desktop ? <><span>{t(item.name)}</span><em>{t(item.dose)}</em></> : null}
              </button>
            ))}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}

let land = false;
/** The next drills chapter to mount scrolls itself into view (the Home window leads here). */
export const landOnDrills = () => { land = true; };

/** The chapter inside the step timeline. `showNew`: the athlete sees "new" until the drills were opened once on this device. */
export function DynamicWarmupChapter({ showNew, onOpen }: { showNew: boolean; onOpen: () => void }) {
  const [seen, setSeen] = useState(() => readFlag(SEEN_KEY));
  const chapter = useRef<HTMLElement>(null);
  // Arriving from the Home window: the chapter stands in the middle of the screen once.
  const [landed] = useState(() => land);
  useEffect(() => {
    if (!landed) return undefined;
    land = false;
    const id = window.setTimeout(() => chapter.current?.scrollIntoView({ block: 'center' }), 60);
    return () => window.clearTimeout(id);
  }, [landed]);
  return (
    <section ref={chapter} className="g-step-chapter" data-dyn="true" data-testid="dynamic-warmup-chapter">
      <header className="g-step-chapter-head">
        <span className="min-w-0">{t('Dynamic warm-up · {count} drills', { count: DRILLS.length })}</span>
        <span className="ms-auto shrink-0">{t('~{count} min', { count: DYNAMIC_WARMUP_MINUTES })}</span>
      </header>
      <button type="button" className="dw-card" onClick={() => { if (showNew) { writeFlag(SEEN_KEY); setSeen(true); } onOpen(); }}>
        <span className="dw-card-fig">
          <picture>
            <source media="(prefers-reduced-motion: reduce)" srcSet={file('swing.png')} />
            <img src={file('swing.webp')} alt="" width="95" height="116" />
          </picture>
        </span>
        <span className="dw-card-body">
          <b>{t('Stop here for the drills')}</b>
          <span className="dw-card-go">{t('How to do them')}<ChevronLeft aria-hidden="true" /></span>
        </span>
        {showNew && !seen ? <span className="dw-new">{t('New drills tag')}</span> : null}
      </button>
    </section>
  );
}
