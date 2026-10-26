import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { ChevronRight, Clock3, Copy, CornerDownLeft, Eye, EyeOff, Layers, Pencil, Plus, Search, SlidersHorizontal, Star, X } from 'lucide-react';
import { t, tn } from '../../i18n/i18n.ts';
import type { WorkoutStep, WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import type { AthletePaceContext } from '../coach-board/athlete-estimate';
import { cn } from '../ui/utils';
import { FamilyCard } from './FamilyCard';
import { FamilyPhoneHome } from './FamilyPhoneHome';
import { typeColor } from '../coach-board/mobile-board';
import { FamilyMatrixPane, type CellChoice } from './FamilyMatrixPane';
import { ProgressionStagesEditor } from './ProgressionStagesEditor';
import { FartlekShapeEditor } from './FartlekShapeEditor';
import { hideClubFartlekShape, saveClubFartlekShape, useClubFartlekShapes } from './club-fartlek-shapes';
import { byUseFirst, segmentsFromSteps, type ShapeSegment } from './fartlek-shapes';
import { defaultStages, stagesCell, stagesFromSteps, type ProgressionStage } from './progression-stages';
import { cachedCells, recentTemplateIds, searchFamilies } from './family-browser-model';
import {
  buildFamilies,
  familyCells,
  familyMeasure,
  filterFamilies,
  jumpFromQuery,
  sortFamilies,
  treeCounts,
  visibleGroups,
  type FamilyFilter,
  type FamilyMeasure,
  type FamilySort,
  type LibraryFamily,
  type TemplateUse,
} from './library-families';
import { REPS_BUCKETS, REPS_BUCKET_LABELS, TYPE_GROUPS, VOLUME_BUCKETS, VOLUME_BUCKET_LABELS, type RepsBucket, type VolumeBucket } from './library-groups';
import { WORKOUT_TYPE_LABELS } from './library-folders';
import { catalogForm } from './workout-catalog-forms';
import { catalogCell, cellKey, formChips, parseCellKey, tokenText, type CatalogAxis, type CatalogParams, type ParamToken } from './workout-catalog';
import { WORKOUT_TYPE_VALUES, type OfferedWorkoutType } from './workout-code';

// The library as families (direction B): a tree rail of types and their sub-groups, a grid of family cards with
// search, filter chips and sort, and the open family's matrix. The same browser serves the library screen and step 1
// of the assign flow; the selection lives with the parent, and "assign and continue" clears it back to every family.

export type BrowserScope = 'all' | 'mine' | 'recent' | `type:${OfferedWorkoutType}` | `group:${OfferedWorkoutType}:${string}`;

export type BrowserSelection = { scope: BrowserScope; familyKey: string | null; cellKey: string | null };

export const EMPTY_SELECTION: BrowserSelection = { scope: 'all', familyKey: null, cellKey: null };

type Props = {
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  usage: ReadonlyMap<string, TemplateUse>;
  favorites: ReadonlySet<string>;
  athletes: ReadonlyArray<{ pace?: AthletePaceContext }>;
  referencePace: AthletePaceContext;
  selection: BrowserSelection;
  onSelectionChange: (next: BrowserSelection) => void;
  assignLabel: string;
  onAssign: (choice: CellChoice) => void;
  onCreate?: (choice: CellChoice) => void;
  /** A one-off workout (the stage editor's "continue without saving"): assigned without staying in the Library. */
  onAssignOnce?: (choice: CellChoice) => void;
  /** A cell nobody saved yet, opened in the builder to change before it is saved. */
  onEditCell?: (choice: CellChoice) => void;
  onDetails?: (template: WorkoutTemplate) => void;
  /** A card opens straight in the builder (the family's workout, else its catalog shape) instead of the matrix. */
  onOpenCard?: (choice: CellChoice) => void;
  /** Workouts that fit the open week (the "fits this week" row). */
  suggestedIds?: ReadonlySet<string>;
  busy?: boolean;
  /** Buttons at the end of the toolbar (a new workout). */
  actions?: ReactNode;
  /** The board's side panel: one column, the matrix in place of the grid, and "/" left to the board. */
  compact?: boolean;
  /** The phone (assign step 1): recents and type tiles first, a type's cards in one column, the matrix as a sheet. */
  phone?: boolean;
  /** A recent workout tapped on the phone: straight to the athletes. */
  onPickTemplate?: (template: WorkoutTemplate) => void;
  /** The phone's "Other" tile: the builder from scratch. */
  onBuildNew?: () => void;
};

const ANCHORS = ['R', 'I', '5K', '10K', 'T', 'HM', 'M'] as const;
const SORTS: ReadonlyArray<[FamilySort, string]> = [['usage', 'Usage'], ['volume', 'Volume'], ['name', 'A–Z']];
const MEASURES: ReadonlyArray<[FamilyMeasure, string]> = [['all', 'All'], ['distance', 'Distance'], ['time', 'Time']];

type Filters = { measure: FamilyMeasure; anchors: string[]; reps: RepsBucket[]; volume: VolumeBucket[]; idle60: boolean };
const NO_FILTERS: Filters = { measure: 'all', anchors: [], reps: [], volume: [], idle60: false };

type ShapeDraft = { shapeId: string | null; title: string; name: string; segments: ShapeSegment[] };

const isClubShape = (family: LibraryFamily<WorkoutTemplate>) => Boolean(family.form?.id.startsWith('fks-'));

const toggle = <T,>(list: ReadonlyArray<T>, value: T) => (list.includes(value) ? list.filter((one) => one !== value) : [...list, value]);
const byNumber = (x: ParamToken, y: ParamToken) => Number(x.slice(1)) - Number(y.slice(1)) || x.localeCompare(y);
const withToken = (values: ReadonlyArray<ParamToken>, token: ParamToken | undefined) =>
  !token || values.includes(token) ? [...values] : [...values, token].sort(byNumber);

function scopeFilter(scope: BrowserScope): Pick<FamilyFilter, 'type' | 'group'> {
  if (scope.startsWith('type:')) return { type: scope.slice(5) as OfferedWorkoutType };
  if (scope.startsWith('group:')) {
    const [, type, group] = scope.split(':');
    return { type: type as OfferedWorkoutType, group };
  }
  return {};
}

export function FamilyBrowser({
  templates, folders, usage, favorites, athletes, referencePace, selection, onSelectionChange, assignLabel, onAssign, onCreate,
  onAssignOnce, onEditCell, onDetails, onOpenCard, suggestedIds, busy, actions, compact = false, phone = false, onPickTemplate, onBuildNew,
}: Props) {
  const [query, setQuery] = useState('');
  const [stages, setStages] = useState<{ family: LibraryFamily<WorkoutTemplate>; initial: ProgressionStage[] } | null>(null);
  const [sort, setSort] = useState<FamilySort>('usage');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [extra, setExtra] = useState<{ familyKey: string | null; rows: ParamToken[]; cols: ParamToken[] }>({ familyKey: null, rows: [], cols: [] });
  const [shapeDraft, setShapeDraft] = useState<ShapeDraft | null>(null);
  const [menu, setMenu] = useState<{ family: LibraryFamily<WorkoutTemplate>; x: number; y: number } | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const club = useClubFartlekShapes();

  // The club's shapes are catalog forms too: the families follow every change to them.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const families = useMemo(() => buildFamilies({ templates, folders, usage }), [templates, folders, usage, club.version]);
  const isHidden = (family: LibraryFamily<WorkoutTemplate>) => Boolean(family.form && club.hidden.has(family.form.id));
  const saved = useMemo(() => families.filter((family) => !family.catalogOnly), [families]);
  const counts = useMemo(() => treeCounts(saved), [saved]);
  const recent = useMemo(() => new Set(recentTemplateIds(usage)), [usage]);
  const holds = (family: LibraryFamily<WorkoutTemplate>, ids: ReadonlySet<string>) =>
    [...family.members, ...family.combined].some((member) => ids.has(member.template.templateId));

  const { scope } = selection;
  const scoped = scopeFilter(scope);
  const searching = query.trim().length > 0;
  // Catalog shapes nobody saved yet show inside a type (or while searching); "All" stays the coach's own library.
  const withGhosts = searching || Boolean(scoped.type);
  const filterCount = (filters.measure !== 'all' ? 1 : 0) + filters.anchors.length + filters.reps.length + filters.volume.length + (filters.idle60 ? 1 : 0);

  const scopedList = useMemo(() => {
    let list = withGhosts ? families : saved;
    if (scope === 'mine') list = list.filter((family) => holds(family, favorites));
    if (scope === 'recent') list = list.filter((family) => holds(family, recent));
    list = filterFamilies(list, {
      ...scoped,
      measure: filters.measure,
      anchors: filters.anchors,
      repsBuckets: filters.reps,
      volumeBuckets: filters.volume,
      idle60: filters.idle60,
    });
    // The club's own shapes first, the most scheduled first.
    const sorted = sortFamilies(searchFamilies(list, query), sort).map((family) => ({ family, custom: isClubShape(family), uses: family.uses }));
    return byUseFirst(sorted).map((one) => one.family);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [families, saved, scope, favorites, recent, filters, query, sort, withGhosts, scoped.type, scoped.group]);
  // A hidden shape leaves the list (search still finds it); "מוסתרות" shows only those, to bring one back.
  const hiddenCount = useMemo(() => scopedList.filter(isHidden).length, [scopedList, club.hidden]); // eslint-disable-line react-hooks/exhaustive-deps
  const listHidden = showHidden && hiddenCount > 0;
  const shown = searching ? scopedList : scopedList.filter((family) => isHidden(family) === listHidden);
  const fartlekScope = scoped.type === 'fartlek';

  const shapeOf = (family: LibraryFamily<WorkoutTemplate>): ShapeSegment[] => {
    const own = club.shapes.find((shape) => shape.shapeId === family.form?.id);
    if (own) return own.segments.map((one) => ({ ...one }));
    return family.form ? segmentsFromSteps(family.form.main({ ...family.form.defaults, float: 'vshape' })) ?? [] : [];
  };

  const fits = useMemo(
    () => (suggestedIds?.size && scope === 'all' && !searching ? saved.filter((family) => holds(family, suggestedIds)).slice(0, 6) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saved, suggestedIds, scope, searching],
  );

  const jump = useMemo(() => (searching ? jumpFromQuery(query, families) : null), [families, query, searching]);

  // The phone's home (every family, no search): recents and type tiles instead of the rail and the grid.
  const phoneHome = phone && scope === 'all' && !searching;
  const types = useMemo(
    () => WORKOUT_TYPE_VALUES
      .filter((type) => TYPE_GROUPS[type]?.length && (counts.has(type) || families.some((family) => family.type === type)))
      .map((type) => ({ type, families: saved.filter((family) => family.type === type).length }))
      // The coach's own types first, then the catalog's, each in the tree's order.
      .sort((x, y) => Number(y.families > 0) - Number(x.families > 0)),
    [counts, families, saved],
  );
  const recentList = useMemo(() => {
    if (!phone) return [];
    const byId = new Map(templates.filter((template) => template.status !== 'archived').map((template) => [template.templateId, template]));
    return recentTemplateIds(usage, 8).map((id) => byId.get(id)).filter((template): template is WorkoutTemplate => Boolean(template));
  }, [phone, templates, usage]);

  // "/" puts the cursor in the search, as in the board.
  useEffect(() => {
    if (compact) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [compact]);

  const open = families.find((family) => family.key === selection.familyKey) ?? null;
  const select = (next: Partial<BrowserSelection>) => onSelectionChange({ ...selection, ...next });
  const openFamily = (family: LibraryFamily<WorkoutTemplate>, key: string | null = null) => select({ familyKey: family.key, cellKey: key });
  const openCard = (family: LibraryFamily<WorkoutTemplate>) => {
    // The phone opens the matrix sheet; its "Edit" goes on to the builder.
    const choice = onOpenCard && !phone ? cardChoice(family) : null;
    if (choice && onOpenCard) onOpenCard(choice);
    else openFamily(family);
  };

  const saveShape = async (draft: ShapeDraft, name: string, list: ShapeSegment[]) => {
    await saveClubFartlekShape(draft.shapeId, name, list);
    setShapeDraft(null);
    if (!draft.shapeId) onSelectionChange({ scope: 'type:fartlek', familyKey: null, cellKey: null });
  };

  const goJump = (event?: FormEvent) => {
    event?.preventDefault();
    if (!jump) return;
    const target = families.find((family) => family.key === jump.family.key) ?? (jump.family as LibraryFamily<WorkoutTemplate>);
    openFamily(target, jump.cellKey);
    setQuery('');
  };

  return (
    <div className={cn('g-lf', open && 'has-pane', compact && 'is-compact', phone && 'is-phone')} data-testid="family-browser">
      {phone ? null : <nav className="g-lf-rail" aria-label={t('Library tree')}>
        <RailItem on={scope === 'all'} icon={<Layers size={15} />} label={t('All workouts')} count={saved.reduce((sum, family) => sum + family.members.length + family.combined.length, 0)} onClick={() => select({ scope: 'all' })} />
        <RailItem on={scope === 'mine'} icon={<Star size={15} />} label={t('Mine')} count={favorites.size} onClick={() => select({ scope: 'mine' })} />
        <RailItem on={scope === 'recent'} icon={<Clock3 size={15} />} label={t('Recent')} count={recent.size} onClick={() => select({ scope: 'recent' })} />
        <span className="g-lf-rail-sep" aria-hidden />
        {WORKOUT_TYPE_VALUES.filter((type) => TYPE_GROUPS[type]?.length && (counts.has(type) || families.some((family) => family.type === type))).map((type) => {
          const typeOn = scoped.type === type;
          return (
            <div key={type} className="g-lf-rail-type">
              <RailItem on={scope === `type:${type}`} label={t(WORKOUT_TYPE_LABELS[type])} count={counts.get(type)?.workouts ?? 0} onClick={() => select({ scope: `type:${type}` })} />
              {typeOn ? (
                <div className="g-lf-rail-groups">
                  {visibleGroups(type, families).map((group) => (
                    <RailItem
                      key={group}
                      sub
                      on={scope === `group:${type}:${group}`}
                      label={t(TYPE_GROUPS[type].find((one) => one.id === group)?.label ?? group)}
                      count={counts.get(type)?.groups.get(group) ?? 0}
                      onClick={() => select({ scope: `group:${type}:${group}` })}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </nav>}

      <section className="g-lf-main" aria-label={t('Workout families')}>
        <form className="g-lf-search" role="search" onSubmit={goJump}>
          <Search size={16} aria-hidden />
          <input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('Search: 6×1k 10k, 3 minutes, tempo…')}
            aria-label={t('Search the Library')}
            data-testid="family-search"
          />
          {query ? <button type="button" className="g-lf-icon-btn" aria-label={t('Clear')} onClick={() => setQuery('')}><X size={14} /></button> : <kbd aria-hidden>/</kbd>}
        </form>
        {jump ? (
          <button type="button" className="g-lf-jump" onClick={() => goJump()} data-testid="family-jump">
            <CornerDownLeft size={14} aria-hidden />
            <span>{t('Jump to')}</span>
            <b>{jump.family.title}</b>
            {jump.cellKey ? <span className="g-lf-jump-cell g-num">{cellLabel(jump.cellKey)}</span> : null}
          </button>
        ) : null}

        {phoneHome ? (
          <FamilyPhoneHome
            recent={recentList}
            usage={usage}
            types={types}
            onPick={(template) => onPickTemplate?.(template)}
            onAllRecent={() => select({ scope: 'recent' })}
            onType={(type) => select({ scope: `type:${type}` })}
            onBuildNew={onBuildNew}
          />
        ) : <>
        {phone ? (
          <div className="g-lfp-scope">
            <button type="button" className="g-lf-chip" onClick={() => select({ scope: 'all' })} data-testid="family-all-types">
              <ChevronRight size={14} aria-hidden /> {t('All types')}
            </button>
            {scoped.type ? (
              <>
                <span className="g-lfp-scope-title" style={{ '--type': typeColor(scoped.type) } as CSSProperties}>{t(WORKOUT_TYPE_LABELS[scoped.type])}</span>
                {visibleGroups(scoped.type, families).length > 1 ? (
                  <div className="g-lfp-groups" role="group" aria-label={t('Workout types')}>
                    {visibleGroups(scoped.type, families).map((group) => {
                      const on = scope === `group:${scoped.type}:${group}`;
                      return (
                        <button
                          key={group}
                          type="button"
                          aria-pressed={on}
                          className={cn('g-lf-chip', on && 'is-on')}
                          onClick={() => select({ scope: on ? `type:${scoped.type!}` : `group:${scoped.type!}:${group}` })}
                        >
                          {t(TYPE_GROUPS[scoped.type!].find((one) => one.id === group)?.label ?? group)}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </>
            ) : <span className="g-lfp-scope-title">{scope === 'recent' ? t('Recent') : t('Mine')}</span>}
          </div>
        ) : null}

        <div className="g-lf-toolbar">
          <button type="button" className={cn('g-lf-chip', (filtersOpen || filterCount) && 'is-on')} aria-expanded={filtersOpen} onClick={() => setFiltersOpen((value) => !value)}>
            <SlidersHorizontal size={14} /> {t('Filter')}{filterCount ? <span className="g-lf-chip-count g-num">{filterCount}</span> : null}
          </button>
          <span className="g-lf-toolbar-sep" aria-hidden />
          <span className="g-lf-chip-label">{t('Sort')}</span>
          <div className="g-lf-chip-row" role="radiogroup" aria-label={t('Sort')}>
            {SORTS.map(([value, label]) => (
              <button key={value} type="button" role="radio" aria-checked={sort === value} className={cn('g-lf-chip', sort === value && 'is-on')} onClick={() => setSort(value)}>
                {t(label)}
              </button>
            ))}
          </div>
          {actions && !phone ? <div className="g-lf-toolbar-end">{actions}</div> : null}
        </div>
        {filtersOpen ? (
          <div className="g-lf-filters" data-testid="family-filters">
            <ChipGroup label={t('Measured by')}>
              {MEASURES.map(([value, label]) => (
                <Chip key={value} on={filters.measure === value} onClick={() => setFilters({ ...filters, measure: value })}>{t(label)}</Chip>
              ))}
            </ChipGroup>
            <ChipGroup label={t('Anchor')}>
              {ANCHORS.map((anchor) => (
                <Chip key={anchor} on={filters.anchors.includes(anchor)} anchor={anchor} onClick={() => setFilters({ ...filters, anchors: toggle(filters.anchors, anchor) })}>@{anchor}</Chip>
              ))}
            </ChipGroup>
            <ChipGroup label={t('Rep count')}>
              {REPS_BUCKETS.map((bucket) => (
                <Chip key={bucket} on={filters.reps.includes(bucket)} onClick={() => setFilters({ ...filters, reps: toggle(filters.reps, bucket) })}>{t(REPS_BUCKET_LABELS[bucket])}</Chip>
              ))}
            </ChipGroup>
            <ChipGroup label={t('Volume')}>
              {VOLUME_BUCKETS.map((bucket) => (
                <Chip key={bucket} on={filters.volume.includes(bucket)} onClick={() => setFilters({ ...filters, volume: toggle(filters.volume, bucket) })}>{t(VOLUME_BUCKET_LABELS[bucket])}</Chip>
              ))}
            </ChipGroup>
            <ChipGroup label={t('Usage')}>
              <Chip on={filters.idle60} onClick={() => setFilters({ ...filters, idle60: !filters.idle60 })}>{t('Not scheduled in 60 days')}</Chip>
            </ChipGroup>
            {filterCount ? <button type="button" className="g-lf-link" onClick={() => setFilters(NO_FILTERS)}>{t('Clear filters')}</button> : null}
          </div>
        ) : null}

        {fits.length ? (
          <div className="g-lf-fits" data-testid="family-fits">
            <h3>{t('Fits this week')}</h3>
            <div className="g-lf-grid is-row">
              {fits.map((family) => (
                <FamilyCard key={family.key} family={family} cells={cachedCells(family, usage)} selected={family.key === selection.familyKey} onOpen={() => openCard(family)} />
              ))}
            </div>
          </div>
        ) : null}

        <p className="g-lf-count" aria-live="polite">
          {tn(shown.length, '{count} family', '{count} families')}
          {!withGhosts ? <span className="g-lf-count-hint"> · {t('Pick a type to see every shape in the catalog')}</span> : null}
        </p>
        {fartlekScope && hiddenCount && !searching ? (
          <button type="button" className={cn('g-lf-chip g-fs-hidden-chip', listHidden && 'is-on')} aria-pressed={listHidden} onClick={() => setShowHidden((value) => !value)} data-testid="shapes-hidden">
            <EyeOff size={14} /> {t('Hidden')} · <span className="g-num">{hiddenCount}</span>
          </button>
        ) : null}
        {shown.length || fartlekScope ? (
          <div className="g-lf-grid">
            {fartlekScope && !listHidden ? (
              <button type="button" className="g-fs-new" onClick={() => setShapeDraft({ shapeId: null, title: t('New shape'), name: '', segments: [] })} data-testid="shape-new">
                <Plus size={18} aria-hidden />
                <b>{t('New shape')}</b>
                <span>{t('A pattern of the club: fast/float parts of your own')}</span>
              </button>
            ) : null}
            {shown.map((family) => (
              <FamilyCard
                key={family.key}
                family={family}
                cells={cachedCells(family, usage)}
                selected={family.key === selection.familyKey}
                onOpen={() => openCard(family)}
                onMenu={family.type === 'fartlek' && family.form ? (x, y) => setMenu({ family, x, y }) : undefined}
              />
            ))}
          </div>
        ) : (
          <p className="g-lf-empty">{t('No family matches. Try another word or clear the filters.')}</p>
        )}
        </>}
      </section>

      {open ? (
        <>
          <button type="button" className="g-lf-backdrop" aria-label={t('Close')} onClick={() => select({ familyKey: null, cellKey: null })} />
          <OpenFamily
            key={open.key}
            family={open}
            families={families}
            selection={selection}
            onSelect={select}
            extra={extra.familyKey === open.key ? extra : { familyKey: open.key, rows: [], cols: [] }}
            onExtra={setExtra}
            usage={usage}
            athletes={athletes}
            referencePace={referencePace}
            assignLabel={assignLabel}
            onAssign={onAssign}
            onCreate={onCreate}
            onEditCell={onEditCell}
            editSaved={phone}
            onDetails={onDetails}
            onBuildStages={(steps) => setStages({ family: open, initial: stagesFromSteps(steps) ?? defaultStages() })}
            onSaveShape={(steps) => setShapeDraft({ shapeId: null, title: t('Save as a shape'), name: '', segments: segmentsFromSteps(steps) ?? shapeOf(open) })}
            busy={busy}
          />
        </>
      ) : null}
      {menu ? (
        <>
          <button type="button" className="g-fs-menu-backdrop" aria-label={t('Close')} onClick={() => setMenu(null)} onContextMenu={(event) => { event.preventDefault(); setMenu(null); }} />
          <div
            className="g-fs-menu"
            role="menu"
            aria-label={menu.family.title}
            style={{ left: Math.max(8, Math.min(menu.x, window.innerWidth - 228)), top: Math.max(8, Math.min(menu.y, window.innerHeight - 168)) }}
            data-testid="shape-menu"
          >
            {isClubShape(menu.family) ? (
              <button type="button" role="menuitem" onClick={() => {
                const family = menu.family;
                setMenu(null);
                setShapeDraft({ shapeId: family.form!.id, title: t('Edit shape'), name: family.title, segments: shapeOf(family) });
              }}><Pencil size={14} aria-hidden /> {t('Edit')}</button>
            ) : null}
            <button type="button" role="menuitem" onClick={() => {
              const family = menu.family;
              setMenu(null);
              setShapeDraft({ shapeId: null, title: t('Duplicate and change'), name: t('{name} · copy', { name: family.title }).slice(0, 40), segments: shapeOf(family) });
            }}><Copy size={14} aria-hidden /> {t('Duplicate and change')}</button>
            <button type="button" role="menuitem" onClick={() => {
              const family = menu.family;
              setMenu(null);
              void hideClubFartlekShape(family.form!.id, !isHidden(family)).catch(() => undefined);
            }}>
              {isHidden(menu.family) ? <><Eye size={14} aria-hidden /> {t('Back to the list')}</> : <><EyeOff size={14} aria-hidden /> {t('Hide from the list')}</>}
            </button>
          </div>
        </>
      ) : null}
      {shapeDraft ? (
        <FartlekShapeEditor
          title={shapeDraft.title}
          initialName={shapeDraft.name}
          initial={shapeDraft.segments}
          onSave={(name, list) => saveShape(shapeDraft, name, list)}
          onClose={() => setShapeDraft(null)}
        />
      ) : null}
      {stages?.family.form ? (
        <ProgressionStagesEditor
          initial={stages.initial}
          saveLabel={t('Save to the library and continue')}
          onSave={(list) => {
            setStages(null);
            onAssign(stagesChoice(stages.family, list, templates));
          }}
          onContinue={onAssignOnce ? (list) => {
            setStages(null);
            onAssignOnce(stagesChoice(stages.family, list, templates));
          } : undefined}
          onClose={() => setStages(null)}
          busy={busy}
        />
      ) : null}
    </div>
  );
}

/** A card opened in the builder: the family's first workout, else its catalog shape; null (board-only or no shape) keeps the matrix. */
function cardChoice(family: LibraryFamily<WorkoutTemplate>): CellChoice | null {
  const form = family.form;
  if (!form || form.boardOnly) return null;
  return { family, cell: catalogCell(form, family.params), template: family.members[0]?.template ?? null };
}

/** The editor's stages as a matrix choice; the Library's own workout when one has the same code already. */
function stagesChoice(family: LibraryFamily<WorkoutTemplate>, list: ReadonlyArray<ProgressionStage>, templates: ReadonlyArray<WorkoutTemplate>): CellChoice {
  const cell = stagesCell(family.form!, list);
  const same = templates.find((template) => template.status !== 'archived' && template.code === cell.code) ?? null;
  return { family, cell, template: same };
}

/** The open family with the chips, "Other" rows and columns and the twin toggle resolved into one matrix. */
function OpenFamily({
  family, families, selection, onSelect, extra, onExtra, usage, athletes, referencePace, assignLabel, onAssign, onCreate, onEditCell, editSaved, onDetails, onBuildStages, onSaveShape, busy,
}: {
  family: LibraryFamily<WorkoutTemplate>;
  families: ReadonlyArray<LibraryFamily<WorkoutTemplate>>;
  selection: BrowserSelection;
  onSelect: (next: Partial<BrowserSelection>) => void;
  extra: { familyKey: string | null; rows: ParamToken[]; cols: ParamToken[] };
  onExtra: (next: { familyKey: string | null; rows: ParamToken[]; cols: ParamToken[] }) => void;
  usage: ReadonlyMap<string, TemplateUse>;
  athletes: ReadonlyArray<{ pace?: AthletePaceContext }>;
  referencePace: AthletePaceContext;
  assignLabel: string;
  onAssign: (choice: CellChoice) => void;
  onCreate?: (choice: CellChoice) => void;
  /** A cell nobody saved yet, opened in the builder to change before it is saved. */
  onEditCell?: (choice: CellChoice) => void;
  editSaved?: boolean;
  onDetails?: (template: WorkoutTemplate) => void;
  onBuildStages?: (steps: ReadonlyArray<WorkoutStep> | null) => void;
  onSaveShape?: (steps: ReadonlyArray<WorkoutStep> | null) => void;
  busy?: boolean;
}) {
  const form = family.form;
  const parsed = selection.cellKey ? parseCellKey(selection.cellKey) : null;
  const fromKey = parsed && parsed.formId === form?.id ? parsed.params : {};
  // Chip values (pace, rep length, float) come from the chosen cell, else the family's own.
  const chipParams: CatalogParams = {};
  (form ? formChips(form) : []).forEach((axis) => {
    const value = fromKey[axis.key];
    if (value && value !== family.params[axis.key]) chipParams[axis.key] = value;
  });
  const rows = withToken(extra.rows.reduce((list, token) => withToken(list, token), [...family.rows]), form ? fromKey[form.rows.key] : undefined);
  const cols = form?.cols
    ? withToken(extra.cols.reduce((list, token) => withToken(list, token), [...family.cols]), fromKey[form.cols.key])
    : [];
  const chipKey = JSON.stringify(chipParams);
  const cells = useMemo(
    () => familyCells({ ...family, rows, cols }, usage, chipParams),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [family, usage, rows.join(), cols.join(), chipKey],
  );

  if (!form) {
    return (
      <FamilyMatrixPaneCombined family={family} onDetails={onDetails} onClose={() => onSelect({ familyKey: null, cellKey: null })} />
    );
  }

  const selectedKey = cells.flat().some((state) => state.cell.key === selection.cellKey) ? selection.cellKey : null;

  const onChip = (axis: CatalogAxis, token: ParamToken) => {
    if (axis.kind === 'anchor' && token.startsWith('a')) {
      // Another anchor is another family on the same shape: open it when the coach has one.
      const sibling = families.find((one) => one.form?.id === form.id && one.anchor === token.slice(1) && one.key !== family.key);
      if (sibling) {
        onSelect({ familyKey: sibling.key, cellKey: null });
        return;
      }
    }
    const base = selectedKey ? parseCellKey(selectedKey)?.params ?? {} : { ...family.params };
    onSelect({ cellKey: cellKey(form, { ...base, ...chipParams, [axis.key]: token }) });
  };

  const twinForm = form.twin ? catalogForm(form.twin) : null;
  const twinFamily = twinForm
    ? families.find((one) => one.form?.id === twinForm.id && one.anchor === family.anchor) ?? families.find((one) => one.form?.id === twinForm.id) ?? null
    : null;
  const measure = familyMeasure(family);
  const twin = twinFamily && measure !== 'all'
    ? { label: t('Measured by'), active: measure, onToggle: () => onSelect({ familyKey: twinFamily.key, cellKey: null }) }
    : null;

  return (
    <FamilyMatrixPane
      family={family}
      cells={cells}
      rows={rows}
      cols={cols}
      selectedKey={selectedKey}
      onSelectCell={(key) => onSelect({ cellKey: key })}
      onChip={onChip}
      onAddRow={(token) => {
        onExtra({ ...extra, familyKey: family.key, rows: [...extra.rows, token] });
        const anchor = cells.flat().find((state) => state.cell.key === selectedKey)?.cell.params ?? { ...family.params, ...chipParams };
        onSelect({ cellKey: cellKey(form, { ...anchor, [form.rows.key]: token }) });
      }}
      onAddCol={(token) => {
        if (!form.cols) return;
        onExtra({ ...extra, familyKey: family.key, cols: [...extra.cols, token] });
        const anchor = cells.flat().find((state) => state.cell.key === selectedKey)?.cell.params ?? { ...family.params, ...chipParams };
        onSelect({ cellKey: cellKey(form, { ...anchor, [form.cols.key]: token }) });
      }}
      twin={twin}
      usage={usage}
      athletes={athletes}
      referencePace={referencePace}
      assignLabel={assignLabel}
      onAssign={onAssign}
      onCreate={onCreate}
      onEditCell={onEditCell}
      editSaved={editSaved}
      onDetails={onDetails}
      onBuildStages={onBuildStages}
      onSaveShape={onSaveShape}
      onClose={() => onSelect({ familyKey: null, cellKey: null })}
      busy={busy}
    />
  );
}

/** A family of odd structures only (no catalog shape fits): its workouts as a list. */
function FamilyMatrixPaneCombined({ family, onDetails, onClose }: { family: LibraryFamily<WorkoutTemplate>; onDetails?: (template: WorkoutTemplate) => void; onClose: () => void }) {
  return (
    <section className="g-lf-pane" aria-label={family.title} data-testid="family-pane">
      <div className="g-lf-sheet-grab" aria-hidden />
      <header className="g-lf-pane-head">
        <div className="min-w-0">
          <h2 className="g-lf-pane-title">{t('Combined')}</h2>
          <p className="g-lf-pane-sub">{tn(family.combined.length, '{count} version', '{count} versions')}</p>
        </div>
        <button type="button" className="g-lf-icon-btn g-lf-pane-close" aria-label={t('Close')} onClick={onClose}><X size={16} /></button>
      </header>
      <div className="g-lf-combined">
        <ul>
          {family.combined.map(({ template }) => (
            <li key={template.templateId}>
              <button type="button" onClick={() => onDetails?.(template)} disabled={!onDetails}>
                <span className="min-w-0 truncate">{template.name}</span>
                <bdi dir="ltr" className="g-lf-combined-code">{template.code}</bdi>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** "6 × @10K" for the search-jump line. */
function cellLabel(key: string): string {
  const parsed = parseCellKey(key);
  const form = parsed ? catalogForm(parsed.formId) : null;
  if (!parsed || !form) return '';
  const parts = [form.rows, form.cols, ...formChips(form)]
    .filter((axis): axis is CatalogAxis => Boolean(axis && parsed.params[axis.key]))
    .map((axis) => tokenText(parsed.params[axis.key], axis));
  return parts.join(' · ');
}

function RailItem({ on, label, count, icon, sub, onClick }: { on: boolean; label: string; count: number; icon?: ReactNode; sub?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={cn('g-lf-rail-item', sub && 'is-sub', on && 'is-on')} aria-current={on ? 'true' : undefined} onClick={onClick}>
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count ? <span className="g-lf-rail-count g-num">{count}</span> : null}
    </button>
  );
}

function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="g-lf-chip-row" role="group" aria-label={label}>
      <span className="g-lf-chip-label">{label}</span>
      {children}
    </div>
  );
}

function Chip({ on, anchor, onClick, children }: { on: boolean; anchor?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} className={cn('g-lf-chip', on && 'is-on')} data-anchor={anchor?.toLowerCase()} onClick={onClick}>
      {children}
    </button>
  );
}
