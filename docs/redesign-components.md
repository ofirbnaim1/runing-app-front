# Redesign foundation components (wave 0, track A)

Shared building blocks for the redesigned screens. Binding rules: `docs/ui-conventions.md`. All strings go through i18n; all colours by meaning come from `src/app/utils/statusTone.ts`.

Import everything visual from `src/app/components/glass` (index re-exports): `PageHeader`, `StatusChip`, `WorkoutRow`, `DateNavigator`, `BottomSheet`, plus the existing `GlassCard`, `StatTile`, `ToneBadge`, `AppSelect`...

## Type scale (tokens, `src/styles/glass.css`)

One scale, read by the component classes and by Tailwind's `text-xs/sm/base` (`--text-*`). Mobile (< 1024px) keeps the existing sizes; 1024px+ and 1600px+ grow. Floor: 12px everywhere, secondary text >= 13px on desktop.

| token | mobile | 1024+ | 1600+ | used by |
| --- | --- | --- | --- | --- |
| `--t-caption` | 12 | 13 | 14 | `.g-label`, `.g-unit`, `.g-badge`, field labels, table headers |
| `--t-small` | 13 | 14 | 15 | `.g-small`, `.g-link`, `.g-hint`, chips, segmented control |
| `--t-cell` | 13.5 | 15 | 16 | `.g-table td` |
| `--t-btn` / `--t-btn-sm` | 13.5 / 12.5 | 15 / 14 | 16 / 15 | `.g-btn`, `.g-btn-sm`, `.g-input`, `.g-field input`, search field |
| `--t-body` | 14 | 16 | 17 | `.g-body`, `body` |
| `--t-lead` | 15 | 17 | 18 | lead paragraph, date navigator label |
| `--t-h3` / `--t-h2` / `--t-h1` | 15 / 21 / 28 | 18 / 24 / 32 | 20 / 26 / 36 | `.g-h3` / `.g-h2` / `.g-h1` |

Deviation from `ui-conventions` 5.3: mobile body stays 14 (not 15) and h3 stays 15 (not 17) because the owner approved "mobile keeps the current scale".

In markup never write `text-[11.5px]`..`text-[13.5px]`: use `t-caption`, `t-small`, `t-cell`, `t-body`, `t-lead` (plain classes, unlayered: they win over Tailwind `text-*`, so do not combine them with responsive `sm:text-*` on the same element). A guard test (`foundation-components.test.ts`) fails on any `text-[Npx]` below 14px.

## Spacing rule

8px grid. Between sections `var(--g-space-section)` (16px mobile, 20px at 1024+), inside a card `var(--g-space-card)` (12px), title to content 8px. Use `.g-page-stack` for a screen's vertical stack and `.g-card-stack` inside a card instead of ad-hoc `gap-*`. Tokens: `--g-space-1..5` (4, 8, 12, 16, 24).

## Surfaces

`GlassCard` (milky card, `docs/ui-conventions.md` 5.1) for all content; `variant="tile"` (or the `g-tile` class) for an inner surface; `variant="solid"` only for overlap/performance. Do not hand-write `rounded-xl border bg-white/5`. Glass blur only for the menu, bars and sheets.

## PageHeader

`import { PageHeader } from '../components/glass'`

| prop | type | notes |
| --- | --- | --- |
| `title` | `ReactNode` | Must equal the menu label of the screen. Rendered as the one `<h1 class="g-h1 g-page-title">`. |
| `subtitle` | `ReactNode?` | One line under the title. |
| `eyebrow` | `ReactNode?` | Small label above the title. |
| `actions` | `ReactNode?` | Buttons beside the title; wrap under it on narrow screens. |
| `leading` | `ReactNode?` | Above everything, e.g. `<PageBackNavigation />`. |
| `className`, `titleId` | | |

Behaviour: the large title stays in the page. On a phone, once it scrolls out of view a thin sticky bar (`.g-collapsed-bar`, safe-area aware, portalled to body) shows the same words. At 1024px+ the title stays large in the page. The header publishes its text to `shell/pageTitle.ts` (`usePageTitle()`), which the coach top bar reads. Screens still wrap themselves with `pt-safe` (phone: safe-area inset + 1.5rem) so the title never touches the device edge.

## CoachTopBar (coach and owner shell)

Rendered by `UserRoleHeader` for roles Coach / Owner (so `routes.tsx` needed no change). Layout (RTL, right to left): title, desktop action slot (`ShellTopbarActions`), inbox button, avatar linking to `/profile`. The title is the on-screen page title (from `PageHeader`), falling back to the role label. While mounted it sets `html[data-coach-bar="true"]`, which visually hides the large in-page `<h1>` on coach screens (it stays for screen readers), so the title appears once.

Props: `name`, `email?`, `profileImageUrl?`, `fallbackTitle`, `unreadCount?`, `inboxTo?` (default `/planning`, where the coach Today inbox lives), `actionsRef?`. `unreadCount` renders the `.g-count-badge`; it is not wired yet: the API has only a per-athlete endpoint (`GET /api/workout-threads/unread?athleteEmail=`), no club-wide count. A later wave can pass the number to `UserRoleHeader` (`unreadCount`) once an endpoint exists.

## StatusChip

`<StatusChip status="completed|partial|missed|planned|unplanned|cancelled" label? plain? />`. Words: Done / Partial / Missed / Planned / Unplanned (Hebrew: בוצע / חלקי / לא בוצע / מתוכנן / לא מתוכנן). Colours only via `statusTone.ts` (`g-badge-good|partial|bad|planned|neutral`). Pure helpers in `glass/status-chip.ts`: `getStatusChipSpec`, `getStatusChipLabel`.

## WorkoutRow

One workout line: status dot, name, numbers, chip.

| prop | notes |
| --- | --- |
| `status` | `ExecutionStatus` |
| `name?` | empty + `status="unplanned"` renders the name "לא מתוכנן" and no second chip; a named run keeps its name and gets one chip |
| `distanceText?`, `durationText?`, `paceText?` | already formatted strings, empty ones skipped |
| `meta?` | extra text after the numbers (e.g. date) |
| `chip?` | replaces the status chip; `null` hides it (e.g. race chip) |
| `to?` / `onClick?` | whole row is a link / button (56px tall, hover background) |
| `trailing?` | element after the row (menu button), outside the link |

## DateNavigator

`<DateNavigator label onPrev onNext onToday? isCurrent? prevLabel? nextLabel? prevDisabled? nextDisabled? />`. Previous is first in the DOM (right side in RTL) with a chevron pointing right; "Today" shows when `onToday` is given and `isCurrent` is false. The caller formats the label.

## BottomSheet (the one popup)

`<BottomSheet open onOpenChange title description? footer? size="sm|md|lg|xl" dismissible? data-testid?>children</BottomSheet>`

Phone / touch (anything except min-width 768px with a fine pointer): vaul bottom sheet with handle, drag to close, `max-height: 85dvh`, safe-area bottom padding. Desktop: centred Radix dialog with a close button. Same `g-sheet` skin, header (title + description) and footer row (`g-sheet-footer`, primary button last in the DOM = leftmost in RTL). `src/app/components/ui/dialog.tsx` (Radix `Dialog`/`DialogContent`, used by ~45 existing dialogs) now wears the same skin and is a bottom sheet on phones (CSS only), so every popup looks and behaves alike. New popups use `BottomSheet`; existing ones can migrate when their screen is redesigned (`WorkoutPickerSheet` already did). Menus of actions stay `DropdownMenu`; choices stay `AppSelect` (own sheet/popover, same skin tokens).

## Verification notes

Visual check ran against a throw-away harness page (not committed) because the app has no mock mode and needs a login. Static/automated: `npm test`, `npm run build`.
