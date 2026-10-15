import { cn } from "./ui/utils";
import { t } from "../i18n/i18n.ts";

type LoadingStateProps = {
  variant?: "screen" | "inline";
  className?: string;
  cardClassName?: string;
  textClassName?: string;
  label?: string;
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

/** Full-screen (route / session) loader on the Glass surface. In-page loaders use GlassLoadingState. */
export function LoadingState({
  variant = "screen",
  className,
  cardClassName,
  textClassName,
  label,
}: LoadingStateProps) {
  const text = label ?? t("Loading...");
  if (variant === "inline") {
    return (
      <div
        className={cn("inline-flex items-center gap-2", className)}
        aria-live="polite"
        aria-busy="true"
        role="status"
      >
        <LoadingVisual />
        <span className={cn("g-small g-muted", textClassName)}>{text}</span>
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
      <div className={cn("g-glass g-card g-state aspect-square w-full max-w-[9.5rem] p-5", cardClassName)}>
        <LoadingVisual />
        <p className={cn("g-small g-sub m-0", textClassName)}>{text}</p>
      </div>
    </div>
  );
}
