import { cn } from "./ui/utils";
import { t } from "../i18n/i18n.ts";
import { InlineSkeleton, ScreenSkeleton } from "./brand/LoadingSkeleton";
import { useTopLoadingBar } from "./brand/TopLoadingBar";

type LoadingStateProps = {
  variant?: "screen" | "inline";
  className?: string;
  label?: string;
};

/** Full-screen (route / session) loader: the top bar plus a screen skeleton. In-page loaders use GlassLoadingState. */
export function LoadingState({
  variant = "screen",
  className,
  label,
}: LoadingStateProps) {
  const text = label ?? t("Loading...");
  useTopLoadingBar(variant === "screen");
  if (variant === "inline") {
    return (
      <div
        className={cn("rc-delayed flex w-full", className)}
        aria-live="polite"
        aria-busy="true"
        role="status"
      >
        <InlineSkeleton />
        <span className="sr-only">{text}</span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rc-delayed fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] top-0 z-20 lg:bottom-0 overflow-hidden px-4 pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:pt-8",
        className,
      )}
      aria-live="polite"
      aria-busy="true"
      role="status"
    >
      <ScreenSkeleton />
      <p className="sr-only">{text}</p>
    </div>
  );
}
