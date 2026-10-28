import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Link } from 'react-router';
import { cn } from '../ui/utils';

type CardHeaderActionProps = {
  children: ReactNode;
  /** Navigates (renders a Link). Without it the action is a button that calls onClick. */
  to?: string;
  state?: unknown;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
  'data-testid'?: string;
};

/**
 * THE card-level action: a purple text link with a chevron, placed in a CardFooter at the card's bottom corner
 * (bottom-left in RTL, bottom-right in LTR). Every card uses this one component for "Workout details", "Edit",
 * "+ Goal", "All", "Progress" and the like, so size, colour, underline, chevron and position never drift.
 * The visual height is the text line; the 44px touch target comes from min-height (CardFooter pulls it back with -mb-1).
 */
export function CardHeaderAction({ children, to, state, onClick, disabled, className, ...rest }: CardHeaderActionProps) {
  const classes = cn(
    'g-link inline-flex min-h-[44px] shrink-0 items-center gap-0.5 whitespace-nowrap t-small',
    !to && 'cursor-pointer border-0 bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-50',
    className,
  );
  const chevron = <ChevronLeft aria-hidden="true" className="h-4 w-4 shrink-0 ltr:rotate-180" />;
  if (to) {
    return (
      <Link to={to} state={state} className={classes} {...rest}>
        {children}
        {chevron}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={classes} {...rest}>
      {children}
      {chevron}
    </button>
  );
}

/** The quiet chevron beside a card title: the whole card (or its header row) opens somewhere. Decoration only. */
export function CardChevron({ className }: { className?: string }) {
  return <ChevronLeft aria-hidden="true" className={cn('h-4 w-4 shrink-0 text-g-muted opacity-70 ltr:rotate-180', className)} data-card-chevron="" />;
}

type CardHeaderProps = {
  title: ReactNode;
  id?: string;
  /** Heading element; h2 for a card, h3 inside a card. */
  as?: 'h2' | 'h3';
  titleClassName?: string;
  className?: string;
  /** The top-left cluster, normally a status tag only. The card-level action link goes in a CardFooter instead. */
  children?: ReactNode;
};

/** The card header row: title at the start (top-right in RTL), optional status tag at the end (top-left). */
export function CardHeader({ title, id, as: Heading = 'h2', titleClassName = 'g-label', className, children }: CardHeaderProps) {
  return (
    <div className={cn('-my-1 flex min-w-0 items-center justify-between gap-3', className)} data-card-header="">
      <Heading id={id} className={cn(titleClassName, 'm-0 min-w-0 break-words')}>{title}</Heading>
      {children ? <div className="flex shrink-0 items-center gap-2">{children}</div> : null}
    </div>
  );
}

/** The card footer row: holds the CardHeaderAction at the end side (bottom-left in RTL, bottom-right in LTR). */
export function CardFooter({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('-mb-1 flex min-w-0 justify-end', className)} data-card-footer="">
      {children}
    </div>
  );
}
