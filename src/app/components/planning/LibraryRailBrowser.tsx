import { useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { ChevronRight, MoreHorizontal, Plus, Search, Star } from 'lucide-react';
import type { WorkoutStep, WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { cn } from '../ui/utils';
import { useLibraryPrefs } from '../coach-board/useLibraryPrefs';
import { workoutMeasure, type WorkoutMeasure } from './library-groups';
import { buildRail, countLevels, filterRail, narrowRail, noRepGroups, orderGroupRows, repChoices, searchRail, type BaseRow, type RailGroup, type RailRow, type RailType } from './library-rail-model';
import { blocksToSteps, defaultBlocks, isBlockWorkout, stepsToBlocks } from './workout-blocks';
import type { OfferedWorkoutType } from './workout-code';
import { athletesKmText, estimateWorkoutForAthlete, type AthletePaceContext } from '../coach-board/athlete-estimate';
import { levelLabel, workoutLevel, type ProposalLevel } from '../coach-board/week-proposal';
import { breakAtJoints, FitOneLine } from '../brand/FitOneLine';

// The library as a type rail (approved sketch, 2026-10-27), the one way to choose a workout: the Library screen and
// step 1 of the assign flow (2026-10-31). Desktop: rail · grouped list in columns, the rail folds away. Phone: a side
// rail beside the list. A row (or "New workout") is picked; it opens in the flow's "עריכה" step, never here.

type Props = {
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  phone: boolean;
  /** The screen has its own "New workout" button (the Library's title row on the computer). */
  hideNew?: boolean;
  /** The board's side panel (computer): the types as chips over one plain list, no rail. */
  layout?: 'panel';
  /** The club's reference paces: sizes each workout's main part for its level tag. */
  pace: AthletePaceContext;
  /** A row or "New workout" was tapped. */
  onPick: (source: RailSource) => void;
  /** The row of the workout already chosen (the flow's step 1), lit; its type opens first. */
  pickedKey?: string;
  /** Whose paces size each row's km: the club's athletes (a range) or the chosen athlete (one number). */
  kmPaces?: ReadonlyArray<AthletePaceContext>;
  /** "Rebuild" on a workout that does not build in blocks: the full editor. */
  onEdit?: (template: WorkoutTemplate) => void;
  /** The ⋯ on a saved workout's row: duplicate, move to a folder, delete (one menu on the phone and the computer). */
  rowActions?: { onDuplicate: (template: WorkoutTemplate) => void; onMove: (template: WorkoutTemplate) => void; onDelete: (template: WorkoutTemplate) => void };
  /** Buttons beside the title (refresh, guide). */
  actions?: ReactNode;
  /** Phone: the search text from the screen's toolbar (the search and + buttons sit beside the tabs there). */
  query?: string;
  /** Phone: filled with "start a new workout", for the toolbar's + button. */
  newRef?: MutableRefObject<(() => void) | null>;
};

/** What a pick carries: a saved workout, a catalog shape (`base`) or a blank one of the type. */
export type RailSource = { key: string; type: OfferedWorkoutType; title: string; steps: WorkoutStep[]; notes: string; template: WorkoutTemplate | null; base: BaseRow | null; blank: boolean };
type Source = RailSource;

const TYPE_ICONS: Partial<Record<OfferedWorkoutType, string>> & { default: string } = {
  intervals: 'M3 17V9M7 17V5M11 17V9M15 17V5M19 17V9',
  tempo: 'M3 17h3V7h12v10h3',
  progression: 'M3 18h4v-4h4v-4h4V6h6',
  repetitions: 'M4 17V7M9 17V7M14 17V7M19 17V7',
  fartlek: 'M3 14c2-6 4-6 6 0s4 6 6 0 4-6 6 0',
  hills: 'M3 18l6-9 4 5 3-3 5 7z',
  easy: 'M3 15h18M12 7a2 2 0 1 1 0 4a2 2 0 0 1 0-4',
  long: 'M3 13h18M17 9l4 4-4 4',
  recovery: 'M12 5a7 7 0 1 1-7 7M5 7v5h5',
  strides: 'M3 17h4l3-10h4M12 17h4l3-10h2',
  runwalk: 'M3 15h6M12 15h2M17 15h4M6 9h12',
  test: 'M12 21a8 8 0 1 0 0-16a8 8 0 0 0 0 16M12 13l3-3M10 2h4',
  race: 'M5 21V4M5 4h12l-2 4 2 4H5',
  default: 'M5 12h14M12 5v14',
};

function TypeIcon({ type }: { type: OfferedWorkoutType }) {
  return (
    <svg className="g-rl-ti" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TYPE_ICONS[type] ?? TYPE_ICONS.default} />
    </svg>
  );
}

function FoldArrow({ className, open, label, onClick }: { className: string; open: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" className={`g-rl-fold ${className}`} data-open={open || undefined} aria-label={label} title={label} onClick={onClick}>
      <ChevronRight aria-hidden="true" />
    </button>
  );
}

const LEVELS: ProposalLevel[] = ['beginner', 'intermediate', 'advanced'];
const MEASURES: ReadonlyArray<{ id: WorkoutMeasure; label: string }> = [
  { id: 'distance', label: 'By distance' },
  { id: 'time', label: 'By time' },
  { id: 'mixed', label: 'Distance and time' },
];

const rowSteps = (row: RailRow<WorkoutTemplate>) => (row.kind === 'saved' ? row.template.steps as WorkoutStep[] : row.cell.steps);

const sourceOfRow = (row: RailRow<WorkoutTemplate>): Source => (row.kind === 'saved'
  ? { key: row.key, type: row.cls.type, title: row.code, steps: row.template.steps as WorkoutStep[], notes: row.template.notes ?? '', template: row.template, base: null, blank: false }
  : { key: row.key, type: row.cls.type, title: row.cell.code, steps: row.cell.steps, notes: '', template: null, base: row, blank: false });

/** A new workout starts from the type's first shape that builds in blocks (intervals: the default blocks). */
const blankSource = (railType: RailType<WorkoutTemplate> | undefined): Source => {
  const type = railType?.type ?? 'intervals';
  const shape = railType?.groups.flatMap((group) => group.bases).find((base) => stepsToBlocks(base.cell.steps));
  const steps = type !== 'intervals' && shape ? shape.cell.steps : blocksToSteps(defaultBlocks());
  return { key: `new:${type}`, type, title: t('New workout'), steps, notes: '', template: null, base: null, blank: true };
};

/** "New workout" of a type, for a link that carries only the type (`new=intervals`). */
export function blankRailSource(templates: ReadonlyArray<WorkoutTemplate>, folders: ReadonlyArray<WorkoutTemplateFolder>, type: string): Source {
  const rail = buildRail(templates as WorkoutTemplate[], folders);
  return blankSource(rail.find((one) => one.type === type) ?? rail.find((one) => one.type === 'intervals'));
}

export function LibraryRailBrowser({ templates, folders, phone, layout, hideNew = false, pace, kmPaces, onPick, pickedKey = '', onEdit, rowActions, actions, query: outerQuery, newRef }: Props) {
  const rail = useMemo(() => buildRail(templates as WorkoutTemplate[], folders), [templates, folders]);
  const [type, setType] = useState<OfferedWorkoutType>('intervals');
  const railType = rail.find((one) => one.type === type) ?? rail[0];
  const [ownQuery, setQuery] = useState('');
  const query = outerQuery ?? ownQuery;
  const [pick, setPick] = useState<{ rep?: string; group?: string }>({});
  const [level, setLevel] = useState<ProposalLevel | null>(null);
  const [measure, setMeasure] = useState<WorkoutMeasure | null>(null);
  const [railFolded, setRailFolded] = useState(false);
  // Favorites and recently used workouts, remembered in this browser; the chip lists them across every type.
  const prefs = useLibraryPrefs();
  const favoriteSet = useMemo(() => new Set(prefs.favorites), [prefs.favorites]);
  const [showFavorites, setShowFavorites] = useState(false);
  // The chosen workout's type opens first, once its row is there (saved rows wait for the workouts to load).
  const shownPicked = useRef('');
  useEffect(() => {
    if (!pickedKey || shownPicked.current === pickedKey) return;
    const pickedType = pickedKey.startsWith('new:')
      ? pickedKey.slice(4)
      : rail.flatMap((one) => one.groups.flatMap((group) => [...group.saved, ...group.bases])).find((row) => row.key === pickedKey)?.cls.type;
    if (!pickedType || !rail.some((one) => one.type === pickedType)) return;
    shownPicked.current = pickedKey;
    setType(pickedType as OfferedWorkoutType);
  }, [pickedKey, rail]);

  // Each row's level (quality types only), worked out from its main part like the week proposal does.
  const levels = useMemo(() => {
    const map = new Map<string, ProposalLevel | null>();
    for (const group of railType?.groups ?? []) {
      for (const row of [...group.saved, ...group.bases]) map.set(row.key, workoutLevel(row.cls.type, rowSteps(row), pace));
    }
    return map;
  }, [railType, pace]);
  // Each row's main part by distance, by time or both (every type, owner 2026-11-21).
  const measures = useMemo(() => {
    const map = new Map<string, WorkoutMeasure | null>();
    for (const group of railType?.groups ?? []) {
      for (const row of [...group.saved, ...group.bases]) map.set(row.key, workoutMeasure(row.cls.type, rowSteps(row)));
    }
    return map;
  }, [railType]);
  // The rows the search and the group (or rep) chip leave, then the distance/time chip, then the level chip. Each
  // row of chips counts what the filters before it leave, so a chip's number is what tapping it shows, and a chip
  // with nothing behind it is not shown.
  const narrowed = useMemo(() => (railType ? narrowRail(searchRail(railType, query), pick) : []), [railType, query, pick]);
  const measureCounts = useMemo(() => countLevels(narrowed, (row) => measures.get(row.key)), [narrowed, measures]);
  // The chips show only when they split the list: two kinds or more.
  const hasMeasures = measureCounts.size > 1;
  const activeMeasure = hasMeasures && measure && measureCounts.has(measure) ? measure : null;
  const measured = useMemo(
    () => (activeMeasure ? filterRail(narrowed, (row) => measures.get(row.key) === activeMeasure) : narrowed),
    [narrowed, activeMeasure, measures],
  );
  const levelCounts = useMemo(() => countLevels(measured, (row) => levels.get(row.key)), [measured, levels]);
  const hasLevels = levelCounts.size > 0;
  const activeLevel = level && levelCounts.has(level) ? level : null;
  const groups = useMemo(
    () => (activeLevel ? filterRail(measured, (row) => levels.get(row.key) === activeLevel) : measured),
    [measured, activeLevel, levels],
  );
  // Each row's whole workout in km, for the order (the club's reference pace sizes the timed parts).
  const kms = useMemo(() => {
    const map = new Map<string, number>();
    for (const group of railType?.groups ?? []) {
      for (const row of [...group.saved, ...group.bases]) map.set(row.key, estimateWorkoutForAthlete(rowSteps(row), pace).meters ?? 0);
    }
    return map;
  }, [railType, pace]);
  // Each row's km for the athletes in kmPaces: one number, or the club's low–high (a timed step runs longer for a faster athlete).
  const kmText = useMemo(() => {
    const map = new Map<string, string>();
    if (!kmPaces?.length) return map;
    for (const group of railType?.groups ?? []) {
      for (const row of [...group.saved, ...group.bases]) {
        const km = athletesKmText(rowSteps(row), kmPaces);
        if (km) map.set(row.key, km);
      }
    }
    return map;
  }, [railType, kmPaces]);
  // The beginners ladder reads step by step, as the rail model ordered it.
  const ordered = (group: RailGroup<WorkoutTemplate>) => (group.id === 'ladder'
    ? [...group.saved, ...group.bases]
    : orderGroupRows<RailRow<WorkoutTemplate>>([...group.saved, ...group.bases], (row) => levels.get(row.key), (row) => kms.get(row.key) ?? 0));
  const favoriteRows = useMemo(() => {
    const byId = new Map<string, RailRow<WorkoutTemplate>>();
    for (const one of rail) for (const group of one.groups) for (const row of group.saved) byId.set(row.template.templateId, row);
    const q = query.trim().toLowerCase();
    const pickRows = (ids: ReadonlyArray<string>) => ids.map((id) => byId.get(id)).filter((row): row is RailRow<WorkoutTemplate> => Boolean(row));
    const favs = pickRows(prefs.favorites);
    const recents = pickRows(prefs.recent.filter((id) => !favoriteSet.has(id)));
    return [...favs, ...recents].filter((row) => !q || [row.code, row.template.name, row.template.description ?? ''].some((text) => text.toLowerCase().includes(q)));
  }, [rail, prefs.favorites, prefs.recent, favoriteSet, query]);
  const startNew = () => onPick(blankSource(railType));
  if (newRef) newRef.current = startNew;

  const pickType = (next: OfferedWorkoutType) => {
    setType(next);
    setShowFavorites(false);
    setPick({});
    setLevel(null);
    setMeasure(null);
  };

  const railNav = (
    <nav className="g-rl-rail" aria-label={t('Workout type')}>
      {rail.map((one) => (
        <button
          key={one.type}
          type="button"
          className="g-rl-type"
          aria-pressed={!showFavorites && one.type === railType?.type}
          title={one.label}
          onClick={() => pickType(one.type)}
          data-testid={`lr-type-${one.type}`}
        >
          <TypeIcon type={one.type} />
          <span className="g-rl-type-name">{one.label}</span>
          {one.totalCount ? <span className="g-rl-type-count g-num">{one.totalCount}</span> : null}
        </button>
      ))}
    </nav>
  );

  const rowButton = (row: RailRow<WorkoutTemplate>) => {
    const active = pickedKey === row.key;
    const saved = row.kind === 'saved' ? row.template : null;
    const pickRow = () => {
      if (saved) prefs.markUsed(saved.templateId);
      onPick(sourceOfRow(row));
    };
    return (
      <li key={row.key} className={saved ? 'g-rl-li' : undefined}>
        <button type="button" className="g-rl-row" aria-current={active || undefined} onClick={pickRow} data-testid="lr-row">
          <FitOneLine className="g-rl-row-code" minPx={11} dir="ltr">{breakAtJoints(row.kind === 'saved' ? row.code : row.cell.code)}</FitOneLine>
          {row.kind === 'base' || kmText.has(row.key) ? (
            <span className="g-rl-row-sub">
              {kmText.has(row.key) ? (
                <span className="g-rl-row-km" data-testid="lr-row-km">
                  <span className="g-num" dir="ltr">{kmText.get(row.key)}</span> {t('km')}
                </span>
              ) : null}
              {row.kind === 'base' ? <span>{t('Build from {title}', { title: row.title })}</span> : null}
            </span>
          ) : null}
        </button>
        {saved ? (
          <>
            <button
              type="button"
              className="g-icon-btn g-rl-star"
              aria-pressed={favoriteSet.has(saved.templateId)}
              aria-label={favoriteSet.has(saved.templateId) ? t('Remove {name} from favorites', { name: saved.name }) : t('Add {name} to favorites', { name: saved.name })}
              onClick={() => prefs.toggleFavorite(saved.templateId)}
              data-testid="lr-row-star"
            >
              <Star className={cn('h-4 w-4', favoriteSet.has(saved.templateId) ? 'fill-current text-partial' : 'text-g-muted')} aria-hidden="true" />
            </button>
            {rowActions ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className="g-icon-btn g-rl-more" title={t('More actions')} aria-label={t('More actions for {name}', { name: saved.name })} data-testid="lr-row-menu">
                    <MoreHorizontal aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={8} className="z-[60] w-44">
                  {isBlockWorkout(saved.steps) ? (
                    <DropdownMenuItem onSelect={() => rowActions.onDuplicate(saved)} data-testid="lr-row-duplicate">{t('Duplicate')}</DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem onSelect={() => rowActions.onMove(saved)} data-testid="lr-row-move">{t('Move to folder')}</DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onSelect={() => rowActions.onDelete(saved)} data-testid="lr-row-delete">{t('Delete')}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </>
        ) : null}
      </li>
    );
  };

  // The ordered rows cut where the level changes: one heading per level.
  const levelRuns = (rows: RailRow<WorkoutTemplate>[]) => rows.reduce<Array<{ level: ProposalLevel | null; rows: RailRow<WorkoutTemplate>[] }>>((runs, row) => {
    const rowLevel = levels.get(row.key) ?? null;
    const last = runs[runs.length - 1];
    if (last && last.level === rowLevel) last.rows.push(row);
    else runs.push({ level: rowLevel, rows: [row] });
    return runs;
  }, []);

  const favoritesList = (
    <div className="g-rl-groups" data-testid="lr-favorites">
      <section className="g-rl-group" aria-label={t('Favorites · Recent')}>
        <header className="g-rl-group-head"><span>{t('Favorites · Recent')}</span><span className="g-rl-type-count g-num">{favoriteRows.length}</span></header>
        {favoriteRows.length ? <ul className="g-rl-rows">{favoriteRows.map(rowButton)}</ul> : <p className="g-small g-muted m-0 p-3">{t('No favorite or recent workouts yet.')}</p>}
      </section>
    </div>
  );

  const groupList = (list: RailGroup<WorkoutTemplate>[]) => showFavorites ? favoritesList : (
    <div className="g-rl-groups">
      {list.map((group) => (
        <section key={group.id} className="g-rl-group" aria-label={group.label}>
          <header className="g-rl-group-head">
            <span>{group.label}</span>
            {group.saved.length ? <span className="g-rl-type-count g-num">{t('{count} saved', { count: group.saved.length })}</span> : null}
          </header>
          {levelRuns(ordered(group)).map((run) => (
            <div key={run.level ?? 'none'} className="g-rl-level-run">
              {run.level ? (
                <div className="g-rl-level-head" data-level={run.level} data-testid="lr-level-head">
                  <span>{levelLabel(run.level)}</span><span className="g-num">{run.rows.length}</span>
                </div>
              ) : null}
              <ul className="g-rl-rows">{run.rows.map(rowButton)}</ul>
            </div>
          ))}
        </section>
      ))}
      {railType?.old.length && !query.trim() && !pick.rep && !pick.group && !activeMeasure ? (
        <section className="g-rl-group is-old" aria-label={t('Not filed automatically')}>
          <header className="g-rl-group-head"><span>{t('Not filed automatically')}</span><span className="g-rl-type-count g-num">{railType.old.length}</span></header>
          <ul className="g-rl-rows">
            {railType.old.map((template) => (
              <li key={template.templateId} className="g-rl-old">
                <FitOneLine className="g-rl-row-code" minPx={11} dir="ltr">{breakAtJoints(template.code || template.name)}</FitOneLine>
                {onEdit ? <button type="button" className="g-btn g-btn-sm" onClick={() => onEdit(template)}>{t('Rebuild')}</button> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {!list.length ? <p className="g-small g-muted m-0 p-3">{t('No workouts match your search.')}</p> : null}
    </div>
  );

  const searchInput = (
    <label className="g-search min-w-0 flex-1">
      <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="sr-only">{t('Search library workouts')}</span>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('Search name, code or description')} className="text-base" />
    </label>
  );
  const newButton = (
    <button type="button" className="g-btn g-btn-sm g-btn-accent g-rl-new" onClick={startNew} data-testid="library-new-workout">
      <Plus aria-hidden="true" />
      {t('New workout')}
    </button>
  );
  const searchBox = <div className="g-rl-search-row">{searchInput}{hideNew ? null : newButton}</div>;

  const favoritesChip = (
    <div className="g-rl-chips" role="group" aria-label={t('Favorites · Recent')}>
      <button type="button" className="g-lf-chip" aria-pressed={showFavorites} onClick={() => setShowFavorites(!showFavorites)} data-testid="lr-favorites-chip">
        <Star className="h-3.5 w-3.5" aria-hidden="true" /> {t('Favorites · Recent')}
      </button>
    </div>
  );

  // The phone's filter: exact rep lengths for intervals, then the groups with no single rep (ladder and pyramid,
  // combined); the groups for the other types.
  const chips = railType ? (railType.type === 'intervals'
    ? [
      ...repChoices(railType).filter((one) => !measure || measure === 'mixed' || one.rep.startsWith(measure === 'distance' ? 'd' : 't')).map((one) => ({ id: one.rep, label: one.label, on: pick.rep === one.rep, set: () => setPick(pick.rep === one.rep ? {} : { rep: one.rep }) })),
      ...noRepGroups(railType).map((group) => ({ id: `group-${group.id}`, label: group.label, on: pick.group === group.id, set: () => setPick(pick.group === group.id ? {} : { group: group.id }) })),
    ]
    : railType.groups.map((group) => ({ id: group.id, label: group.label, on: pick.group === group.id, set: () => setPick(pick.group === group.id ? {} : { group: group.id }) }))) : [];

  // Level filter (quality types): tap a level to see only it, tap it again for every level.
  const levelChips = hasLevels ? (
    <div className="g-rl-chips" role="group" aria-label={t('Level')} data-testid="lr-levels">
      <button type="button" className="g-lf-chip" aria-pressed={!activeLevel} onClick={() => setLevel(null)}>{t('All levels')}</button>
      {LEVELS.filter((one) => levelCounts.has(one)).map((one) => (
        <button key={one} type="button" className="g-lf-chip" aria-pressed={activeLevel === one} onClick={() => setLevel(activeLevel === one ? null : one)}>
          <span className="g-rl-level-dot" data-level={one} aria-hidden="true" />
          {levelLabel(one)} <span className="g-num g-muted">{levelCounts.get(one)}</span>
        </button>
      ))}
    </div>
  ) : null;

  // Distance or time (every type): tap one to see only it, tap it again (or "All") for both.
  const measureChips = hasMeasures ? (
    <div className="g-rl-chips" role="group" aria-label={t('By distance or time')} data-testid="lr-measures">
      <button type="button" className="g-lf-chip" aria-pressed={!activeMeasure} onClick={() => setMeasure(null)}>{t('All')}</button>
      {MEASURES.filter((one) => measureCounts.has(one.id)).map((one) => (
        <button key={one.id} type="button" className="g-lf-chip" aria-pressed={activeMeasure === one.id} onClick={() => setMeasure(activeMeasure === one.id ? null : one.id)} data-measure={one.id}>
          {t(one.label)} <span className="g-num g-muted">{measureCounts.get(one.id)}</span>
        </button>
      ))}
    </div>
  ) : null;

  // Rep length (intervals) or group (the other types): the same chips on the phone and in the computer's list.
  const chipRow = chips.length > 1 ? (
    <div className="g-rl-chips" role="group" aria-label={railType?.type === 'intervals' ? t('Distance or time') : t('Group')} data-testid="lr-chips">
      {chips.map((chip) => <button key={chip.id} type="button" className="g-lf-chip" aria-pressed={chip.on} onClick={chip.set}>{chip.label}</button>)}
    </div>
  ) : null;

  if (layout === 'panel') {
    return (
      <div className="g-rl g-rl-panel" data-testid="lr-panel">
        {actions}
        <div className="g-rl-search-row">{searchInput}</div>
        <div className="g-rl-chips" role="group" aria-label={t('Workout type')}>
          {rail.map((one) => (
            <button
              key={one.type}
              type="button"
              className="g-lf-chip"
              aria-pressed={!showFavorites && one.type === railType?.type}
              onClick={() => pickType(one.type)}
              data-testid={`lr-type-${one.type}`}
            >
              {one.label}
            </button>
          ))}
        </div>
        <div className="g-rl-panel-filters">
          {favoritesChip}
          {showFavorites ? null : measureChips}
          {showFavorites ? null : levelChips}
          {newButton}
        </div>
        {groupList(groups)}
      </div>
    );
  }

  if (phone) {
    return (
      <div className="g-rl g-rl-phone" data-folded={railFolded || undefined}>
        <div className="g-rl-phone-rail">
          <FoldArrow className="g-rl-fold-rail" open={!railFolded} label={railFolded ? t('Open the rail') : t('Fold the rail')} onClick={() => setRailFolded(!railFolded)} />
          {railNav}
        </div>
        <div className="g-rl-phone-main">
          {actions}
          {outerQuery === undefined ? searchBox : null}
          {favoritesChip}
          {showFavorites ? null : measureChips}
          {showFavorites ? null : chipRow}
          {showFavorites ? null : levelChips}
          {groupList(groups)}
        </div>
      </div>
    );
  }

  return (
    <div className="g-rl g-rl-desk" data-rail-folded={railFolded || undefined}>
      <aside className="g-rl-col g-rl-col-rail">{railNav}</aside>
      <section className="g-rl-col g-rl-col-list" aria-label={railType?.label}>
        {actions}
        {searchBox}
        {favoritesChip}
        {showFavorites ? null : measureChips}
        {showFavorites ? null : chipRow}
        {showFavorites ? null : levelChips}
        {groupList(groups)}
      </section>
      <FoldArrow className="g-rl-fold-rail" open={!railFolded} label={railFolded ? t('Open the rail') : t('Fold the rail')} onClick={() => setRailFolded(!railFolded)} />
    </div>
  );
}
