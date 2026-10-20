import { cn } from '../ui/utils';

/** The runner figure of the boot splash (viewBox 0 0 40 60, faces right, feet at 18,54). Limbs are animated in index.css. */
export function RunnerFigure({ className }: { className?: string }) {
  const limbs = (
    <>
      <g className="rc-arm"><line x1="22" y1="16" x2="22" y2="25" /><line x1="22" y1="25" x2="28" y2="22" /></g>
      <g className="rc-thigh"><line x1="18" y1="32" x2="18" y2="43" /><g className="rc-shin"><line x1="18" y1="43" x2="18" y2="54" /></g></g>
    </>
  );
  return (
    <svg className={cn('rc-fig', className)} viewBox="0 0 40 60" width="40" height="60" aria-hidden="true" focusable="false">
      <g className="rc-body">
        <g className="rc-back">{limbs}</g>
        <line x1="23" y1="15" x2="18" y2="32" />
        <circle className="rc-head" cx="25.5" cy="8" r="4.6" />
        <g className="rc-front">{limbs}</g>
      </g>
    </svg>
  );
}

