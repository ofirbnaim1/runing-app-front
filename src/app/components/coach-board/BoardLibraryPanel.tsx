import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Grid3x3, Library, Sparkles, X } from 'lucide-react';
import type { WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { GlassCard } from '../glass';
import { cn } from '../ui/utils';
import type { FocusAthlete } from './library-focus';
import { draggedWidth, readLibraryLayout, resizeLibrary, writeLibraryLayout, type LibraryLayout } from './library-layout';
import { LibraryBrowser } from './LibraryBrowser';

// The board's Library column (desktop): collapsed to a rail or open, resized by dragging its edge. The targets
// picked on the board are the athletes every workout is computed for (board studio: targets first).
// A "Suggestions" tab sits beside the Library (and on the rail): easy runs to fill the shown week's targets.
// A "Families" tab holds the Library's families and matrix: a cell drags onto an athlete's day.

export type SidePanelTab = 'library' | 'families' | 'suggestions';

export function useLibraryLayout(defaultOpen: boolean) {
  const [layout, setLayoutState] = useState<LibraryLayout>(() => readLibraryLayout(defaultOpen));
  const setLayout = useCallback((next: LibraryLayout) => {
    setLayoutState(next);
    writeLibraryLayout(next);
  }, []);
  return { layout, setLayout };
}

type BoardLibraryPanelProps = {
  layout: LibraryLayout;
  onLayoutChange: (layout: LibraryLayout) => void;
  /** The athletes picked on the board: each row's distance is computed for them. */
  targets: ReadonlyArray<FocusAthlete>;
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  favorites: ReadonlyArray<string>;
  recent: ReadonlyArray<string>;
  onToggleFavorite: (templateId: string) => void;
  isDragging: () => boolean;
  onBeginDrag: (template: WorkoutTemplate, event: ReactPointerEvent<HTMLElement>) => void;
  onBrush?: (template: WorkoutTemplate) => void;
  brushId?: string | null;
  onOpenTemplate?: (template: WorkoutTemplate | null) => void;
  onHoverTemplate?: (template: WorkoutTemplate | null) => void;
  assignCount?: number;
  onAssign?: (template: WorkoutTemplate) => void;
  onEdit?: (template: WorkoutTemplate) => void;
  onDuplicate?: (template: WorkoutTemplate) => void;
  onRenameFolder?: (folderId: string, name: string) => Promise<boolean>;
  /** The suggestions tab (easy runs to fill the week's targets), with the count of athletes to review. */
  suggestions?: { count: number; content: ReactNode } | null;
  /** The families tab (the matrix whose cells drag onto the board). */
  families?: ReactNode;
  tab?: SidePanelTab;
  onTabChange?: (tab: SidePanelTab) => void;
};

export function BoardLibraryPanel({
  layout, onLayoutChange, targets, templates, folders, favorites, recent, onToggleFavorite, isDragging, onBeginDrag,
  onBrush, brushId, onOpenTemplate, onHoverTemplate, assignCount, onAssign, onEdit, onDuplicate, onRenameFolder,
  suggestions = null, families = null, tab = 'library', onTabChange,
}: BoardLibraryPanelProps) {
  const tabs: SidePanelTab[] = ['library', ...(families ? ['families' as const] : []), ...(suggestions ? ['suggestions' as const] : [])];
  const activeTab: SidePanelTab = tabs.includes(tab) ? tab : 'library';
  const tabLabel = (key: SidePanelTab) => (key === 'library' ? t('Library') : key === 'families' ? t('Families') : t('Suggestions'));
  const openTab = (next: SidePanelTab) => {
    onTabChange?.(next);
    if (!layout.open) onLayoutChange({ ...layout, open: true });
  };
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const resize = useRef<{ startX: number; startWidth: number; rtl: boolean } | null>(null);

  useEffect(() => () => { resize.current = null; }, []);

  const beginResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    resize.current = { startX: event.clientX, startWidth: layout.width, rtl: document.documentElement.dir !== 'ltr' };
    setLiveWidth(layout.width);
  };
  const moveResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = resize.current;
    if (!state) return;
    setLiveWidth(draggedWidth(state.startWidth, state.startX, event.clientX, state.rtl));
  };
  const endResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = resize.current;
    if (!state) return;
    resize.current = null;
    setLiveWidth(null);
    onLayoutChange(resizeLibrary(draggedWidth(state.startWidth, state.startX, event.clientX, state.rtl)));
  };
  const nudge = (delta: number) => onLayoutChange(resizeLibrary(layout.width + delta));

  if (!layout.open) {
    const railButton = 'flex w-11 flex-col items-center gap-2 rounded-g-lg py-3 text-g-muted hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent';
    return (
      <div className="g-glass sticky top-16 flex w-11 shrink-0 flex-col items-center self-start rounded-g-lg border border-g-hair-soft">
        <button
          type="button"
          className={railButton}
          onClick={() => openTab('library')}
          aria-label={t('Open the Library')}
          title={t('Open the Library')}
          data-testid="coach-board-library-rail"
        >
          <Library className="h-5 w-5" aria-hidden="true" />
          <span className="g-small [writing-mode:vertical-rl]">{t('Library')}</span>
        </button>
        {families ? (
          <button
            type="button"
            className={cn(railButton, 'border-t border-g-hair-soft')}
            onClick={() => openTab('families')}
            aria-label={t('Open the families')}
            title={t('Families')}
            data-testid="coach-board-families-rail"
          >
            <Grid3x3 className="h-5 w-5" aria-hidden="true" />
            <span className="g-small [writing-mode:vertical-rl]">{t('Families')}</span>
          </button>
        ) : null}
        {suggestions ? (
          <button
            type="button"
            className={cn(railButton, 'border-t border-g-hair-soft text-g-accent')}
            onClick={() => openTab('suggestions')}
            aria-label={t('Open the suggestions ({count})', { count: suggestions.count })}
            title={t('Suggestions')}
            data-testid="coach-board-suggestions-rail"
          >
            <Sparkles className="h-5 w-5" aria-hidden="true" />
            <span className="g-small [writing-mode:vertical-rl]">{t('Suggestions')}</span>
            {suggestions.count > 0 ? <span className="g-num t-caption grid h-5 min-w-5 place-items-center rounded-full bg-g-accent px-1 font-semibold text-g-on-accent">{suggestions.count}</span> : null}
          </button>
        ) : null}
      </div>
    );
  }

  const width = liveWidth != null ? Math.max(180, Math.min(820, liveWidth)) : layout.width;
  return (
    <GlassCard
      as="aside"
      padding="sm"
      id="coach-board-library"
      className={cn('relative flex min-w-0 shrink-0 flex-col gap-2 lg:sticky lg:top-16', liveWidth != null && liveWidth < 220 ? 'opacity-60' : '')}
      style={{ width }}
      aria-label={t('Library')}
      data-testid="coach-board-library"
    >
      {/* The edge facing the board: drag (or arrow keys) to resize; narrow enough collapses it. */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('Library width')}
        aria-valuenow={layout.width}
        tabIndex={0}
        className="absolute inset-y-3 start-0 z-10 -ms-1.5 w-3 cursor-col-resize rounded-full hover:bg-g-accent/30 focus-visible:bg-g-accent/40 focus-visible:outline-none"
        onPointerDown={beginResize}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onKeyDown={(event) => {
          const toBoard = document.documentElement.dir !== 'ltr' ? 'ArrowRight' : 'ArrowLeft';
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            nudge(event.key === toBoard ? 40 : -40);
          }
        }}
        data-testid="library-resize-edge"
      />
      <div className="flex min-w-0 items-center gap-1">
        {tabs.length > 1 ? (
          <div className="g-seg min-w-0 flex-1" role="tablist" aria-label={t('Side panel')} data-testid="side-panel-tabs">
            {tabs.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                className={cn('g-seg-option', activeTab === key ? 'is-on' : '')}
                onClick={() => onTabChange?.(key)}
                data-tab={key}
              >
                {tabLabel(key)}
                {key === 'suggestions' && suggestions && suggestions.count > 0 ? <span className="g-num opacity-80"> {suggestions.count}</span> : null}
              </button>
            ))}
          </div>
        ) : (
          <span className="g-h3 min-w-0 flex-1 truncate">{t('Library')}</span>
        )}
        <button
          type="button"
          className="g-icon-btn shrink-0"
          aria-label={t('Collapse')}
          title={t('Collapse')}
          onClick={() => onLayoutChange({ ...layout, open: false })}
        >
          <X aria-hidden="true" />
        </button>
      </div>

      {activeTab === 'suggestions' && suggestions ? suggestions.content : activeTab === 'families' && families ? families : (
      <>
      <p className="g-small g-muted m-0">{t('Open a workout to see how it is built; drag it onto a day, or press Enter to assign it to the picked days.')}</p>

      <LibraryBrowser
        mode="drag"
        templates={templates}
        folders={folders}
        favorites={favorites}
        recent={recent}
        onToggleFavorite={onToggleFavorite}
        isDragging={isDragging}
        onBeginDrag={onBeginDrag}
        listClassName="lg:max-h-[calc(100dvh-16rem)]"
        focus={targets}
        onBrush={onBrush}
        brushId={brushId}
        onOpenTemplate={onOpenTemplate}
        onHoverTemplate={onHoverTemplate}
        assignCount={assignCount}
        onAssign={onAssign}
        onEdit={onEdit}
        onDuplicate={onDuplicate}
        onRenameFolder={onRenameFolder}
      />
      </>
      )}
    </GlassCard>
  );
}
