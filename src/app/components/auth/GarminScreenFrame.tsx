import type { ReactNode } from 'react';
import { cn } from '../ui/utils';
import { AuthBrand } from './AuthBrand';
import { AuthStepper } from './AuthStepper';
import { AuthFooterLinks } from './AuthFooterLinks';
import { BrandNameReveal } from '../brand/BrandNameReveal';
import { t, tk } from '../../i18n/i18n.ts';

const GARMIN_STEPS = [tk('Connect'), tk('Permissions'), tk('Finish')] as const;

/**
 * Page frame for the standalone Garmin screens (connect / loading / success / error). These routes
 * render outside the app shell, so the frame supplies the brand row, a centred content column and the shared links row.
 */
export function GarminScreenFrame({ children, topAction, className, step, footerLead }: { children: ReactNode; topAction?: ReactNode; className?: string; step?: 1 | 2 | 3; footerLead?: ReactNode }) {
  return (
    <div className="app-screen flex flex-col text-g-text">
      {/* dvh (via .app-screen) and the safe-area insets keep the primary action on screen on phones. */}
      <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-3 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-[max(env(safe-area-inset-top),12px)] sm:gap-6 sm:px-6 sm:pb-8 lg:pt-10 [@media(max-height:700px)]:gap-2">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <AuthBrand className="[&_span:first-child]:size-10 [&_span:last-child]:text-lg" />
          {topAction}
        </div>
        {step ? <AuthStepper steps={GARMIN_STEPS.map((label) => t(label))} current={step} title={t('Garmin connection')} /> : null}
        <main className={cn('flex min-w-0 flex-1 flex-col justify-center gap-3 sm:gap-5', className)}>
          {children}
        </main>
        <AuthFooterLinks lead={footerLead} />
      </div>
    </div>
  );
}

/** Shown while the Garmin screens check the connection: the stopwatch fills while the line is revealed. */
export function GarminVerifying() {
  const label = t('Verifying your Garmin connection…');
  return (
    <GarminScreenFrame className="items-center">
      <div role="status" aria-live="polite" aria-label={label} className="flex justify-center">
        <BrandNameReveal name={label} loop className="text-[18px]" />
      </div>
    </GarminScreenFrame>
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
export function GarminStateIcon({ children, tone = 'accent', size = 72, className }: { children: ReactNode; tone?: Tone; size?: number; className?: string }) {
  const style = TONE_STYLE[tone];
  return (
    <span
      className={cn('grid shrink-0 place-items-center rounded-full [&_svg]:h-[42%] [&_svg]:w-[42%]', className)}
      style={{ width: size, height: size, color: style.color, background: style.background, boxShadow: `inset 0 0 0 1px ${style.ring}, 0 12px 36px -12px ${style.ring}` }}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}
