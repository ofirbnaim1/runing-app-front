import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '../ui/utils';
import { RunnerFigure } from './BrandRunner';

type Box = { x: number; y: number; w: number; h: number };

const isRtlText = (text: string) => /[֐-׿]/.test(text);
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - Math.cos(Math.PI * x) / 2);
const REVEAL_S = 1.9;
const FINISH_S = 0.2;
const LOOP_S = 3.2;
const LOOP_FADE_S = 0.45;

/**
 * N1, "the runner writes": the L6 runner runs along the L1 track line and the app name appears behind him. The
 * name is live text, so any name in any language works; Hebrew names are revealed right to left.
 * - boot (default): reveals once, then he keeps running in place at the end of the name. When `finishing` turns
 *   true he completes the name within 200ms and calls onFinished.
 * - loop: replays forever (settings preview).
 */
export function BrandNameReveal({ name, loop = false, finishing = false, onFinished, className }: {
  name: string;
  loop?: boolean;
  finishing?: boolean;
  onFinished?: () => void;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const rtl = isRtlText(name);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const textRef = useRef<SVGTextElement | null>(null);
  const clipRef = useRef<SVGRectElement | null>(null);
  const trailRef = useRef<SVGLineElement | null>(null);
  const runnerRef = useRef<SVGGElement | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const finishingRef = useRef(finishing);
  finishingRef.current = finishing;
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  useLayoutEffect(() => {
    let alive = true;
    const measure = () => {
      const node = textRef.current;
      if (!alive || !node) return;
      try {
        const b = node.getBBox();
        if (b.width > 0) setBox({ x: b.x, y: b.y, w: b.width, h: b.height });
      } catch {
        // Not rendered yet (jsdom / hidden): the fonts promise below measures again.
      }
    };
    measure();
    void document.fonts?.ready.then(measure);
    return () => { alive = false; };
  }, [name]);

  useEffect(() => {
    if (!box) return undefined;
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const trackY = box.y + box.h + 9;
    const rh = box.h * 1.45;
    const dir = rtl ? -1 : 1;
    const start = performance.now();
    let finishFrom: { t: number; p: number } | null = null;
    let reported = false;
    let raf = 0;

    const apply = (p: number, opacity: number) => {
      const edge = rtl ? box.x + box.w * (1 - p) : box.x + box.w * p;
      const rect = clipRef.current;
      const trail = trailRef.current;
      if (rect) {
        rect.setAttribute('x', String(rtl ? edge : box.x - 2));
        rect.setAttribute('width', String(Math.max(0, rtl ? box.x + box.w - edge + 2 : edge - box.x + 2)));
      }
      if (trail) {
        trail.setAttribute('x1', String(rtl ? box.x + box.w : box.x));
        trail.setAttribute('x2', String(edge));
      }
      const k = rh / 60;
      runnerRef.current?.setAttribute('transform', `translate(${edge + dir * rh * 0.22} ${trackY - 2}) scale(${dir * k} ${k}) translate(-18 -54)`);
      if (svgRef.current) svgRef.current.style.opacity = String(opacity);
    };

    const frame = (now: number) => {
      const t = (now - start) / 1000;
      let p: number;
      let opacity = 1;
      if (loop) {
        const c = t % LOOP_S;
        p = reduce ? 1 : ease(c / REVEAL_S);
        if (!reduce && c > LOOP_S - LOOP_FADE_S) opacity = 1 - (c - (LOOP_S - LOOP_FADE_S)) / LOOP_FADE_S;
      } else {
        const natural = reduce ? 1 : ease(t / REVEAL_S);
        if (finishingRef.current && !finishFrom) finishFrom = { t, p: natural };
        p = finishFrom ? Math.min(1, finishFrom.p + (1 - finishFrom.p) * ((t - finishFrom.t) / FINISH_S)) : natural;
      }
      apply(p, opacity);
      if (finishFrom && p >= 1 && !reported) {
        reported = true;
        onFinishedRef.current?.();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [box, loop, rtl]);

  const trackY = box ? box.y + box.h + 9 : 0;
  const rh = box ? box.h * 1.45 : 0;
  const viewBox = box ? `${box.x - rh * 0.75} ${trackY - rh * 1.08} ${box.w + rh * 1.5} ${rh * 1.08 + 8}` : '0 0 1 1';
  const gradient = `rc-g-${uid}`;
  const clip = `rc-c-${uid}`;

  return (
    <svg ref={svgRef} className={cn('rc-reveal', className)} viewBox={viewBox} role="img" aria-label={name} style={{ visibility: box ? 'visible' : 'hidden' }}>
      <defs>
        <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1={box?.x ?? 0} x2={box ? box.x + box.w : 1} y1="0" y2="0">
          <stop offset="0" style={{ stopColor: 'var(--g-accent-strong)' }} />
          <stop offset="1" style={{ stopColor: 'var(--g-accent-soft)' }} />
        </linearGradient>
        <clipPath id={clip}>
          <rect ref={clipRef} y={box ? box.y - 4 : 0} height={box ? box.h + 8 : 0} width="0" />
        </clipPath>
      </defs>
      <text
        ref={textRef}
        x="0"
        y="40"
        fontSize="40"
        fontWeight="800"
        fill={`url(#${gradient})`}
        clipPath={box ? `url(#${clip})` : undefined}
        direction={rtl ? 'rtl' : 'ltr'}
        textAnchor="start"
        style={{ fontFamily: 'var(--g-font)' }}
      >
        {name}
      </text>
      {box ? (
        <>
          <line x1={box.x} x2={box.x + box.w} y1={trackY} y2={trackY} stroke="rgba(227,160,255,.14)" strokeWidth="4" strokeLinecap="round" />
          <line ref={trailRef} y1={trackY} y2={trackY} stroke={`url(#${gradient})`} strokeWidth="4" strokeLinecap="round" />
          <g ref={runnerRef}><RunnerFigure /></g>
        </>
      ) : null}
    </svg>
  );
}
