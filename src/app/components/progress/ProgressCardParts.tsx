// Shared layout of the Progress cards: the runner's question, the title, a short lead sentence, small tiles
// and the purple corner link. Every card is one milky GlassCard.
import { useId, type ReactNode } from 'react';
import { CardHeaderAction, GlassCard } from '../glass';
import { cn } from '../ui/utils';

type ProgressCardProps = {
  /** The runner's question the card answers ("Am I keeping to the plan?"). */
  question?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  /** Beside the title (the "i" button). */
  aside?: ReactNode;
  className?: string;
  testId?: string;
  children: ReactNode;
};

export function ProgressCard({ question, title, sub, aside, className, testId, children }: ProgressCardProps) {
  const titleId = useId();
  return (
    <GlassCard as="section" aria-labelledby={titleId} className={cn('flex min-w-0 flex-col gap-3.5', className)} data-testid={testId}>
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          {question ? <span className="text-[14px] font-semibold tracking-[.02em] text-g-accent lg:text-[15px]">{question}</span> : null}
          <h2 id={titleId} className="m-0 text-[18px] font-bold leading-snug text-g-text lg:text-[20px]">{title}</h2>
          {sub ? <span className="text-[14px] text-g-muted lg:text-[15px]">{sub}</span> : null}
        </div>
        {aside}
      </div>
      {children}
    </GlassCard>
  );
}

/** The one-sentence answer under a card title; <b> marks the key phrase. */
export function ProgressLead({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('m-0 text-[16px] leading-relaxed text-g-text-2 lg:text-[17px] [&_b]:font-semibold [&_b]:text-g-text', className)}>{children}</p>;
}

/** A small number tile inside a card. */
export function ProgressTile({ label, children, testId }: { label: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <GlassCard variant="tile" padding="none" className="flex min-w-0 flex-col gap-0.5 px-3 py-2.5" data-testid={testId}>
      <span className="text-[14px] text-g-muted lg:text-[15px]">{label}</span>
      <span className="g-num text-[21px] font-semibold leading-tight text-g-text lg:text-[22px]">{children}</span>
    </GlassCard>
  );
}

/** "12 km" inside a tile: the number big, the unit small. */
export function TileUnit({ children }: { children: ReactNode }) {
  return <small className="ms-1 text-[14px] font-normal text-g-muted">{children}</small>;
}

/** The card's action, in the bottom corner (purple chevron link). */
export function ProgressCardLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <div className="-mb-2 flex justify-end">
      <CardHeaderAction to={to}>{children}</CardHeaderAction>
    </div>
  );
}

/** A quiet in-card message (no data yet, too few runs). */
export function ProgressNote({ children }: { children: ReactNode }) {
  return (
    <GlassCard variant="tile" padding="none" className="px-3.5 py-3 text-[15px] leading-relaxed text-g-text-2 lg:text-[16px]">
      {children}
    </GlassCard>
  );
}
