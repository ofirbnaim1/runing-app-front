"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Drawer } from "vaul";
import { XIcon } from "lucide-react";

import { cn } from "./utils";
import { t } from "../../i18n/i18n.ts";

/**
 * The one popup of the app. A phone (or any touch screen) gets a bottom sheet (vaul): handle, drag to close,
 * max-height 85dvh, safe-area padding. Desktop (min-width 768px and a fine pointer) gets a centred dialog.
 * Both share the `g-sheet` skin, the same header (title + optional description) and the same footer.
 * Use it for forms, pickers and confirmations. Menus of actions stay DropdownMenu, choices stay AppSelect.
 */
export const BOTTOM_SHEET_DESKTOP_QUERY = "(min-width: 768px) and (pointer: fine)";

export type BottomSheetSize = "sm" | "md" | "lg" | "xl" | "wide";

const DESKTOP_WIDTH: Record<BottomSheetSize, string> = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-3xl",
  // A fixed-height column dialog for side-by-side panels that must not scroll (the coach forecast, 2026-11-08):
  // the body gets a definite height, so each panel scrolls inside itself when its list is long.
  wide: "max-w-6xl h-[min(calc(100dvh-2rem),46rem)] max-h-[calc(100dvh-2rem)]",
};

function subscribe(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(BOTTOM_SHEET_DESKTOP_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function getSnapshot() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia(BOTTOM_SHEET_DESKTOP_QUERY).matches;
}

/**
 * A layer portaled to <body> above an open sheet (e.g. the chat message menu) marks itself data-sheet-keep:
 * a tap there must neither close the sheet nor be swallowed by it.
 */
const SHEET_KEEP_ATTR = "data-sheet-keep";
function isKeptLayer(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(`[${SHEET_KEEP_ATTR}]`));
}

/**
 * The phone sheet's tray: a slot between the scrolling body and the footer where a field docks its own
 * keypad (DurationField), like a keyboard. Docking there keeps the list's height fixed, so opening or
 * closing the keypad never moves a row under the finger. null outside a phone sheet (the keypad then
 * opens under its field).
 */
export const SheetTrayContext = React.createContext<HTMLDivElement | null>(null);

export function useIsDesktopDialog(): boolean {
  return React.useSyncExternalStore(subscribe, getSnapshot, () => false);
}

export type BottomSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  /** Buttons row under the body (primary action last in the DOM = leftmost in RTL). */
  footer?: React.ReactNode;
  size?: BottomSheetSize;
  /** Block closing by drag / outside click / Esc (e.g. while saving). */
  dismissible?: boolean;
  /** Desktop: focus the dialog itself on opening, not its first control (whose tip would cover the content). */
  focusDialog?: boolean;
  /** Phone: a ✕ in the header as well as the handle, for a sheet people open and leave often (the athlete peek). */
  closeButton?: boolean;
  /**
   * Computer only: a full-height side drawer (inline-end) instead of a centred dialog. The page behind stays
   * live (no overlay, clicks pass through), so the list can swap the drawer's content; it closes with its ✕ / Esc.
   */
  side?: boolean;
  className?: string;
  "data-testid"?: string;
};

export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = "md",
  focusDialog = false,
  closeButton = false,
  side = false,
  dismissible = true,
  className,
  "data-testid": testId,
}: BottomSheetProps) {
  const isDesktop = useIsDesktopDialog();
  const [tray, setTray] = React.useState<HTMLDivElement | null>(null);

  const header = (
    <div className={cn("flex min-w-0 flex-col gap-1 text-start", closeButton && !isDesktop ? "pe-11" : side ? "pe-14" : "pe-8")}>
      {isDesktop ? (
        <DialogPrimitive.Title className="g-h3 break-words">{title}</DialogPrimitive.Title>
      ) : (
        <Drawer.Title className="g-h3 break-words">{title}</Drawer.Title>
      )}
      {description ? (
        isDesktop ? (
          <DialogPrimitive.Description className="g-small g-muted m-0 break-words">{description}</DialogPrimitive.Description>
        ) : (
          <Drawer.Description className="g-small g-muted m-0 break-words">{description}</Drawer.Description>
        )
      ) : isDesktop ? (
        <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
      ) : (
        <Drawer.Description className="sr-only">{title}</Drawer.Description>
      )}
    </div>
  );

  const body = (
    <>
      {header}
      {children ? <div className="g-sheet-body mt-3 min-w-0">{children}</div> : null}
      {footer ? <div className="g-sheet-footer">{footer}</div> : null}
    </>
  );

  if (isDesktop && side) {
    return (
      <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} modal={false}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Content
            dir="rtl"
            data-sheet="side"
            data-testid={testId}
            onInteractOutside={(event) => event.preventDefault()}
            onFocusOutside={(event) => event.preventDefault()}
            onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}
            className={cn(
              "g-sheet data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-y-2.5 end-2.5 z-[80] flex w-[480px] max-w-[calc(100%-1.25rem)] min-w-0 flex-col overflow-hidden rounded-[18px] p-6 shadow-[0_30px_80px_-10px_rgba(0,0,0,0.8)] outline-none",
              className,
            )}
          >
            {body}
            <DialogPrimitive.Close className="g-icon-btn absolute end-3 top-3" aria-label={t("Close")} data-testid={testId ? `${testId}-close` : undefined}>
              <XIcon aria-hidden="true" />
            </DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    );
  }

  if (isDesktop) {
    return (
      <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-[80] bg-black/60" />
          <DialogPrimitive.Content
            dir="rtl"
            data-sheet="dialog"
            data-testid={testId}
            onInteractOutside={(event) => { if (!dismissible || isKeptLayer(event.target)) event.preventDefault(); }}
            onEscapeKeyDown={dismissible ? undefined : (event) => event.preventDefault()}
            onOpenAutoFocus={focusDialog ? (event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); } : undefined}
            className={cn(
              "g-sheet data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed left-1/2 top-1/2 z-[80] flex max-h-[min(85dvh,52rem)] w-[calc(100vw-2rem)] min-w-0 -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[var(--g-r-lg)] p-6 outline-none",
              DESKTOP_WIDTH[size],
              className,
            )}
          >
            {body}
            {dismissible ? (
              <DialogPrimitive.Close className="g-icon-btn absolute end-3 top-3" aria-label={t("Close")}>
                <XIcon aria-hidden="true" />
              </DialogPrimitive.Close>
            ) : null}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    );
  }

  return (
    // handleOnly: only the handle drags the sheet closed. Without it vaul captured the pointer on every tap
    // inside the sheet and a quick downward flick at the top of the body (chips, calendar, a row header)
    // threw the person out mid-form (2026-10-31 owner bug on the Add-goal sheet).
    // repositionInputs={false}: vaul otherwise pins a fixed height and bottom on the sheet while the keyboard is
    // open, and on iOS the keyboard closing left them stale, so the buttons were drawn in one place and hit in
    // another (2026-11-01 owner bug: dead ביטול / שמירה on the Add-goal sheet after typing the name). The sheet
    // has its own scrolling body, and Safari scrolls the focused field into view by itself.
    <Drawer.Root open={open} onOpenChange={onOpenChange} dismissible={dismissible} handleOnly repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-[80] bg-black/60" />
        <Drawer.Content
          dir="rtl"
          data-sheet="sheet"
          data-testid={testId}
          onPointerDownOutside={(event) => { if (isKeptLayer(event.target)) event.preventDefault(); }}
          style={{ maxHeight: "85dvh", paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
          className={cn(
            "g-sheet fixed inset-x-0 bottom-0 z-[80] flex min-w-0 flex-col overflow-hidden rounded-t-[var(--g-r-lg)] border-b-0 px-4 pt-2 outline-none",
            className,
          )}
        >
          {/* preventCycle: a tap on the handle does nothing (vaul would close a non-dismissible sheet). */}
          <Drawer.Handle aria-hidden="true" preventCycle className="g-sheet-handle" />
          <SheetTrayContext.Provider value={tray}>
            {header}
            {children ? <div className="g-sheet-body mt-3 min-w-0">{children}</div> : null}
            {/* The tray: a docked keypad renders here, outside the scrolling body, so the list never jumps. */}
            <div ref={setTray} className="g-sheet-tray" data-vaul-no-drag="" />
            {footer ? <div className="g-sheet-footer">{footer}</div> : null}
          </SheetTrayContext.Provider>
          {closeButton && dismissible ? (
            <Drawer.Close className="g-icon-btn g-sheet-close" aria-label={t("Close")} data-testid={testId ? `${testId}-close` : undefined}>
              <XIcon aria-hidden="true" />
            </Drawer.Close>
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
