import { Card } from "./ui/card";
import { cn } from "./ui/utils";

type LoadingStateProps = {
  variant?: "screen" | "inline";
  className?: string;
  cardClassName?: string;
  textClassName?: string;
};

function LoadingVisual() {
  return (
    <div className="loading-pulse-visual" aria-hidden="true">
      <svg
        className="loading-pulse-svg"
        viewBox="0 0 120 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path className="loading-pulse-baseline" d="M6 24H114" />
        <path
          className="loading-pulse-line"
          d="M8 24H26L34 16L41 30L49 12L58 24H69L77 19L84 24H112"
        />
      </svg>
    </div>
  );
}

export function LoadingState({
  variant = "screen",
  className,
  cardClassName,
  textClassName,
}: LoadingStateProps) {
  if (variant === "inline") {
    return (
      <div
        className={cn("inline-flex items-center gap-2 text-sm text-zinc-400", className)}
        aria-live="polite"
        aria-busy="true"
        role="status"
      >
        <LoadingVisual />
        <span className={cn("text-sm text-zinc-400", textClassName)}>Loading...</span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] top-0 z-20 lg:bottom-0 flex items-center justify-center overflow-hidden px-4 pt-[env(safe-area-inset-top)]",
        className,
      )}
      aria-live="polite"
      aria-busy="true"
      role="status"
    >
      <Card
        className={cn(
          "flex aspect-square w-full max-w-[9.5rem] flex-col items-center justify-center rounded-2xl border-zinc-800 bg-zinc-900/60 p-5 text-center shadow-[0_16px_40px_rgba(0,0,0,0.24)]",
          cardClassName,
        )}
      >
        <LoadingVisual />
        <p className={cn("mt-3 text-sm text-zinc-300", textClassName)}>Loading...</p>
      </Card>
    </div>
  );
}
