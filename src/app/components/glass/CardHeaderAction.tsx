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
 * THE card-level action: a purple text link with a chevron, in the card header row at the corner opposite
 * the title (top-left in RTL). Every card uses this one component for "Workout details", "Edit", "+ Goal",
 * "All", "Progress" and the like, so size, colour, underline, chevron and position never drift.
 * The visual height is the text line; the 44px touch target comes from min-height (the row pulls it back with -my-1).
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

type CardHeaderProps = {
  title: ReactNode;
  id?: string;
  /** Heading element; h2 for a card, h3 inside a card. */
  as?: 'h2' | 'h3';
  titleClassName?: string;
  className?: string;
  /** The top-left cluster: an optional status tag first (it sits to the right of the link), then the CardHeaderAction. */
  children?: ReactNode;
};

/** The card header row: title at the start (top-right in RTL), CardHeaderAction cluster at the end (top-left). */
export function CardHeader({ title, id, as: Heading = 'h2', titleClassName = 'g-label', className, children }: CardHeaderProps) {
  return (
    <div className={cn('-my-1 flex min-w-0 items-center justify-between gap-3', className)} data-card-header="">
      <Heading id={id} className={cn(titleClassName, 'm-0 min-w-0 break-words')}>{title}</Heading>
      {children ? <div className="flex shrink-0 items-center gap-2">{children}</div> : null}
    </div>
  );
}
