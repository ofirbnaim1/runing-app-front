import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { WorkoutTemplate } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatWorkoutMeta, StepsStructureBar } from '../planning/WorkoutStructureBar';
import { liveWorkoutCode } from '../planning/workout-code';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog';
import { PALETTE_SECTION_LABELS, paletteSections } from './command-palette';
import { RecipeTable, WorkoutTypeTag } from './LibraryRecipeCard';

// Board studio, stage 4: the command palette. Type, move with the arrows, see the workout on the side; Enter
// assigns it to the targets picked on the board (with none it is picked up as the brush), Shift+Enter assigns
// and moves the targets to the next day.

export type BoardCommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: ReadonlyArray<WorkoutTemplate>;
  favorites: ReadonlyArray<string>;
  recent: ReadonlyArray<string>;
  /** The workouts the targets had on the same day last week. */
  lastWeek: ReadonlyArray<string>;
  /** "3 targets · Tue 27"; or how Enter works with no targets. */
  targetLabel: string;
  hasTargets: boolean;
  onChoose: (template: WorkoutTemplate, next: boolean) => void;
};

export function BoardCommandPalette({
  open, onOpenChange, templates, favorites, recent, lastWeek, targetLabel, hasTargets, onChoose,
}: BoardCommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) setQuery('');
  }, [open]);
  useEffect(() => setActive(0), [query, open]);
  const sections = useMemo(
    () => paletteSections({ templates, query, recent, favorites, lastWeek }),
    [favorites, lastWeek, query, recent, templates],
  );
  const flat = useMemo(() => sections.flatMap((section) => section.items), [sections]);
  const activeIndex = Math.min(active, flat.length - 1);
  const current = flat[activeIndex] ?? null;
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (flat.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((index) => (Math.min(index, flat.length - 1) + step + flat.length) % flat.length);
    } else if (event.key === 'Enter' && current) {
      event.preventDefault();
      onChoose(current, event.shiftKey && hasTargets);
    }
  };

  let index = -1;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 p-0 sm:max-w-4xl sm:p-0" data-testid="board-palette">
        <DialogTitle className="sr-only">{t('Find a workout')}</DialogTitle>
        <div className="flex min-w-0 items-center gap-2 border-b border-g-hair px-4 py-3 pe-12">
          <Search className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <input
            autoFocus
            className="g-palette-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t('Type a workout: 5x1000, threshold, long 18k…')}
            role="combobox"
            aria-expanded="true"
            aria-controls="board-palette-list"
            aria-activedescendant={current ? `board-palette-${current.templateId}` : undefined}
            aria-label={t('Find a workout')}
            data-testid="board-palette-input"
          />
        </div>
        <DialogDescription className="m-0 px-4 pt-2" data-testid="board-palette-targets">{targetLabel}</DialogDescription>
        <div className="grid min-h-0 min-w-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <div ref={listRef} id="board-palette-list" role="listbox" aria-label={t('Workouts')} className="flex max-h-[55vh] min-w-0 flex-col gap-2 overflow-y-auto p-2">
            {flat.length === 0 ? <p className="g-small g-muted m-0 p-3">{t('No workout matches')}</p> : sections.map((section) => (
              <div key={section.id} role="group" aria-label={t(PALETTE_SECTION_LABELS[section.id])} className="flex min-w-0 flex-col">
                <div className="g-palette-section">{t(PALETTE_SECTION_LABELS[section.id])}</div>
                {section.items.map((template) => {
                  index += 1;
                  const position = index;
                  const selected = position === activeIndex;
                  return (
                    <div
                      key={template.templateId}
                      id={`board-palette-${template.templateId}`}
                      role="option"
                      aria-selected={selected}
                      data-active={selected ? 'true' : undefined}
                      className="g-palette-item"
                      onPointerMove={() => { if (!selected) setActive(position); }}
                      onClick={() => onChoose(template, false)}
                    >
                      <WorkoutTypeTag workoutType={template.workoutType} />
                      <span className="min-w-0 flex-1 truncate">{template.name}</span>
                      <span className="g-small g-num g-muted shrink-0">{formatWorkoutMeta(template.steps, { withSteps: false }).split(' · ')[0]}</span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <aside className="hidden max-h-[55vh] min-w-0 flex-col gap-3 overflow-y-auto border-s border-g-hair p-4 sm:flex" aria-label={t('Preview')} data-testid="board-palette-preview">
            {current ? (
              <>
                <div className="flex min-w-0 items-center gap-2">
                  <WorkoutTypeTag workoutType={current.workoutType} />
                  <h3 className="g-h3 m-0 min-w-0 truncate">{current.name}</h3>
                </div>
                {liveWorkoutCode(current) ? <p className="g-small g-num g-sub m-0"><bdi>{liveWorkoutCode(current)}</bdi></p> : null}
                <StepsStructureBar steps={current.steps} height={36} />
                <RecipeTable steps={current.steps} />
              </>
            ) : null}
          </aside>
        </div>
        <div className="g-small g-muted flex min-w-0 flex-wrap gap-x-4 gap-y-1 border-t border-g-hair px-4 py-2">
          <span><kbd className="g-kbd">↑↓</kbd> {t('Move')}</span>
          <span><kbd className="g-kbd">{'Enter'}</kbd> {hasTargets ? t('Assign') : t('Pick up as a brush')}</span>
          {hasTargets ? <span><kbd className="g-kbd">{'Shift+Enter'}</kbd> {t('Assign and go to the next day')}</span> : null}
          <span><kbd className="g-kbd">{'Esc'}</kbd> {t('Close')}</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
