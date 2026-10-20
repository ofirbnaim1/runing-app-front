# Glass design system

The "Glass" redesign: orchid / amber on graphite, translucent glass surfaces, Geist type.
This page is the contract for everyone redesigning a screen on top of the `redesign/glass` foundation.

- Styles: `src/styles/glass.css` (tokens + `g-*` classes), `src/styles/theme.css` (shadcn tokens and the legacy palette remap).
- Components: `src/app/components/glass/` (import from `../components/glass`).
- Shell: `AppShell` in `src/app/routes.tsx`, `src/app/components/shell/`, `BottomNav.tsx`, `UserRoleHeader.tsx`.
- Status helper: `src/app/api/execution-status.ts`.
- Visual specs: the Glass mock boards (desktop 1440 and mobile 390 per screen). Boards are absolutely positioned artboards. Copy their look, not their markup.

## Naming

Every token is `--g-*` and every class is `g-*`. The mocks use bare names (`.glass`, `.card`, `.btn`, `--muted`, `--accent`), which would collide with shadcn tokens (`--muted`, `--accent`, `--border`) and Tailwind utilities (`.grow`, `.table`). To port mock markup, prefix the base class and use the modifier classes below:

| Mock | App |
| --- | --- |
| `.glass` / `.solid` / `.tile` | `g-glass` / `g-solid` / `g-tile` |
| `.card` / `.panel` | `g-card` / `g-panel` (or `<GlassCard>`) |
| `.h1 .h2 .h3 .label .muted .sub .small .num .big .mid .unit` | `g-h1 g-h2 g-h3 g-label g-muted g-sub g-small g-num g-big g-mid g-unit` |
| `.btn`, `.btn.accent`, `.btn.sm` | `g-btn`, `g-btn g-btn-accent`, `g-btn g-btn-sm` (`g-btn-block` = full width) |
| `.chip`, `.chip.on`, `.chips` | `g-chip`, `g-chip is-on` (or `aria-checked` / `aria-pressed="true"`), `g-chips` |
| `.seg` + `button.on` | `g-seg` + `g-seg-option` with `aria-checked="true"` (or `<SegmentedControl>`) |
| `.badge.b-done / b-planned / b-missed / b-partial / b-sync / b-muted` | `g-badge g-badge-actual / -planned / -missed / -partial / -sync / -neutral` |
| `.progress > span` | `g-progress > span` (+ `g-progress-planned / -actual / -partial / -missed`) |
| `.zones` | `g-zones` (+ `g-z1 … g-z5` background classes) |
| `.table`, `.field`, `.search`, `.toggle`, `.hint`, `.divider`, `.list`, `.dot`, `.avatar`, `.icon-btn` | `g-table` (wrap in `g-table-scroll`), `g-field` / `g-input`, `g-search`, `g-toggle` (`is-on` / `aria-checked`), `g-hint`, `g-divider`, `g-list`, `g-dot`, `g-avatar` (`g-avatar-sm`, `g-avatar-lg`), `g-icon-btn` |
| `.pos .neg .warn` | `g-pos g-neg g-warn` |
| `.row .col .between .grow .wrap` | Tailwind: `flex items-center gap-3`, `flex flex-col gap-3`, `justify-between`, `min-w-0 flex-1`, `flex-wrap` |
| `a` (accent link) | `g-link` |

Component classes sit in `@layer components`, so a Tailwind utility on the same element wins (`className="g-card p-4"` gives 16px padding).

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `--g-bg` | `#0F0E13` | page graphite |
| `--g-surface` | gradient `rgba(40,37,50,.66)` → `rgba(24,22,31,.66)` | glass cards (with 24px blur) |
| `--g-surface-solid` | gradient `#1F1D27` → `#17151D` | solid cards, hero cards |
| `--g-surface-tile` | white 4.5% → 1.5% | small inner tiles |
| `--g-surface-popover` | `#1C1A24` | opaque overlays |
| `--g-hair` / `--g-hair-soft` / `--g-hair-strong` | white 8% / 5% / 16% | borders, dividers |
| `--g-text` / `--g-text-2` / `--g-muted` | `#F6F3FA` / `#CBC4D8` / `#9E97AE` | primary, secondary, muted text |
| `--g-accent` / `--g-accent-soft` / `--g-accent-strong` | `#E3A0FF` / `#F7CBFF` / `#C177FF` | links, focus, highlights |
| `--g-grad` | `135deg #F7CBFF → #C177FF` | primary buttons, active chips, active nav |
| `--g-on-accent` | `#16101C` | text on the gradient |
| `--g-glow` | `0 8px 28px -6px rgba(193,119,255,.65)` | glow under accent items |
| `--g-planned` | `#93A4FF` | planned / scheduled / sync |
| `--g-actual` | `#E58BFF` | actual / completed |
| `--g-partial` | `#F5C76B` | partial, warnings |
| `--g-missed` | `#FF7A5C` | missed, errors |
| `--g-positive` / `--g-negative` / `--g-warning` | `#EBA6FF` / `#FF8E74` / `#F7D184` | deltas (`g-pos`, `g-neg`, `g-warn`) |
| `--g-z1 … --g-z5` | `#7C83FF #A98BFF #E58BFF #F5C76B #FF7A5C` | HR zones Recovery, Easy, Steady, Threshold, VO2max |
| `--g-r-xl / lg / md / sm` | 28 / 22 / 14 / 10 px | main panel / cards / tiles / inputs |

Tailwind colours for the same tokens: `text-g-text`, `text-g-text-2`, `text-g-muted`, `text-g-accent`, `bg-g-accent`, `border-g-hair`, `text-planned`, `bg-actual/10`, `text-missed`, `text-partial`, `bg-z3`, … and radii `rounded-g-lg` etc.

Recharts: `--chart-1` actual, `--chart-2` planned, `--chart-3` partial, `--chart-4` missed, `--chart-5` zone violet. Axis text uses `--g-muted` (`DEFAULT_AXIS_LABEL_STYLE`). Plot planned as a dashed `--g-planned` line and actual as a solid `--g-actual` line, as in the mocks.

### Legacy palette remap (temporary)

Existing screens still use hard-coded Tailwind colours. `theme.css` remaps those scales so they already look like Glass:

- `zinc-*` → graphite surfaces and Glass text (`zinc-950` = `--g-bg`, `zinc-400` = `--g-muted`, `zinc-300` = `--g-text-2`).
- `blue-*` and `sky-*` → periwinkle (the planned hue).
- `cyan-*` → orchid (the accent).
- shadcn tokens: `primary` = accent, `card` = translucent glass, `popover` = `#1C1A24`, `border` = white 8%, `ring` = accent.

Full-page screen roots with `min-h-screen` / `app-screen` plus `bg-zinc-950`, `bg-black` or `bg-[#080a0d]` are made transparent so the scene shows through. New code should use Glass classes and tokens, not the remapped scales.

### Type scale (Geist)

| Class | Size / weight | Use |
| --- | --- | --- |
| `g-h1` | 28px mobile, 32px desktop / 600 | page title (one per screen) |
| `g-h2` | 21px / 600 | card hero title |
| `g-h3` | 15px / 600 | card and row titles |
| `g-label` | 10.5px / 600 uppercase, 0.14em tracking | card eyebrows ("NEXT PLANNED WORKOUT") |
| `g-big` | 52px / 300 | single hero number |
| `g-mid` | 26px / 400 | stat values |
| `g-num` | tabular numbers | every number |
| `g-unit` | 12px muted | units after numbers ("km", "/km") |
| `g-small` | 12.5px | meta lines |
| `g-sub` / `g-muted` | colour only | secondary / muted text |

## Layout rules

- Breakpoint: `lg` = 1024px. At 1024px and wider the shell is desktop (rail + top bar + glass main panel). Below it the shell is mobile / tablet (header + bottom dock).
- Design at 390px (mobile) and 1440px (desktop). Check 360px and 1024px too. No horizontal page scroll at any width from 360 to 1440: use `min-w-0` on flex / grid children, `truncate` or `break-words` for long names, and wrap wide tables in `g-table-scroll`.
- Desktop geometry (1440): rail 64px wide at left 40px; top bar 72px tall at top 28px; content from x = 136px to 48px from the right; main panel radius 28px, padding 22px. These scale down with `clamp()` to 1024px.
- Desktop content grid: 4 equal columns with 16px gaps inside the main panel (`grid grid-cols-4 gap-4`); hero cards span 2. Mobile: a single column with 16px side padding (`px-4`) and 12–16px gaps; small stat cards can pair as `grid grid-cols-2 gap-3`.
- Card radii: main panel 28px (`g-panel`), cards 22px (`g-card`), tiles 14px (`g-tile`), inputs 10px. Card padding 22px desktop, 18px mobile (`GlassCard padding="md"`).
- Bottom space: on mobile the shell reserves room for the nav dock (`app-shell-with-bottom-nav`). A floating `ChipDock` needs about `pb-24` more on the page.
- Surfaces: `glass` for most cards, `solid` for the main hero card (next workout, recent list), `tile` for small stats inside a card.

## Shell

- `AppShell` (routes.tsx) renders: `UserRoleHeader` (`.g-topbar`), `SideRail` (`.g-rail`, desktop only), `<div class="g-shell-main" id="main-content">` with the screen, and `BottomNav` (`.g-nav-dock`, below 1024px). Route paths, guards and role rules did not change.
- Top bar: avatar, "Welcome, <first name>" and the role (Athlete / Coach / Owner). Coach / owner see it on every width (sticky glass header on mobile). Athletes see it on desktop only, because their mobile screens carry their own greeting. Nobody sees it during a forced password change.
- Desktop top-bar action: `<ShellTopbarActions><Link className="g-btn g-btn-accent g-btn-sm" to="…">New workout</Link></ShellTopbarActions>` (from `components/shell/ShellSlots`). It renders only on desktop; on mobile put the action in `PageHeader actions`. `useIsDesktopShell()` tells you which shell is showing.
- Nav items come from `navigation/primaryNavigation.ts` (`buildPrimaryNavItems`, `isPrimaryNavItemActive`) through `usePrimaryNav()`. Add or reorder items there so rail and dock stay in sync.
- Each screen is responsible for its own page title (`PageHeader`) and back link (`PageBackNavigation`).

## Components

All exported from `src/app/components/glass/index.ts`.

```tsx
import { GlassCard, PageHeader, StatTile, StatusBadge, Ring, ProgressBar, SegmentedControl,
  ChipDock, HrZoneBar, GlassAvatar, KeyValueRow, GlassEmptyState, GlassLoadingState, ToneBadge } from '../components/glass';
import { readExecutionStatus } from '../api/execution-status';
```

| Component | Props |
| --- | --- |
| `GlassCard` | `variant?: 'glass' \| 'solid' \| 'tile'`, `padding?: 'none' \| 'sm' \| 'md' \| 'lg'`, `as?: 'div' \| 'section' \| 'article' \| 'aside' \| 'li'`, plus HTML attributes |
| `PageHeader` | `title`, `subtitle?`, `eyebrow?`, `actions?`, `leading?` (e.g. back link), `titleId?` |
| `StatTile` | `label`, `value`, `unit?`, `sub?`, `hint?`, `tone?: 'default' \| 'accent' \| 'planned' \| 'actual' \| 'missed' \| 'partial' \| 'positive' \| 'negative'`, `size?: 'sm' \| 'md' \| 'lg'`, `variant?: 'glass' \| 'solid' \| 'tile' \| 'none'`, `icon?` |
| `StatusBadge` | `status: ExecutionStatus`, `label?` (override such as "Done" or "5 of 6 reps"; the colour still follows the status) |
| `ToneBadge` | `tone?: 'actual' \| 'planned' \| 'missed' \| 'partial' \| 'neutral'`, `children`, `plain?` (no dot) — for non-status pills like "Synced", "Tomorrow · 06:30" |
| `Ring` | `value`, `max?` (default 100), `size?` (120), `strokeWidth?` (10), `tone?: 'actual' \| 'planned' \| 'partial' \| 'missed' \| 'accent'`, `label?`, `sub?`, `ariaLabel` (required) |
| `ProgressBar` | `value`, `max?`, `tone?: 'accent' \| 'planned' \| 'actual' \| 'partial' \| 'missed'`, `label?`, `valueLabel?`, `ariaLabel?` |
| `SegmentedControl<T>` | `options: { value, label, icon?, disabled? }[]`, `value`, `onChange`, `ariaLabel` — radio group, arrows / Home / End |
| `ChipDock<T>` | `items`, `value`, `onChange`, `ariaLabel`, `action?` (trailing "+" button), `placement?: 'inline' \| 'floating'`, `size?: 'md' \| 'sm'` |
| `HrZoneBar` | `minutes: number[]` (Z1..Z5), `showLegend?` (true), `height?` (10), `ariaLabel?` |
| `GlassAvatar` | `name?`, `email?`, `imageUrl?`, `size?: 'sm' \| 'md' \| 'lg'` — image with initials fallback |
| `KeyValueRow` | `label`, `value`, `hint?`, `dotColor?`, `tone?: 'default' \| 'positive' \| 'negative' \| 'warning' \| 'muted'` |
| `GlassEmptyState` | `icon?`, `title`, `description?`, `action?`, `variant?: 'glass' \| 'solid' \| 'none'` |
| `GlassLoadingState` | `label?`, `variant?: 'block' \| 'inline'` |

Pure helpers (also exported): `getExecutionStatusTone`, `computeRingGeometry`, `computeZoneShares` (whole percentages summing to 100), `formatZoneDuration` (h:mm), `getInitials`, `getFirstName`, `getRovingIndex`, `toFraction`, `toPercent`, `HR_ZONE_NAMES`.

### Examples

```tsx
<PageHeader
  title="This week"
  subtitle="Oct 12 – Oct 18 · 3 of 5 planned workouts done"
  actions={<>
    <Link className="g-btn" to="/weekly">Weekly comparison</Link>
    <Link className="g-btn g-btn-accent" to="/calendar">Open calendar</Link>
  </>}
/>

<div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
  <GlassCard variant="solid" as="section" className="flex flex-col gap-4 lg:col-span-2">
    <div className="flex items-center justify-between gap-3">
      <span className="g-label">Next planned workout</span>
      <ToneBadge tone="planned">Tomorrow · 06:30</ToneBadge>
    </div>
    <h2 className="g-h2">Tempo 3 × 2 km</h2>
    <div className="flex gap-7">
      <StatTile variant="none" label="Distance" value="11.0" unit="km" />
      <StatTile variant="none" label="Rep pace" value="4:20" unit="/km" />
    </div>
  </GlassCard>

  <GlassCard className="flex flex-col items-center gap-2.5">
    <span className="g-label self-start">Weekly target</span>
    <Ring value={24.7} max={45} size={150} label="24.7" sub="km · 55%" ariaLabel="24.7 of 45 kilometres, 55 percent" />
  </GlassCard>

  <GlassCard className="flex flex-col gap-3.5">
    <span className="g-label">Heart-rate zones · week</span>
    <HrZoneBar minutes={[48, 125, 54, 33, 11]} height={14} />
  </GlassCard>
</div>

{items.map((item) => {
  const status = readExecutionStatus(item);
  return status ? <StatusBadge key={item.id} status={status} /> : null;
})}

<SegmentedControl ariaLabel="Workout status" value={filter} onChange={setFilter}
  options={[{ value: 'all', label: 'All' }, { value: 'completed', label: 'Completed' }, { value: 'planned', label: 'Planned' }, { value: 'missed', label: 'Missed' }]} />

<ChipDock ariaLabel="Date range" placement="floating" value={range} onChange={setRange}
  items={[{ value: 'week', label: 'This week' }, { value: 'month', label: 'October' }]} />
```

### Edit sheets: the grouped list

Every edit form is a `BottomSheet` (a centred dialog on a computer) with a title, one short context line and
the close button. Fields live in `GroupedSection` milky cards (`components/glass/GroupedList.tsx`):

- `GroupedRow`: label at the start, value (+ quiet hint) at the end and a chevron; tapping opens the editor in
  place with a lilac inset edge. One row open at a time.
- `GroupedInputRow`: a name or a number edited where it is, with an optional unit (bpm, /km).
- `ChoiceChips`: chips or small cards (`variant="cards"`, with a hint line) for choices. Never a native
  select or datalist.
- Footer: `SheetFooterStatus` ("One change", "Missing: name") at the start, then Cancel and Save.

Used by the goal / calendar event sheet and the running and heart-rate sheets on You. Never show VDOT on
the athlete side.

### Workout charts: wave on Home, blocks elsewhere

- Home "Today" keeps the wave (`.g-wave`): one thin bar a minute, a glance only.
- Every other planned-workout chart (library, planning, week, scheduled workout) is `WorkoutStructureBar`: one block a step, in the wave's colours and heights (`.g-step-fill`: hard amber gradient 100%, easy lilac 40%, recovery periwinkle 18%). There is no flat mode.
- The executed workout (`ExecutionProfile`) uses the same proportions of its rep height for the dashed plan outline, the wave gradient on reps, and result colours for the fill.
- Both rise like the wave: block after block within about 0.9 s, with a small bounce. Under reduced motion they appear at rest.

## Execution status

`executionStatus` is computed by the backend (see the backend `docs/api-contract.md`). Read it with `readExecutionStatus(item)` and render it with `<StatusBadge>`. Never derive it from `status` or dates.

| Status | Label | Badge tone |
| --- | --- | --- |
| `completed` | Completed | actual (orchid) |
| `partial` | Partial | partial (amber) |
| `missed` | Missed | missed (coral) |
| `planned` | Planned | planned (periwinkle) |
| `unplanned` | Unplanned | neutral |
| `cancelled` | Cancelled | neutral |

List filters take `executionStatus=completed,partial`; build it with `toExecutionStatusFilter([...])`.

## How to redesign a screen

1. Read the screen, its tests and the matching mock boards (desktop and mobile). Note every data hook, API call, state (loading, empty, error, reconnect-required, syncing) and behaviour.
2. Keep the data layer: same API wrappers, hooks, navigation state, guards and permission checks. Change presentation only, unless the task says otherwise.
3. Restyle with Glass components and `g-*` classes. Replace `zinc` / `blue` / `cyan` utility colours with Glass tokens. Use `PageHeader` for the title (one `h1` per screen) and `StatusBadge` for execution status.
4. Build mobile 390 first, then desktop 1440 with `lg:` classes. The desktop screen lives inside the glass main panel, so do not add another page background or full-height wrapper.
5. Check 360, 390, 1024 and 1440: no horizontal page overflow, tap targets at least 44px, focus rings visible, text contrast readable on glass.
6. Keep honest copy and states: completed Garmin history stays visible when planning data is empty, `reconnect_required` does not hide stored workouts, errors go through `toApiError`.
7. Tests: many tests assert source strings. When your markup change breaks one, update the assertion only where the test's intent (behaviour, copy, guard) still holds. Never weaken a guard or security test. Add unit tests for every new pure helper and add new test files to the `npm test` list in `package.json`.
8. Run `npm test` and `npm run build`; both must pass.
