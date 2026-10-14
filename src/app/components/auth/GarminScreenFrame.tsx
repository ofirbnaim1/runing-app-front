import type { ReactNode } from 'react';
import { cn } from '../ui/utils';
import { AuthBrand } from './AuthBrand';

/**
 * Page frame for the standalone Garmin screens (connect / loading / success / error). These routes
 * render outside the app shell, so the frame supplies the brand row and a centred content column.
 */
export function GarminScreenFrame({ children, topAction, className }: { children: ReactNode; topAction?: ReactNode; className?: string }) {
  return (
    <div className="app-screen flex flex-col text-g-text">
      <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-6 px-4 pb-8 pt-6 sm:px-6 lg:pt-10">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <AuthBrand />
          {topAction}
        </div>
        <main className={cn('flex min-w-0 flex-1 flex-col justify-center gap-5', className)}>
          {children}
        </main>
      </div>
    </div>
  );
}

type Tone = 'accent' | 'planned' | 'missed' | 'partial';

const TONE_STYLE: Record<Tone, { color: string; background: string; ring: string }> = {
  accent: { color: 'var(--g-accent)', background: 'rgba(227,160,255,0.12)', ring: 'rgba(227,160,255,0.3)' },
  planned: { color: 'var(--g-planned)', background: 'rgba(147,164,255,0.12)', ring: 'rgba(147,164,255,0.3)' },
  missed: { color: 'var(--g-missed)', background: 'rgba(255,122,92,0.12)', ring: 'rgba(255,122,92,0.3)' },
  partial: { color: 'var(--g-partial)', background: 'rgba(245,199,107,0.12)', ring: 'rgba(245,199,107,0.3)' },
};

/** Round icon badge used as the hero mark of each Garmin state. */
export function GarminStateIcon({ children, tone = 'accent', size = 72 }: { children: ReactNode; tone?: Tone; size?: number }) {
  const style = TONE_STYLE[tone];
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full [&_svg]:h-[42%] [&_svg]:w-[42%]"
      style={{ width: size, height: size, color: style.color, background: style.background, boxShadow: `inset 0 0 0 1px ${style.ring}, 0 12px 36px -12px ${style.ring}` }}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}
