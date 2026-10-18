// S10-02: draw-your-signature canvas. Pointer events cover mouse, pen and finger; `touch-action: none`
// keeps the page from scrolling while signing. Reports a base64 PNG (no data: prefix) or '' when empty.
// The typed-name alternative lives in the screen, so the pad is never the only way to sign.
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Eraser } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { stripDataUrlPrefix } from '../../utils/healthDeclaration.ts';
import { cn } from '../ui/utils';

export type SignaturePadProps = {
  label: string;
  onChange: (png: string) => void;
  disabled?: boolean;
  className?: string;
};

const INK = '#16101c';
const PAPER = '#ffffff';

export function SignaturePad({ label, onChange, disabled = false, className }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const [hasInk, setHasInk] = useState(false);

  const paintPaper = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, []);

  // Match the canvas bitmap to its CSS size (and the device pixel ratio) so lines stay sharp.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 3);
      const width = Math.max(1, Math.round(rect.width * ratio));
      const height = Math.max(1, Math.round(rect.height * ratio));
      if (canvas.width === width && canvas.height === height) return;
      canvas.width = width;
      canvas.height = height;
      paintPaper();
      setHasInk(false);
      onChange('');
    };
    resize();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => observer.disconnect();
    // onChange is intentionally not a dependency: a resize only needs the latest callback at call time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paintPaper]);

  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const stroke = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(2, canvas.width / 220);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drawingRef.current = true;
    const p = point(event);
    lastRef.current = p;
    stroke(p, { x: p.x + 0.01, y: p.y });
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastRef.current) return;
    event.preventDefault();
    const p = point(event);
    stroke(lastRef.current, p);
    lastRef.current = p;
  };

  const finish = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastRef.current = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    setHasInk(true);
    onChange(stripDataUrlPrefix(canvas.toDataURL('image/png')));
  };

  const clear = () => {
    paintPaper();
    setHasInk(false);
    onChange('');
  };

  return (
    <div className={cn('flex min-w-0 flex-col gap-2', className)} data-testid="signature-pad">
      <div className="relative overflow-hidden rounded-[var(--g-r-md)] border border-[var(--g-hair-strong)] bg-white shadow-[var(--g-inset)]">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={label}
          className="block h-40 w-full touch-none select-none sm:h-44"
          style={{ touchAction: 'none' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finish}
          onPointerCancel={finish}
          onPointerLeave={finish}
        />
        {!hasInk ? (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center px-4 text-center text-sm font-medium text-[#6b6478]">
            {t('Sign here with your finger or mouse')}
          </span>
        ) : null}
      </div>
      <button type="button" className="g-btn g-btn-sm self-start" onClick={clear} disabled={disabled || !hasInk}>
        <Eraser aria-hidden="true" />
        {t('Clear signature')}
      </button>
    </div>
  );
}
