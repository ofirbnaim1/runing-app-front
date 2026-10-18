import { useMemo, useState, type PointerEvent as ReactPointerEvent } from 'react';
import * as HoverCard from '@radix-ui/react-hover-card';
import { ChevronDown, GripVertical, Search, Star } from 'lucide-react';
import type { WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t, tn } from '../../i18n/i18n.ts';
import { WorkoutCodeChip } from '../planning/WorkoutCodeChip';
import { StepsStructureBar, formatWorkoutMeta } from '../planning/WorkoutStructureBar';
import { cn } from '../ui/utils';
import { buildLibrarySections, isSectionOpen, resolveTemplates } from './library-panel';
import { useTouchDragGuard } from './useBoardDrag';

// S7-05 / S7-07: the Library list used by the desktop side panel (drag to the board) and the bottom
// sheet (tap to place): search by name or code, favorites and recent first, collapsible folders.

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
}: LibraryBrowserProps) {
  const [query, setQuery] = useState('');
  // One tap to place: with no favorites or recent workouts yet, the first folder starts open.
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => {
    if (mode !== 'pick' || favorites.length > 0 || recent.length > 0) return new Set();
    const first = buildLibrarySections(templates, folders, '')[0];
    return new Set(first ? [first.id] : []);
  });
  const searching = query.trim() !== '';
  const sections = useMemo(() => buildLibrarySections(templates, folders, query), [folders, query, templates]);
  const favoriteTemplates = useMemo(() => resolveTemplates(favorites, templates), [favorites, templates]);
  const recentTemplates = useMemo(() => resolveTemplates(recent, templates).filter((template) => !favorites.includes(template.templateId)), [favorites, recent, templates]);
  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const total = sections.reduce((sum, section) => sum + section.items.length, 0);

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
      />
    </li>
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
          placeholder={t('Search name or code')}
          className="text-base"
          data-testid="library-search"
        />
      </label>

      <div className={cn('flex min-w-0 flex-col gap-3 overflow-y-auto overflow-x-hidden', listClassName)}>
        {!searching && favoriteTemplates.length > 0 ? (
          <section className="flex min-w-0 flex-col gap-1.5" aria-label={t('Favorites')} data-testid="library-favorites">
            <h3 className="g-label m-0">{t('Favorites')}</h3>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{favoriteTemplates.map((template) => row(template, 'fav'))}</ul>
          </section>
        ) : null}
        {!searching && recentTemplates.length > 0 ? (
          <section className="flex min-w-0 flex-col gap-1.5" aria-label={t('Recent')} data-testid="library-recent">
            <h3 className="g-label m-0">{t('Recent')}</h3>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{recentTemplates.map((template) => row(template, 'recent'))}</ul>
          </section>
        ) : null}

        {templates.length === 0 ? (
          <p className="g-small g-sub m-0">{t('Your Library is empty.')}</p>
        ) : total === 0 ? (
          <p className="g-small g-muted m-0" role="status">{t('No workouts match your search.')}</p>
        ) : (
          <section className="flex min-w-0 flex-col gap-1.5" aria-label={t('Library folders')}>
            {!searching ? <h3 className="g-label m-0">{t('Folders')}</h3> : null}
            {sections.map((section) => {
              const open = isSectionOpen(section.id, query, opened);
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
}: {
  template: WorkoutTemplate;
  mode: 'pick' | 'drag';
  favorite: boolean;
  onToggleFavorite: (templateId: string) => void;
  onPick?: (template: WorkoutTemplate) => void;
  onBeginDrag?: (template: WorkoutTemplate, event: ReactPointerEvent<HTMLElement>) => void;
  isDragging: () => boolean;
}) {
  const ref = useTouchDragGuard<HTMLDivElement>(isDragging);
  const drag = mode === 'drag';
  const body = (
    <>
      {drag ? <GripVertical className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" /> : null}
      <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
        <span className="flex min-w-0 max-w-full items-center gap-2">
          <span className="min-w-0 break-words text-start font-medium text-g-text">{template.name}</span>
          <WorkoutCodeChip code={template.code} />
        </span>
        <span className="g-small g-muted g-num min-w-0 max-w-full break-words">{formatWorkoutMeta(template.steps)}</span>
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
  // C5: on the desktop drawer, hovering a workout shows its structure and totals (like a workout on the board).
  if (!drag) return row;
  const notes = (template.description || '').trim();
  return (
    <HoverCard.Root openDelay={350} closeDelay={80}>
      <HoverCard.Trigger asChild>{row}</HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content side="left" align="start" sideOffset={10} collisionPadding={12} dir="rtl" className="g-solid z-[65] w-72 max-w-[calc(100vw-1.5rem)] rounded-g-md border border-g-hair p-3 shadow-lg" data-testid="library-row-preview">
          <div className="flex min-w-0 flex-col gap-2">
            <span className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 break-words font-semibold text-g-text">{template.name}</span>
              <WorkoutCodeChip code={template.code} />
            </span>
            {template.steps.length > 0 ? <StepsStructureBar steps={template.steps} height={18} /> : <p className="g-small g-muted m-0">{t('No steps yet')}</p>}
            <span className="g-num text-sm text-g-text-2">{formatWorkoutMeta(template.steps)}</span>
            {notes ? <p className="g-small g-muted m-0 line-clamp-3 break-words">{notes}</p> : null}
          </div>
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}
