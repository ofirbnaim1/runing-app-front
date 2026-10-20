import { cn } from "./ui/utils";
import { t } from "../i18n/i18n.ts";
import { BrandRunner } from "./brand/BrandRunner";
import { useTopLoadingBar } from "./brand/TopLoadingBar";

type LoadingStateProps = {
  variant?: "screen" | "inline";
  className?: string;
  cardClassName?: string;
  textClassName?: string;
  label?: string;
};

/** Full-screen (route / session) loader on the Glass surface. In-page loaders use GlassLoadingState. */
export function LoadingState({
  variant = "screen",
  className,
  cardClassName,
  textClassName,
  label,
}: LoadingStateProps) {
  const text = label ?? t("Loading...");
  useTopLoadingBar(variant === "screen");
  if (variant === "inline") {
    return (
      <div
        className={cn("rc-delayed inline-flex items-center gap-2", className)}
        aria-live="polite"
        aria-busy="true"
        role="status"
      >
        <BrandRunner size="sm" />
        <span className={cn("g-small g-muted", textClassName)}>{text}</span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rc-delayed fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] top-0 z-20 lg:bottom-0 flex items-center justify-center overflow-hidden px-4 pt-[env(safe-area-inset-top)]",
        className,
      )}
      aria-live="polite"
      aria-busy="true"
      role="status"
    >
      <div className={cn("g-glass g-card g-state aspect-square w-full max-w-[9.5rem] p-5", cardClassName)}>
        <BrandRunner />
        <p className={cn("g-small g-sub m-0", textClassName)}>{text}</p>
      </div>
    </div>
  );
}
