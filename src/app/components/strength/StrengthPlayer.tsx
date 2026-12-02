import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Rotate3d } from 'lucide-react';
import { BottomSheet, useIsDesktopDialog } from '../ui/bottom-sheet';
import { cn } from '../ui/utils';
import type { StrengthExercise } from './strength-exercises.ts';

type Figure = { canvas: HTMLCanvasElement; mount: (box: HTMLElement) => void; pick: (id: string) => void };
type FigureWindow = { Strength?: { create: () => Promise<Figure> } };

let figure: Promise<{ api: Figure; holder: HTMLDivElement }> | null = null;
/** The figure loads once, on the first opening. It lives in one holder that moves into whichever stage is open. */
function loadFigure() {
  figure ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${import.meta.env.BASE_URL}strength/kit.js`;
    script.onload = () => resolve();
    script.onerror = reject;
    document.head.appendChild(script);
  }).then(async () => {
    const api = await (window as unknown as FigureWindow).Strength!.create();
    const holder = document.createElement('div');
    holder.style.cssText = 'position:absolute;inset:0';
    api.mount(holder);
    return { api, holder };
  });
  figure.catch(() => { figure = null; });
  return figure;
}

export function StrengthStage({ id, name, desktop }: { id: string; name: string; desktop: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<Figure | null>(null);
  const wanted = useRef(id);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  wanted.current = id;
  useEffect(() => {
    let live = true;
    loadFigure().then(({ api: loaded, holder }) => {
      if (!live || !box.current) return;
      api.current = loaded;
      box.current.appendChild(holder);
      loaded.pick(wanted.current);
      setReady(true);
    }, () => setFailed(true));
    return () => { live = false; };
  }, []);
  useEffect(() => { api.current?.pick(id); }, [id]);
  useEffect(() => {
    api.current?.canvas.setAttribute('role', 'img');
    api.current?.canvas.setAttribute('aria-label', `${name}, אפשר לסובב עם החצים`);
  }, [name, ready]);
  return (
    <>
      <div ref={box} className="dw-3d st-3d" data-ready={ready ? 'true' : undefined} data-vaul-no-drag="" />
      {ready ? null : <span className="st-wait">{failed ? 'המכשיר הזה לא מציג תלת ממד' : 'הדמות נטענת…'}</span>}
      {ready ? (
        <span className="dw-turn" aria-hidden="true">
          <Rotate3d aria-hidden="true" />
          <span>{desktop ? 'גוררים עם העכבר' : 'גוררים עם האצבע'}<br />לסיבוב של 360°</span>
        </span>
      ) : null}
    </>
  );
}

/** One workout's exercises, one after another: a sheet on the phone, a two-column dialog on the computer. Nothing is saved. */
export function StrengthPlayer({ title, exercises, start, open, onOpenChange }: { title: string; exercises: StrengthExercise[]; start: number; open: boolean; onOpenChange: (open: boolean) => void }) {
  const desktop = useIsDesktopDialog();
  const [at, setAt] = useState(start);
  useEffect(() => { if (open) setAt(start); }, [open, start]);
  const ex = exercises[Math.min(at, exercises.length - 1)];
  const last = at === exercises.length - 1;
  const text = (
    <div className="dw-text st-text" aria-live="polite">
      <h3><bdi dir="ltr">{ex.name}</bdi></h3>
      <p className="dw-dose">{ex.dose}</p>
      <p className="st-cue">{ex.cue}</p>
      <dl className="st-more">
        <div><dt>סימן שזה נכון</dt><dd>{ex.check}</dd></div>
        <div><dt>קל יותר</dt><dd>{ex.easier}</dd></div>
        <div><dt>קשה יותר</dt><dd>{ex.harder}</dd></div>
      </dl>
    </div>
  );
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      closeButton
      focusDialog
      className="st-sheet"
      title={title}
      description={`תרגיל ${at + 1} מתוך ${exercises.length}`}
      data-testid="strength-player"
      footer={last ? <button type="button" className="g-btn g-btn-accent" onClick={() => onOpenChange(false)}>סיום וחזרה לאימון</button> : undefined}
    >
      <div className={cn('dw st', desktop && 'is-desk')}>
        <div className="dw-bar" aria-hidden="true">{exercises.map((item, i) => <i key={item.id} data-on={i <= at ? 'true' : undefined} />)}</div>
        <div className="dw-main">
          <div className="dw-stage">
            <StrengthStage id={ex.id} name={ex.name} desktop={desktop} />
            <span className="dw-chip"><i aria-hidden="true" />עובד עכשיו · {ex.part}</span>
            {at > 0 ? (
              <button type="button" className="dw-nav" data-side="prev" aria-label="לתרגיל הקודם" onClick={() => setAt(at - 1)}><ChevronRight aria-hidden="true" /></button>
            ) : null}
            {last ? null : (
              <button type="button" className="dw-nav" data-side="next" aria-label="לתרגיל הבא" onClick={() => setAt(at + 1)}><ChevronLeft aria-hidden="true" /></button>
            )}
          </div>
          {desktop ? null : text}
          <div className="dw-list st-list" style={desktop ? undefined : { gridTemplateColumns: `repeat(${exercises.length}, 1fr)` }}>
            {desktop ? text : null}
            {exercises.map((item, i) => (
              <button key={item.id} type="button" className="dw-item st-item" data-on={i === at ? 'true' : undefined} aria-pressed={i === at} aria-label={item.name} onClick={() => setAt(i)}>
                <b>{i + 1}</b>
                {desktop ? <><span><bdi dir="ltr">{item.name}</bdi></span><em>{item.dose}</em></> : null}
              </button>
            ))}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}
