import { useMemo, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { BarChart3, ChevronDown, GripVertical, Paintbrush, Search, Star } from 'lucide-react';
import type { WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t, tn } from '../../i18n/i18n.ts';
import { WORKOUT_TYPE_LABELS } from '../planning/library-folders';
import { TemplateHoverPreview, TemplatePreviewContent } from '../planning/TemplatePreview';
import { CodeReadingLine, RaceTag, WorkoutCodeChip } from '../planning/WorkoutCodeChip';
import { formatWorkoutMeta } from '../planning/WorkoutStructureBar';
import { liveWorkoutCode, WORKOUT_TYPE_VALUES, type WorkoutTypeValue } from '../planning/workout-code';
import { cn } from '../ui/utils';
import { summarizeForFocus, type FocusAthlete } from './library-focus';
import { formatDistanceRange, formatFocusPace, LibraryFocusParts } from './LibraryFocusParts';
import { buildLibrarySections, isSectionOpen, resolveTemplates } from './library-panel';
import { libraryItemType, libraryTypeCounts, searchLibrary } from './library-search';
import { useTouchDragGuard } from './useBoardDrag';

// S7-05 / S7-07: the Library list used by the desktop side panel (drag to the board) and the bottom
// sheet (tap to place): smart search (structure, type, distance, typos) ranked best first, type chips,
// favorites and recent first, collapsible folders. With athletes in focus every row shows their distance
// and main-part pace, computed from each athlete's own paces.

const ALL_TYPES = 'all';

export type LibraryBrowserProps = {
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  favorites: ReadonlyArray<string>;
  recent: ReadonlyArray<string>;
  onToggleFavorite: (templateId: string) => void;
  /** "pick": a tap chooses the workout. "drag": a press starts a drag onto the board. */
  mode: 'pick' | 'drag';
  onPick?: (template: WorkoutTemplate) => void;
  onBeginDrag?: (template: WorkoutTemplate, event: ReactPointerEvent<HTMLElement>) => void;
  isDragging?: () => boolean;
  className?: string;
  /** Height limit of the scrolling list. */
  listClassName?: string;
  /** The athletes the workouts are computed for; empty shows the plain workout. */
  focus?: ReadonlyArray<FocusAthlete>;
  /** Wide panel: a details pane beside the list instead of the hover card. */
  wide?: boolean;
  /** Brush mode: pick a workout, then each click on a day schedules it. */
  onBrush?: (template: WorkoutTemplate) => void;
  brushId?: string | null;
  /** H3: the workout computed for every athlete on the board. */
  onCompare?: (template: WorkoutTemplate) => void;
};

export function LibraryBrowser({
  templates,
  folders,
  favorites,
  recent,
  onToggleFavorite,
  mode,
  onPick,
  onBeginDrag,
  isDragging = () => false,
  className,
  listClassName,
  focus = [],
  wide = false,
  onBrush,
  brushId = null,
  onCompare,
}: LibraryBrowserProps) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState<WorkoutTypeValue | typeof ALL_TYPES>(ALL_TYPES);
  const [detailId, setDetailId] = useState<string | null>(null);
  // One tap to place: with no favorites or recent workouts yet, the first folder starts open.
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => {
    if (mode !== 'pick' || favorites.length > 0 || recent.length > 0) return new Set();
    const first = buildLibrarySections(templates, folders, '')[0];
    return new Set(first ? [first.id] : []);
  });
  const searching = query.trim() !== '';
  const typeCounts = useMemo(() => libraryTypeCounts(templates), [templates]);
  const typed = useMemo(
    () => (type === ALL_TYPES ? templates : templates.filter((template) => libraryItemType(template) === type)),
    [templates, type],
  );
  const filtering = searching || type !== ALL_TYPES;
  const sections = useMemo(() => buildLibrarySections(typed, folders, ''), [folders, typed]);
  // Search ranks across every folder (best structure / name match first), so results are one flat list.
  const results = useMemo(() => (searching ? searchLibrary(typed, query, focus[0]?.pace) : []), [focus, query, searching, typed]);
  const favoriteTemplates = useMemo(() => resolveTemplates(favorites, templates), [favorites, templates]);
  const recentTemplates = useMemo(() => resolveTemplates(recent, templates).filter((template) => !favorites.includes(template.templateId)), [favorites, recent, templates]);
  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const total = searching ? results.length : sections.reduce((sum, section) => sum + section.items.length, 0);
  const typeOptions = WORKOUT_TYPE_VALUES.filter((value) => (typeCounts.get(value) ?? 0) > 0 || value === type);
  const detail = wide ? (templates.find((template) => template.templateId === detailId) ?? null) : null;

  const toggleSection = (id: string) => setOpened((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const row = (template: WorkoutTemplate, keyPrefix: string) => (
    <li key={`${keyPrefix}:${template.templateId}`} className="min-w-0">
      <LibraryRow
        template={template}
        mode={mode}
        favorite={favoriteSet.has(template.templateId)}
        onToggleFavorite={onToggleFavorite}
        onPick={onPick}
        onBeginDrag={onBeginDrag}
        isDragging={isDragging}
        focus={focus}
        wide={wide}
        onShowDetail={setDetailId}
        onBrush={onBrush}
        brushing={brushId === template.templateId}
        onCompare={onCompare}
      />
    </li>
  );

  const list = (
    <div className={cn('flex min-w-0 flex-col gap-3 overflow-y-auto overflow-x-hidden', listClassName)}>
      {!filtering && favoriteTemplates.length > 0 ? (
        <section className="flex min-w-0 flex-col gap-1.5" aria-label={t('Favorites')} data-testid="library-favorites">
          <h3 className="g-label m-0">{t('Favorites')}</h3>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{favoriteTemplates.map((template) => row(template, 'fav'))}</ul>
        </section>
      ) : null}
      {!filtering && recentTemplates.length > 0 ? (
        <section className="flex min-w-0 flex-col gap-1.5" aria-label={t('Recent')} data-testid="library-recent">
          <h3 className="g-label m-0">{t('Recent')}</h3>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{recentTemplates.map((template) => row(template, 'recent'))}</ul>
        </section>
      ) : null}

      {templates.length === 0 ? (
        <p className="g-small g-sub m-0">{t('Your Library is empty.')}</p>
      ) : total === 0 ? (
        <p className="g-small g-muted m-0" role="status">{t('No workouts match your search.')}</p>
      ) : searching ? (
        <section className="flex min-w-0 flex-col gap-1.5" aria-label={t('Search results')} data-testid="library-results">
          <h3 className="g-label m-0" role="status">{tn(results.length, '{count} result, best match first', '{count} results, best match first')}</h3>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{results.map((template) => row(template, 'result'))}</ul>
        </section>
      ) : (
        <section className="flex min-w-0 flex-col gap-1.5" aria-label={t('Library folders')}>
          {!filtering ? <h3 className="g-label m-0">{t('Folders')}</h3> : null}
          {sections.map((section) => {
            const open = filtering || isSectionOpen(section.id, query, opened);
            const label = section.kind === 'system' ? t(section.label) : section.kind === 'unfiled' ? t('No folder') : section.label;
            return (
              <div key={section.id} className="flex min-w-0 flex-col gap-1.5" data-folder-id={section.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-g-sm px-2 text-start text-g-text hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent"
                  aria-expanded={open}
                  onClick={() => toggleSection(section.id)}
                >
                  <ChevronDown className={cn('h-4 w-4 shrink-0 text-g-muted transition-transform', open ? '' : '-rotate-90 rtl:rotate-90')} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
                  <span className="g-small g-muted g-num">{tn(section.items.length, '{count} workout', '{count} workouts')}</span>
                </button>
                {open ? <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{section.items.map((template) => row(template, section.id))}</ul> : null}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );

  return (
    <div className={cn('flex min-w-0 flex-col gap-3', className)} data-testid="library-browser">
      <label className="g-search min-w-0">
        <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="sr-only">{t('Search library workouts')}</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('Search: 5x1500, threshold, 12 km…')}
          className="text-base"
          data-testid="library-search"
        />
      </label>

      {typeOptions.length > 1 ? (
        <div className="g-chips min-w-0" role="group" aria-label={t('Workout types')} data-testid="library-type-chips">
          <button type="button" className="g-chip g-chip-sm shrink-0" aria-pressed={type === ALL_TYPES} data-type="all" onClick={() => setType(ALL_TYPES)}>
            {t('All')}
          </button>
          {typeOptions.map((value) => (
            <button
              key={value}
              type="button"
              className="g-chip g-chip-sm shrink-0"
              aria-pressed={type === value}
              data-type={value}
              onClick={() => setType(type === value ? ALL_TYPES : value)}
            >
              {t(WORKOUT_TYPE_LABELS[value])}
              <span className="g-num opacity-70"><bdi>{typeCounts.get(value) ?? 0}</bdi></span>
            </button>
          ))}
        </div>
      ) : null}

      {wide ? (
        <div className="flex min-w-0 items-start gap-3">
          <div className="min-w-0 flex-1">{list}</div>
          <aside className="sticky top-0 flex w-64 shrink-0 flex-col gap-3 rounded-g-md border border-g-hair-soft p-3" aria-label={t('Workout details')} data-testid="library-detail-pane">
            {detail ? (
              <>
                <TemplatePreviewContent template={detail} />
                {focus.length > 0 ? <LibraryFocusParts summary={summarizeForFocus(detail.steps, focus)} /> : null}
                {onCompare ? <CompareButton template={detail} onCompare={onCompare} /> : null}
              </>
            ) : (
              <p className="g-small g-muted m-0">{t('Point at a workout to see its parts here.')}</p>
            )}
          </aside>
        </div>
      ) : list}
    </div>
  );
}

function LibraryRow({
  template,
  mode,
  favorite,
  onToggleFavorite,
  onPick,
  onBeginDrag,
  isDragging,
  focus,
  wide,
  onShowDetail,
  onBrush,
  brushing,
  onCompare,
}: {
  template: WorkoutTemplate;
  mode: 'pick' | 'drag';
  favorite: boolean;
  onToggleFavorite: (templateId: string) => void;
  onPick?: (template: WorkoutTemplate) => void;
  onBeginDrag?: (template: WorkoutTemplate, event: ReactPointerEvent<HTMLElement>) => void;
  isDragging: () => boolean;
  focus: ReadonlyArray<FocusAthlete>;
  wide: boolean;
  onShowDetail: (templateId: string) => void;
  onBrush?: (template: WorkoutTemplate) => void;
  brushing: boolean;
  onCompare?: (template: WorkoutTemplate) => void;
}) {
  const ref = useTouchDragGuard<HTMLDivElement>(isDragging);
  const drag = mode === 'drag';
  const summary = useMemo(() => (focus.length > 0 ? summarizeForFocus(template.steps, focus) : null), [focus, template.steps]);
  const code = liveWorkoutCode(template);
  const body = (
    <>
      {drag ? <GripVertical className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" /> : null}
      <span className="flex min-w-0 flex-1 flex-col items-stretch gap-1">
        <span className="block min-w-0 truncate text-start font-medium text-g-text" title={template.name}>{template.name}</span>
        <span className="flex min-w-0 items-center gap-2">
          <WorkoutCodeChip code={code} className="max-w-[60%]" />
          <RaceTag code={code} />
          {summary ? (
            <span className="g-small g-num flex min-w-0 items-baseline gap-1.5 truncate" data-testid="library-row-focus">
              <span className="font-medium text-g-text">{formatDistanceRange(summary.meters)}</span>
              <span className="g-muted" title={t('Main-part pace')}>{t('main {pace}', { pace: formatFocusPace(summary.mainPace) })}</span>
            </span>
          ) : (
            <span className="g-small g-muted g-num min-w-0 truncate">{formatWorkoutMeta(template.steps, { withSteps: false })}</span>
          )}
        </span>
        <CodeReadingLine code={code} workoutType={template.workoutType} className="t-caption" />
      </span>
    </>
  );
  const row = (
    <div
      ref={ref}
      className={cn(
        'flex min-h-12 min-w-0 items-center gap-1 rounded-g-md border border-g-hair bg-white/[0.04] ps-2.5 hover:border-g-hair-strong',
        drag ? 'cursor-grab select-none active:cursor-grabbing [-webkit-touch-callout:none]' : '',
      )}
      data-template-id={template.templateId}
      onPointerEnter={wide ? () => onShowDetail(template.templateId) : undefined}
      onFocus={wide ? () => onShowDetail(template.templateId) : undefined}
      onPointerDown={drag ? (event) => onBeginDrag?.(template, event) : undefined}
      onContextMenu={drag ? (event) => event.preventDefault() : undefined}
    >
      {drag ? (
        <div className="flex min-w-0 flex-1 items-center gap-2 py-2">{body}</div>
      ) : (
        <button
          type="button"
          className="flex min-h-12 min-w-0 flex-1 items-center gap-2 py-2 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent"
          onClick={() => onPick?.(template)}
        >
          {body}
        </button>
      )}
      {drag && onBrush ? (
        <button
          type="button"
          className={cn('g-icon-btn shrink-0', brushing ? 'g-btn-accent' : '')}
          aria-pressed={brushing}
          aria-label={t('Brush: click days to schedule {name}', { name: template.name })}
          title={t('Brush: click days to schedule {name}', { name: template.name })}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => onBrush(template)}
          data-testid="library-row-brush"
        >
          <Paintbrush className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
      <button
        type="button"
        className="g-icon-btn shrink-0"
        aria-pressed={favorite}
        aria-label={favorite ? t('Remove {name} from favorites', { name: template.name }) : t('Add {name} to favorites', { name: template.name })}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => onToggleFavorite(template.templateId)}
      >
        <Star className={cn('h-4 w-4', favorite ? 'fill-current text-partial' : 'text-g-muted')} aria-hidden="true" />
      </button>
    </div>
  );
  // C5: on the desktop drawer, hovering a workout shows its structure and totals (like a workout on the board),
  // and with athletes in focus their warm-up / main part / cool-down. The wide panel shows it in its pane instead.
  if (!drag || wide) return row;
  return (
    <TemplateHoverPreview
      template={template}
      side="left"
      align="start"
      extra={summary || onCompare ? (
        <>
          {summary ? <LibraryFocusParts summary={summary} /> : null}
          {onCompare ? <CompareButton template={template} onCompare={onCompare} /> : null}
        </>
      ) : undefined}
      data-testid="library-row-preview"
    >
      {row}
    </TemplateHoverPreview>
  );
}

function CompareButton({ template, onCompare }: { template: WorkoutTemplate; onCompare: (template: WorkoutTemplate) => void }) {
  return (
    <button type="button" className="g-btn g-btn-sm self-start" onClick={() => onCompare(template)} data-testid="library-compare-open">
      <BarChart3 aria-hidden="true" />
      {t('Compare for every athlete')}
    </button>
  );
}
