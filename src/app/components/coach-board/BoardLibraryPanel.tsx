import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Library, Maximize2, Minimize2, Sparkles, Users, X } from 'lucide-react';
import type { WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t, tn } from '../../i18n/i18n.ts';
import { GlassCard } from '../glass';
import { cn } from '../ui/utils';
import type { CoachBoardAthlete } from './board-grid';
import { FOCUS_KEY, resolveFocus, type FocusAthlete } from './library-focus';
import {
  draggedWidth, isWideLibrary, readLibraryLayout, resizeLibrary, toggleWide, writeLibraryLayout, type LibraryLayout,
} from './library-layout';
import { readIds, toggleId, writeIds } from './library-panel';
import { LibraryBrowser } from './LibraryBrowser';

// The board's Library column (desktop): collapsed to a rail, normal, or wide with a details pane, resized by
// dragging its edge. "Computed for" picks the athletes in focus: every workout then shows their distance and
// main-part pace, and a Library workout dropped on one of them is scheduled for all of them.
// A "Suggestions" tab sits beside the Library (and on the rail): easy runs to fill the shown week's targets.

export type SidePanelTab = 'library' | 'suggestions';

export function useLibraryLayout(defaultOpen: boolean) {
  const [layout, setLayoutState] = useState<LibraryLayout>(() => readLibraryLayout(defaultOpen));
  const setLayout = useCallback((next: LibraryLayout) => {
    setLayoutState(next);
    writeLibraryLayout(next);
  }, []);
  return { layout, setLayout };
}

/** The athletes in focus, remembered in this browser; ids no longer on the board are ignored. */
export function useLibraryFocus(athletes: ReadonlyArray<CoachBoardAthlete>) {
  const [ids, setIds] = useState<string[]>(() => readIds(FOCUS_KEY));
  const update = useCallback((next: string[]) => {
    setIds(next);
    writeIds(FOCUS_KEY, next);
  }, []);
  const focus = useMemo<FocusAthlete[]>(
    () => resolveFocus(ids, athletes).map((athlete) => ({ athleteId: athlete.athleteId, name: athlete.name, pace: athlete.pace ?? { anchors: null } })),
    [athletes, ids],
  );
  return {
    focus,
    toggle: (athleteId: string) => update(toggleId(ids, athleteId)),
    setAll: (athleteIds: string[]) => update(athleteIds),
    clear: () => update([]),
  };
}

type BoardLibraryPanelProps = {
  layout: LibraryLayout;
  onLayoutChange: (layout: LibraryLayout) => void;
  athletes: ReadonlyArray<CoachBoardAthlete>;
  focus: ReturnType<typeof useLibraryFocus>;
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  favorites: ReadonlyArray<string>;
  recent: ReadonlyArray<string>;
  onToggleFavorite: (templateId: string) => void;
  isDragging: () => boolean;
  onBeginDrag: (template: WorkoutTemplate, event: ReactPointerEvent<HTMLElement>) => void;
  onBrush?: (template: WorkoutTemplate) => void;
  brushId?: string | null;
  onCompare?: (template: WorkoutTemplate) => void;
  /** The suggestions tab (easy runs to fill the week's targets), with the count of athletes to review. */
  suggestions?: { count: number; content: ReactNode } | null;
  tab?: SidePanelTab;
  onTabChange?: (tab: SidePanelTab) => void;
};

export function BoardLibraryPanel({
  layout, onLayoutChange, athletes, focus, templates, folders, favorites, recent, onToggleFavorite, isDragging, onBeginDrag,
  onBrush, brushId, onCompare, suggestions = null, tab = 'library', onTabChange,
}: BoardLibraryPanelProps) {
  const activeTab: SidePanelTab = suggestions ? tab : 'library';
  const openTab = (next: SidePanelTab) => {
    onTabChange?.(next);
    if (!layout.open) onLayoutChange({ ...layout, open: true });
  };
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const resize = useRef<{ startX: number; startWidth: number; rtl: boolean } | null>(null);
  const wide = isWideLibrary(layout);
  const focusIds = new Set(focus.focus.map((athlete) => athlete.athleteId));
  const [focusOpen, setFocusOpen] = useState(false);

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
      data-wide={wide ? 'true' : 'false'}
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
        {suggestions ? (
          <div className="g-seg min-w-0 flex-1" role="tablist" aria-label={t('Side panel')} data-testid="side-panel-tabs">
            {(['library', 'suggestions'] as const).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                className={cn('g-seg-option', activeTab === key ? 'is-on' : '')}
                onClick={() => onTabChange?.(key)}
                data-tab={key}
              >
                {key === 'library' ? t('Library') : t('Suggestions')}
                {key === 'suggestions' && suggestions.count > 0 ? <span className="g-num opacity-80"> {suggestions.count}</span> : null}
              </button>
            ))}
          </div>
        ) : (
          <span className="g-h3 min-w-0 flex-1 truncate">{t('Library')}</span>
        )}
        {activeTab === 'library' ? (
        <>
        <button
          type="button"
          className={cn('g-icon-btn shrink-0', focus.focus.length > 0 ? 'g-btn-accent' : '')}
          aria-expanded={focusOpen}
          aria-label={t('Computed for')}
          title={t('Computed for')}
          onClick={() => setFocusOpen((open) => !open)}
          data-testid="library-focus-toggle"
        >
          <Users aria-hidden="true" />
        </button>
        <button
          type="button"
          className="g-icon-btn shrink-0"
          aria-label={wide ? t('Narrow Library') : t('Wide Library with details')}
          title={wide ? t('Narrow Library') : t('Wide Library with details')}
          onClick={() => onLayoutChange(toggleWide(layout))}
          data-testid="library-wide-toggle"
        >
          {wide ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
        </button>
        </>
        ) : null}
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

      {activeTab === 'suggestions' && suggestions ? suggestions.content : (
      <>
      {focusOpen || focus.focus.length > 0 ? (
        <section className="flex min-w-0 flex-col gap-1.5" aria-label={t('Computed for')} data-testid="library-focus">
          <div className="flex min-w-0 items-center gap-2">
            <span className="g-label min-w-0 flex-1">
              {focus.focus.length > 0
                ? tn(focus.focus.length, 'Computed for {count} athlete', 'Computed for {count} athletes')
                : t('Computed for')}
            </span>
            {focusOpen ? (
              <>
                <button type="button" className="g-btn g-btn-sm" onClick={() => focus.setAll(athletes.map((athlete) => athlete.athleteId))}>{t('Everyone on the board')}</button>
                {focus.focus.length > 0 ? <button type="button" className="g-btn g-btn-sm" onClick={focus.clear}>{t('Clear')}</button> : null}
              </>
            ) : null}
          </div>
          <div className="g-chips min-w-0" role="group" aria-label={t('Athletes in focus')}>
            {(focusOpen ? athletes : focus.focus).map((athlete) => (
              <button
                key={athlete.athleteId}
                type="button"
                className="g-chip g-chip-sm shrink-0"
                aria-pressed={focusIds.has(athlete.athleteId)}
                onClick={() => focus.toggle(athlete.athleteId)}
                data-athlete-id={athlete.athleteId}
              >
                {athlete.name}
              </button>
            ))}
          </div>
          {focus.focus.length > 1 ? (
            <p className="g-small g-muted m-0">{t('A workout dropped on one of them is scheduled for all of them.')}</p>
          ) : null}
        </section>
      ) : (
        <p className="g-small g-muted m-0">{t('Drag a workout onto a day, or use + in a day.')}</p>
      )}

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
        focus={focus.focus}
        wide={wide}
        onBrush={onBrush}
        brushId={brushId}
        onCompare={onCompare}
      />
      </>
      )}
    </GlassCard>
  );
}
