import type { ReactNode } from 'react';
import { cn } from '../ui/utils';

export type PageHeaderProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Small uppercase line above the title. */
  eyebrow?: ReactNode;
  /** Buttons / links on the right (wrap under the title on narrow screens). */
  actions?: ReactNode;
  /** Rendered above everything, e.g. <PageBackNavigation />. */
  leading?: ReactNode;
  className?: string;
  titleId?: string;
};

export function PageHeader({ title, subtitle, eyebrow, actions, leading, className, titleId }: PageHeaderProps) {
  return (
    <header className={cn('flex min-w-0 flex-col gap-3', className)} data-glass="page-header">
      {leading}
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          {eyebrow ? <span className="g-label">{eyebrow}</span> : null}
          <h1 className="g-h1 break-words" id={titleId}>{title}</h1>
          {subtitle ? <p className="g-sub g-body m-0">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex min-w-0 flex-wrap items-center gap-2.5">{actions}</div> : null}
      </div>
    </header>
  );
}
