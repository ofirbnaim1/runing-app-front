import { cn } from '../ui/utils';

/**
 * L4 + P2: loading is shown as the shape of the screen (milky cards with shimmering lines) under the top progress
 * bar, with no logo or runner. The runner only writes the app name on the boot splash.
 * Every variant fades in after 250ms (rc-delayed), so a fast load shows only the top bar.
 */

function Line({ className }: { className?: string }) {
  return <span className={cn('g-skeleton h-3', className)} />;
}

function CardSkeleton({ lines = 3, className }: { lines?: number; className?: string }) {
  const widths = ['w-2/5', 'w-11/12', 'w-3/4', 'w-1/2'];
  return (
    <div className={cn('g-glass g-card flex flex-col gap-3 p-5', className)}>
      <Line className="h-4 w-1/3" />
      {widths.slice(1, lines).map((width) => <Line key={width} className={width} />)}
    </div>
  );
}

/** A whole screen: title, subtitle and a column of cards. */
export function ScreenSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4" aria-hidden="true">
      <div className="flex flex-col gap-2 pb-1">
        <Line className="h-7 w-2/5 max-w-[12rem]" />
        <Line className="w-3/5 max-w-[18rem]" />
      </div>
      <CardSkeleton lines={4} className="min-h-[9rem]" />
      <CardSkeleton />
      <CardSkeleton lines={2} />
    </div>
  );
}

/** One section of a screen that is still loading. */
export function BlockSkeleton() {
  return (
    <div className="flex w-full flex-col gap-3" aria-hidden="true">
      <CardSkeleton lines={4} />
      <CardSkeleton lines={2} />
    </div>
  );
}

/** A row inside a card, e.g. a list that is still loading. */
export function InlineSkeleton({ className }: { className?: string }) {
  return (
    <span className={cn('flex w-full min-w-[8rem] flex-col gap-2', className)} aria-hidden="true">
      <Line className="w-3/4" />
      <Line className="w-1/2" />
    </span>
  );
}
