import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ChevronLeft, Rotate3d, RotateCcw } from 'lucide-react';
import { BottomSheet, useIsDesktopDialog } from '../ui/bottom-sheet';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import { readFlag, writeFlag } from '../../utils/appMove.ts';
import { DYNAMIC_WARMUP_MINUTES, DYN_BASE, drillsOf, type DynamicWarmupKind } from './dynamic-warmup.ts';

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
function DrillStage({ id, name, desktop }: { id: string; name: string; desktop: boolean }) {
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
export function DynamicWarmupSheet({ open, onOpenChange, kind }: { open: boolean; onOpenChange: (open: boolean) => void; kind: DynamicWarmupKind }) {
  const drills = drillsOf(kind);
  const desktop = useIsDesktopDialog();
  const [at, setAt] = useState(0);
  useEffect(() => { if (open) setAt(0); }, [open]);
  const index = Math.min(at, drills.length - 1);
  const drill = drills[index];
  const last = index === drills.length - 1;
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
      description={t('Drill {current} of {total}', { current: index + 1, total: drills.length })}
      data-testid="dynamic-warmup-sheet"
      footer={(
        <>
          <button type="button" className="g-btn" disabled={index === 0} onClick={() => setAt(index - 1)}>{t('Previous drill')}</button>
          <button type="button" className="g-btn g-btn-accent" onClick={() => (last ? onOpenChange(false) : setAt(index + 1))}>
            {last ? t('Done, back to the workout') : t('Next drill')}
          </button>
        </>
      )}
    >
      <div className={cn('dw', desktop && 'is-desk')} style={{ '--dw-cols': Math.min(5, drills.length) } as CSSProperties}>
        <div className="dw-bar" aria-hidden="true">{drills.map((item, i) => <i key={item.id} data-on={i <= index ? 'true' : undefined} />)}</div>
        <div className="dw-main">
          <div className="dw-stage">
            <DrillStage id={drill.id} name={t(drill.name)} desktop={desktop} />
            <span className="dw-chip"><i aria-hidden="true" />{t('Working now · {part}', { part: t(drill.part) })}</span>
          </div>
          {desktop ? null : text}
          <div className="dw-list">
            {desktop ? text : null}
            {drills.map((item, i) => (
              <button key={item.id} type="button" className="dw-item" data-on={i === index ? 'true' : undefined} aria-pressed={i === index} aria-label={t(item.name)} onClick={() => setAt(i)}>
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

/** The chapter inside the step timeline. `showNew`: the athlete sees "new" until the drills were opened once on this device. */
export function DynamicWarmupChapter({ kind, showNew, onOpen }: { kind: DynamicWarmupKind; showNew: boolean; onOpen: () => void }) {
  const [seen, setSeen] = useState(() => readFlag(SEEN_KEY));
  const count = drillsOf(kind).length;
  const full = kind === 'full';
  return (
    <section className="g-step-chapter" data-dyn="true" data-testid="dynamic-warmup-chapter">
      <header className="g-step-chapter-head">
        <span className="min-w-0">{full ? t('Dynamic warm-up · {count} drills', { count }) : t('Before setting off · {count} drills', { count })}</span>
        <span className="ms-auto shrink-0">{t('~{count} min', { count: DYNAMIC_WARMUP_MINUTES[kind] })}</span>
      </header>
      <button type="button" className="dw-card" onClick={() => { if (showNew) { writeFlag(SEEN_KEY); setSeen(true); } onOpen(); }}>
        <span className="dw-card-fig">
          <picture>
            <source media="(prefers-reduced-motion: reduce)" srcSet={file('swing.png')} />
            <img src={file('swing.webp')} alt="" width="95" height="116" />
          </picture>
        </span>
        <span className="dw-card-body">
          <b>{full ? t('Stop here for the drills') : t('Start with the drills')}</b>
          <span>{full ? t('Head, arms, pelvis, ankles, leg swings and running drills') : t('Pelvis, ankles, leg swings and knees to chest')}</span>
          <span className="dw-card-go">{t('How to do them')}<ChevronLeft aria-hidden="true" /></span>
        </span>
        {showNew && !seen ? <span className="dw-new">{t('New drills tag')}</span> : null}
      </button>
    </section>
  );
}
