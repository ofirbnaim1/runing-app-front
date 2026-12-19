"use client";

import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { Drawer } from "vaul";
import { CheckIcon, ChevronDownIcon } from "lucide-react";

import { cn } from "./utils";
import { FitOneLine } from "../brand/FitOneLine";
import { t } from "../../i18n/i18n.ts";

/**
 * The one dropdown of the app (docs/ui-conventions.md 5.2). Controlled, with an API close to a native
 * select: value / onChange(value) / options / placeholder / aria-label / name.
 * Desktop (min-width 768px and a fine pointer): a popover next to the trigger. Otherwise a bottom sheet.
 */
export type AppSelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
  /** Small secondary text under the label. */
  hint?: string;
  /** Options with the same group are listed under a heading. */
  group?: string;
};

export type AppSelectProps = {
  value: string;
  onChange: (value: string) => void;
  /** Either pass `options`, or native-style <option>/<optgroup> children (converted by optionsFromChildren). */
  options?: readonly AppSelectOption[];
  children?: React.ReactNode;
  placeholder?: string;
  "aria-label"?: string;
  /** Becomes a hidden input so the control still works inside a native form. */
  name?: string;
  id?: string;
  disabled?: boolean;
  invalid?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  className?: string;
  /** Default: shown when there are more than 8 options. */
  searchable?: boolean;
  /** The chosen label shrinks to fit (FitOneLine) instead of "…": for names of people, clubs and workouts. */
  fitLabel?: boolean;
  "data-testid"?: string;
};

export const APP_SELECT_SEARCH_THRESHOLD = 8;
export const APP_SELECT_DESKTOP_QUERY = "(min-width: 768px) and (pointer: fine)";

/** Hebrew-friendly search text: no niqqud / cantillation, lower case, trimmed. */
export function normalizeSearchText(text: string): string {
  return text.normalize("NFC").replace(/[֑-ׇ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function shouldShowSearch(optionCount: number, searchable?: boolean): boolean {
  return searchable ?? optionCount > APP_SELECT_SEARCH_THRESHOLD;
}

export function filterOptions(options: readonly AppSelectOption[], query: string): AppSelectOption[] {
  const needle = normalizeSearchText(query);
  if (!needle) return [...options];
  return options.filter((option) => normalizeSearchText(`${option.label} ${option.hint ?? ""}`).includes(needle));
}

function nodeText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) return nodeText(node.props.children);
  return "";
}

/** Turns native-style <option> / <optgroup> children (also inside fragments and .map arrays) into options. */
export function optionsFromChildren(children: React.ReactNode, group?: string): AppSelectOption[] {
  const out: AppSelectOption[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    const props = child.props as {
      value?: string | number;
      disabled?: boolean;
      label?: string;
      children?: React.ReactNode;
    };
    if (child.type === "option") {
      const label = nodeText(props.children);
      out.push({ value: props.value === undefined ? label : String(props.value), label, disabled: props.disabled, group });
    } else if (child.type === "optgroup") {
      out.push(...optionsFromChildren(props.children, props.label));
    } else if (child.type === React.Fragment) {
      out.push(...optionsFromChildren(props.children, group));
    }
  });
  return out;
}

function subscribeDesktop(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(APP_SELECT_DESKTOP_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function getDesktopSnapshot() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia(APP_SELECT_DESKTOP_QUERY).matches;
}

function useIsDesktop() {
  return React.useSyncExternalStore(subscribeDesktop, getDesktopSnapshot, () => false);
}

type ListProps = {
  options: readonly AppSelectOption[];
  value: string;
  onPick: (value: string) => void;
  showSearch: boolean;
  listId: string;
  label: string;
  rowClass: string;
};

function OptionList({ options, value, onPick, showSearch, listId, label, rowClass }: ListProps) {
  const selectedIndex = options.findIndex((option) => option.value === value);
  const grouped = options.some((option) => option.group);
  const groups: Array<{ heading?: string; items: Array<{ option: AppSelectOption; index: number }> }> = [];
  options.forEach((option, index) => {
    const heading = grouped ? option.group : undefined;
    let bucket = groups.find((candidate) => candidate.heading === heading);
    if (!bucket) {
      bucket = { heading, items: [] };
      groups.push(bucket);
    }
    bucket.items.push({ option, index });
  });

  const renderItem = ({ option, index }: { option: AppSelectOption; index: number }) => {
    const selected = option.value === value;
    return (
      <Command.Item
        key={`${index}:${option.value}`}
        value={String(index)}
        disabled={option.disabled}
        onSelect={() => onPick(option.value)}
        className={cn(
          "flex cursor-pointer select-none items-center gap-2 rounded-lg px-3 text-start text-g-text outline-none",
          "data-[selected=true]:bg-white/10 data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-40",
          rowClass,
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate">{option.label}</span>
          {option.hint ? <span className="g-small g-muted block truncate">{option.hint}</span> : null}
        </span>
        {selected ? <CheckIcon aria-hidden="true" className="size-4 shrink-0 text-g-accent" /> : null}
      </Command.Item>
    );
  };

  return (
    <Command
      label={label}
      dir="rtl"
      defaultValue={selectedIndex >= 0 ? String(selectedIndex) : undefined}
      filter={(item, search) => {
        const option = options[Number(item)];
        return option && filterOptions([option], search).length > 0 ? 1 : 0;
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <Command.Input
        // Not searchable: the input still owns keyboard focus (arrows, type-ahead) but is invisible.
        aria-label={showSearch ? t("Search") : label}
        placeholder={showSearch ? t("Search") : undefined}
        data-app-select-search="true"
        className={
          showSearch
            ? "mb-2 h-11 w-full shrink-0 rounded-lg border border-g-hair bg-black/30 px-3 text-base text-g-text outline-none placeholder:text-g-muted focus-visible:border-g-accent/50"
            : "sr-only"
        }
      />
      <Command.List id={listId} aria-label={label} data-vaul-no-drag="" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <Command.Empty className="px-3 py-4 text-center text-g-muted">{t("No results found")}</Command.Empty>
        {groups.map((group, groupIndex) =>
          group.heading ? (
            <Command.Group
              key={`g:${groupIndex}`}
              heading={group.heading}
              className="[&_[cmdk-group-heading]]:g-label [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5"
            >
              {group.items.map(renderItem)}
            </Command.Group>
          ) : (
            <React.Fragment key={`g:${groupIndex}`}>{group.items.map(renderItem)}</React.Fragment>
          ),
        )}
      </Command.List>
    </Command>
  );
}

export const AppSelect = React.forwardRef<HTMLButtonElement, AppSelectProps>(function AppSelect(
  {
    value,
    onChange,
    options: optionsProp,
    children,
    placeholder,
    "aria-label": ariaLabel,
    name,
    id,
    disabled,
    invalid,
    "aria-invalid": ariaInvalid,
    "aria-describedby": ariaDescribedBy,
    className,
    searchable,
    fitLabel,
    "data-testid": testId,
  },
  ref,
) {
  const options = optionsProp ?? optionsFromChildren(children);
  const [open, setOpen] = React.useState(false);
  const isDesktop = useIsDesktop();
  const reactId = React.useId();
  const listId = `${reactId}-list`;
  const selected = options.find((option) => option.value === value);
  const label = ariaLabel ?? placeholder ?? t("Select an option");
  const showSearch = shouldShowSearch(options.length, searchable);

  const pick = (next: string) => {
    setOpen(false);
    if (next !== value) onChange(next);
  };

  const trigger = (
    <button
      ref={ref}
      id={id}
      type="button"
      role="combobox"
      aria-label={ariaLabel}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? listId : undefined}
      aria-invalid={invalid || ariaInvalid || undefined}
      aria-describedby={ariaDescribedBy}
      disabled={disabled}
      data-testid={testId}
      data-state={open ? "open" : "closed"}
      onKeyDown={(event) => {
        if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
          event.preventDefault();
          setOpen(true);
        }
      }}
      onClick={isDesktop ? undefined : () => setOpen(true)}
      className={cn(
        "g-input flex h-11 cursor-pointer items-center justify-between gap-2 text-start [@media(pointer:fine)]:h-10",
        "disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-red-400/60",
        className,
      )}
    >
      {fitLabel && selected ? (
        // A person's name is never cut with "…": it shrinks to one line, down to 12px (rules §3).
        <FitOneLine minPx={12} className="min-w-0 flex-1 text-g-text">{selected.label}</FitOneLine>
      ) : (
        <span className={cn("min-w-0 flex-1 truncate", selected ? "text-g-text" : "text-g-muted")}>
          {selected ? selected.label : (placeholder ?? "")}
        </span>
      )}
      <ChevronDownIcon aria-hidden="true" className={cn("size-4 shrink-0 text-g-muted transition-transform", open && "rotate-180")} />
    </button>
  );

  const hidden = name ? <input type="hidden" name={name} value={value} /> : null;

  if (isDesktop) {
    return (
      <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
        {hidden}
        <PopoverPrimitive.Trigger asChild>{trigger}</PopoverPrimitive.Trigger>
        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Content
            dir="rtl"
            align="start"
            sideOffset={6}
            collisionPadding={12}
            data-app-select-surface="popover"
            onOpenAutoFocus={(event) => {
              // Focus the (possibly invisible) search input so arrows, Home/End and type-ahead work.
              event.preventDefault();
              const input = (event.currentTarget as HTMLElement | null)?.querySelector<HTMLInputElement>("[data-app-select-search]");
              input?.focus();
            }}
            style={{
              width: "var(--radix-popover-trigger-width)",
              minWidth: 220,
              maxHeight: "min(320px, var(--radix-popover-content-available-height))",
            }}
            className="z-[80] flex flex-col rounded-[var(--g-r-md)] border border-[var(--g-hair-strong)] bg-[var(--g-surface-popover)] p-1.5 text-base text-g-text shadow-[var(--g-lift-solid)] outline-none"
          >
            <OptionList
              options={options}
              value={value}
              onPick={pick}
              showSearch={showSearch}
              listId={listId}
              label={label}
              rowClass="h-10"
            />
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>
    );
  }

  return (
    <>
      {hidden}
      {trigger}
      {/* repositionInputs={false}: see BottomSheet. The search field opened the keyboard, and on iOS its closing left
          vaul's fixed height/bottom on the sheet, so taps on the options landed elsewhere. */}
      <Drawer.Root open={open} onOpenChange={setOpen} repositionInputs={false}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-[80] bg-black/60" />
          <Drawer.Content
            dir="rtl"
            data-app-select-surface="sheet"
            aria-describedby={undefined}
            style={{ maxHeight: "85dvh", paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}
            className="fixed inset-x-0 bottom-0 z-[80] flex flex-col rounded-t-[var(--g-r-lg)] border border-b-0 border-[var(--g-hair-strong)] bg-[var(--g-surface-popover)] px-3 pt-2 text-base text-g-text outline-none"
          >
            <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-10 shrink-0 rounded-full bg-white/25" />
            <Drawer.Title className="g-h3 mb-2 shrink-0 px-1">{label}</Drawer.Title>
            <OptionList
              options={options}
              value={value}
              onPick={pick}
              showSearch={showSearch}
              listId={listId}
              label={label}
              rowClass="h-12"
            />
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
});
