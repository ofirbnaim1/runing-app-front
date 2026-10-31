import { useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { ChevronRight, Plus, Search, X } from 'lucide-react';
import type { WorkoutStep, WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n';
import { BlockBuilder } from './BlockBuilder';
import { CoachTipsPanel } from './CoachTips';
import { buildRail, narrowRail, orderGroupRows, repChoices, searchRail, type BaseRow, type RailGroup, type RailRow, type RailType, type SavedRow } from './library-rail-model';
import { StepsStructureBar } from './WorkoutStructureBar';
import { blocksCode, blocksToSteps, defaultBlocks, stepsToBlocks, type WorkoutBlock } from './workout-blocks';
import type { OfferedWorkoutType } from './workout-code';
import { describeWorkout } from './workout-description';
import { estimateWorkoutForAthlete, type AthletePaceContext } from '../coach-board/athlete-estimate';
import { levelLabel, workoutLevel, type ProposalLevel } from '../coach-board/week-proposal';
import { readLibraryDraft, writeLibraryDraft } from './library-draft';

// The library as a type rail (approved sketch, 2026-10-27). Desktop: rail · grouped list · builder, the rail and the
// list fold away. Phone: a side rail beside the list, a row opens the builder full screen. A changed library workout
// is saved as a new one (filed by its main block) only when the coach assigns it; the one it started from stays.

/** A saved workout or a fresh one, as the page stores it. */
export type RailDraft = { workoutType: OfferedWorkoutType; code: string; notes: string; steps: WorkoutStep[] };

type Props = {
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  phone: boolean;
  /** The club's reference paces: sizes each workout's main part for its level tag. */
  pace: AthletePaceContext;
  /** Creates the workout (`templateId` null) or updates the one saved earlier from the same start. */
  onSave: (draft: RailDraft, templateId: string | null) => Promise<WorkoutTemplate | null>;
  onAssign: (template: WorkoutTemplate) => void;
  /** An easy or recovery shape, unchanged: placed on the board, never saved. */
  onAssignCell: (cellKey: string) => void;
  /** The full editor (name, description, notes). */
  onEdit: (template: WorkoutTemplate) => void;
  /** A changed or new workout, unsaved: the full editor opens with it and nothing is stored until it is saved there. */
  onEditDraft: (draft: RailDraft) => void;
  /** Buttons beside the title (refresh, guide). */
  actions?: ReactNode;
  /** Phone: the search text from the screen's toolbar (the search and + buttons sit beside the tabs there). */
  query?: string;
  /** Phone: filled with "start a new workout", for the toolbar's + button. */
  newRef?: MutableRefObject<(() => void) | null>;
  /** The coach: the open workout (and its unsaved changes) is kept for them when they leave the screen. */
  draftOwner?: string;
};

type Source = { key: string; type: OfferedWorkoutType; title: string; steps: WorkoutStep[]; notes: string; template: WorkoutTemplate | null; base: BaseRow | null; blank: boolean };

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

/** SKETCH ONLY (2026-10-31): the order the coach compares in the sketch; fixed to the chosen one before merge. */
export const LIBRARY_ORDER = { legacy: false, restLongFirst: true, levelHeads: true };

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

export function LibraryRailBrowser({ templates, folders, phone, pace, onSave, onAssign, onAssignCell, onEdit, onEditDraft, actions, query: outerQuery, newRef, draftOwner = '' }: Props) {
  const rail = useMemo(() => buildRail(templates as WorkoutTemplate[], folders), [templates, folders]);
  const [type, setType] = useState<OfferedWorkoutType>('intervals');
  const railType = rail.find((one) => one.type === type) ?? rail[0];
  const [ownQuery, setQuery] = useState('');
  const query = outerQuery ?? ownQuery;
  const [pick, setPick] = useState<{ rep?: string; group?: string }>({});
  const [level, setLevel] = useState<ProposalLevel | null>(null);
  const [railFolded, setRailFolded] = useState(false);
  const [listFolded, setListFolded] = useState(false);
  const [source, setSource] = useState<Source | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [blocks, setBlocks] = useState<WorkoutBlock[] | null>(null);
  // The code the blocks had when opened: only a change from it is a change (a stored code may be spelled differently).
  const [startCode, setStartCode] = useState('');
  const [busy, setBusy] = useState(false);
  // The workout saved from each start, so further changes update it instead of adding another.
  const autoIds = useRef(new Map<string, string>());
  const saveChain = useRef<Promise<WorkoutTemplate | null>>(Promise.resolve(null));
  // The workout open when the coach left (the assign flow, another tab, back) opens again with its changes.
  const restore = useRef(readLibraryDraft(draftOwner).rail ?? null);

  // Each row's level (quality types only), worked out from its main part like the week proposal does.
  const levels = useMemo(() => {
    const map = new Map<string, ProposalLevel | null>();
    for (const group of railType?.groups ?? []) {
      for (const row of [...group.saved, ...group.bases]) map.set(row.key, workoutLevel(row.cls.type, rowSteps(row), pace));
    }
    return map;
  }, [railType, pace]);
  const levelCounts = useMemo(() => {
    const counts = new Map<ProposalLevel, number>();
    for (const one of levels.values()) if (one) counts.set(one, (counts.get(one) ?? 0) + 1);
    return counts;
  }, [levels]);
  const hasLevels = levelCounts.size > 0;
  const activeLevel = hasLevels ? level : null;
  const groups = useMemo(() => {
    const narrowed = railType ? narrowRail(searchRail(railType, query), pick) : [];
    if (!activeLevel) return narrowed;
    const keep = (row: RailRow<WorkoutTemplate>) => levels.get(row.key) === activeLevel;
    return narrowed
      .map((group) => ({ ...group, saved: group.saved.filter(keep), bases: group.bases.filter(keep) }))
      .filter((group) => group.saved.length + group.bases.length > 0);
  }, [railType, query, pick, activeLevel, levels]);
  // Each row's whole workout in km, for the order (the club's reference pace sizes the timed parts).
  const kms = useMemo(() => {
    const map = new Map<string, number>();
    for (const group of railType?.groups ?? []) {
      for (const row of [...group.saved, ...group.bases]) map.set(row.key, estimateWorkoutForAthlete(rowSteps(row), pace).meters ?? 0);
    }
    return map;
  }, [railType, pace]);
  const ordered = (group: RailGroup<WorkoutTemplate>): RailRow<WorkoutTemplate>[] => (LIBRARY_ORDER.legacy
    ? [...group.saved, ...group.bases]
    : orderGroupRows<RailRow<WorkoutTemplate>>([...group.saved, ...group.bases], (row) => levels.get(row.key), (row) => kms.get(row.key) ?? 0, LIBRARY_ORDER));
  const codes = useMemo(() => new Map(templates.map((one) => [one.code ?? '', one])), [templates]);

  const open = (next: Source) => {
    setSource(next);
    const opened = stepsToBlocks(next.steps);
    setBlocks(opened);
    setStartCode(opened && !next.blank ? blocksCode(next.type, opened) : '');
    if (phone) setSheetOpen(true);
  };

  // The first workout of the type is open on desktop.
  useEffect(() => {
    if (phone || !railType) return;
    if (source && source.type === railType.type) return;
    const first = railType.groups.flatMap((group) => [...group.saved, ...group.bases])[0];
    if (first) open(sourceOfRow(first));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [railType?.type, phone]);

  // After the first-open above, so the kept workout wins; saved rows wait for the workouts to load.
  useEffect(() => {
    const draft = restore.current;
    if (!draft) return;
    const row = rail.flatMap((one) => one.groups.flatMap((group) => [...group.saved, ...group.bases])).find((one) => one.key === draft.key);
    const fresh = draft.key.startsWith('new:') ? blankSource(rail.find((one) => one.type === draft.type)) : null;
    if (!row && !fresh) {
      // Only a saved row can still be loading; anything else is gone (renamed, deleted).
      if (templates.length > 0 || !draft.key.startsWith('t:')) restore.current = null;
      return;
    }
    restore.current = null;
    setType(row ? row.cls.type : draft.type);
    open(row ? sourceOfRow(row) : fresh as Source);
    if (draft.blocks) setBlocks(draft.blocks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rail, templates.length]);

  const steps = blocks ? blocksToSteps(blocks) : source?.steps ?? [];
  const liveCode = source ? (blocks ? blocksCode(source.type, blocks) : source.title) : '';
  const changed = Boolean(source && blocks && liveCode !== startCode);
  const code = source && !changed && !source.blank ? source.title : liveCode;

  // Kept until the coach closes it (phone) or opens another; "Assign" keeps the saved one open for "Change workout".
  useEffect(() => {
    if (restore.current) return;
    writeLibraryDraft(draftOwner, { rail: source && (!phone || sheetOpen) ? { key: source.key, type: source.type, blocks: changed ? blocks : null } : null });
  }, [draftOwner, source, blocks, changed, phone, sheetOpen]);

  const save = (): Promise<WorkoutTemplate | null> => {
    if (!source || !blocks) return Promise.resolve(source?.template ?? null);
    const draft: RailDraft = { workoutType: source.type, code, notes: source.notes, steps: blocksToSteps(blocks) };
    const key = source.key;
    const run = async () => {
      const known = autoIds.current.get(key) ?? null;
      const same = codes.get(code);
      if (same && same.templateId !== known) return same;
      const saved = await onSave(draft, known);
      if (saved) autoIds.current.set(key, saved.templateId);
      return saved;
    };
    saveChain.current = saveChain.current.then(run, run);
    return saveChain.current;
  };

  const assign = async () => {
    if (!source) return;
    if (!changed && source.template) { onAssign(source.template); return; }
    if (!changed && source.base?.form.boardOnly) { onAssignCell(source.base.cell.key); return; }
    setBusy(true);
    try {
      const saved = await save();
      if (!saved) return;
      writeLibraryDraft(draftOwner, { rail: { key: `t:${saved.templateId}`, type: source.type, blocks: null } });
      onAssign(saved);
    } finally {
      setBusy(false);
    }
  };

  const edit = () => {
    if (!source) return;
    if (!changed && source.template) { onEdit(source.template); return; }
    // Saved earlier by "Assign": edit that one. Otherwise nothing goes to the Library before "Assign".
    const known = autoIds.current.get(source.key);
    const saved = known ? templates.find((one) => one.templateId === known) : undefined;
    if (saved) { onEdit(saved); return; }
    if (!blocks) return;
    onEditDraft({ workoutType: source.type, code, notes: source.notes, steps: blocksToSteps(blocks) });
  };

  const startNew = () => {
    const next = blankSource(railType);
    open(next);
    if (!phone) { setRailFolded(true); setListFolded(true); }
  };
  if (newRef) newRef.current = startNew;

  const pickType = (next: OfferedWorkoutType) => {
    setType(next);
    setPick({});
    setLevel(null);
  };

  const railNav = (
    <nav className="g-rl-rail" aria-label={t('Workout type')}>
      {rail.map((one) => (
        <button
          key={one.type}
          type="button"
          className="g-rl-type"
          aria-pressed={one.type === railType?.type}
          title={one.label}
          onClick={() => pickType(one.type)}
          data-testid={`lr-type-${one.type}`}
        >
          <TypeIcon type={one.type} />
          <span className="g-rl-type-name">{one.label}</span>
          {one.savedCount ? <span className="g-rl-type-count g-num">{one.savedCount}</span> : null}
        </button>
      ))}
    </nav>
  );

  const rowButton = (row: RailRow<WorkoutTemplate>) => {
    const active = source?.key === row.key;
    const fresh = row.kind === 'saved' && [...autoIds.current.values()].includes(row.template.templateId);
    const rowLevel = LIBRARY_ORDER.levelHeads && !LIBRARY_ORDER.legacy ? null : levels.get(row.key);
    return (
      <li key={row.key}>
        <button type="button" className="g-rl-row" aria-current={active || undefined} onClick={() => open(sourceOfRow(row))} data-testid="lr-row">
          <span className="g-rl-row-code" dir="ltr">{row.kind === 'saved' ? row.code : row.cell.code}</span>
          {rowLevel || row.kind === 'base' || fresh ? (
            <span className="g-rl-row-sub">
              {rowLevel ? <span className="g-rl-level" data-level={rowLevel} data-testid="lr-level">{levelLabel(rowLevel)}</span> : null}
              {row.kind === 'base' ? <span>{t('Build from {title}', { title: row.title })}</span>
                : fresh ? <span className="g-rl-badge is-fresh">{t('Saved just now')}</span> : null}
            </span>
          ) : null}
        </button>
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

  const groupList = (list: RailGroup<WorkoutTemplate>[]) => (
    <div className="g-rl-groups">
      {list.map((group) => (
        <section key={group.id} className="g-rl-group" aria-label={group.label}>
          <header className="g-rl-group-head">
            <span>{group.label}</span>
            {group.saved.length ? <span className="g-rl-type-count g-num">{t('{count} saved', { count: group.saved.length })}</span> : null}
          </header>
          {LIBRARY_ORDER.levelHeads && !LIBRARY_ORDER.legacy ? levelRuns(ordered(group)).map((run) => (
            <div key={run.level ?? 'none'} className="g-rl-level-run">
              {run.level ? (
                <div className="g-rl-level-head" data-level={run.level} data-testid="lr-level-head">
                  <span>{levelLabel(run.level)}</span><span className="g-num">{run.rows.length}</span>
                </div>
              ) : null}
              <ul className="g-rl-rows">{run.rows.map(rowButton)}</ul>
            </div>
          )) : <ul className="g-rl-rows">{ordered(group).map(rowButton)}</ul>}
        </section>
      ))}
      {railType?.old.length && !query.trim() && !pick.rep && !pick.group ? (
        <section className="g-rl-group is-old" aria-label={t('Not filed automatically')}>
          <header className="g-rl-group-head"><span>{t('Not filed automatically')}</span><span className="g-rl-type-count g-num">{railType.old.length}</span></header>
          <ul className="g-rl-rows">
            {railType.old.map((template) => (
              <li key={template.templateId} className="g-rl-old">
                <span className="g-rl-row-code" dir="ltr">{template.code || template.name}</span>
                <button type="button" className="g-btn g-btn-sm" onClick={() => onEdit(template)}>{t('Rebuild')}</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {!list.length ? <p className="g-small g-muted m-0 p-3">{t('No workouts match your search.')}</p> : null}
    </div>
  );

  const searchBox = (
    <div className="g-rl-search-row">
      <label className="g-search min-w-0 flex-1">
        <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="sr-only">{t('Search library workouts')}</span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('Search name, code or description')} className="text-base" />
      </label>
      <button type="button" className="g-btn g-btn-sm g-btn-accent g-rl-new" onClick={startNew} data-testid="library-new-workout">
        <Plus aria-hidden="true" />
        {t('New workout')}
      </button>
    </div>
  );

  // The phone's filter: exact rep lengths for intervals, the groups for the other types.
  const chips = railType ? (railType.type === 'intervals'
    ? repChoices(railType).map((one) => ({ id: one.rep, label: one.label, on: pick.rep === one.rep, set: () => setPick(pick.rep === one.rep ? {} : { rep: one.rep }) }))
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

  const about = source ? ((source.template?.description ?? '').trim() || (blocks ? describeWorkout(source.type, blocks) : '')) : '';
  const pane = source ? (
    <div className="g-rl-pane" data-testid="lr-pane">
      <StepsStructureBar steps={steps} height={30} />
      {blocks ? (
        <BlockBuilder blocks={blocks} onChange={setBlocks} code={code} />
      ) : (
        <div className="g-bb-note g-bb-old">
          <span className="g-badge g-badge-partial">{t('Old structure')}</span>
          <span className="min-w-0 flex-1">{t('Kept as it is. It keeps working; to change the steps, rebuild it in blocks.')}</span>
        </div>
      )}
      {/* What the athlete reads (or the builder's suggestion when it is empty), the coach's notes and the professional tips. */}
      {about || source.notes ? (
        <dl className="g-rl-about" data-testid="lr-about">
          {about ? <div><dt>{t('About this workout')}</dt><dd>{about}</dd></div> : null}
          {source.notes ? <div><dt>{t('Coach notes')}</dt><dd>{source.notes}</dd></div> : null}
        </dl>
      ) : null}
      <CoachTipsPanel tips={source.template?.coachTips} />
      {/* Pinned to the bottom: the live code (no Hebrew line under it) and the actions. */}
      <div className="g-rl-foot" data-testid="lr-foot">
        <div className="g-rl-pane-head">
          <h2 className="g-rl-code" dir="ltr" data-testid="lr-code">{source.blank && !blocks ? source.title : code}</h2>
        </div>
        <div className="g-rl-actions">
          <button type="button" className="g-btn g-btn-accent" onClick={() => void assign()} disabled={busy} data-testid="lr-assign">{t('Assign')}</button>
          <button type="button" className="g-btn" onClick={edit} disabled={busy} data-testid="lr-edit">{t('Edit')}</button>
        </div>
      </div>
    </div>
  ) : (
    <p className="g-small g-muted m-0 p-6">{t('Pick a workout from the list.')}</p>
  );

  // Rep length (intervals) or group (the other types): the same chips on the phone and in the computer's list.
  const chipRow = chips.length > 1 ? (
    <div className="g-rl-chips" role="group" aria-label={railType?.type === 'intervals' ? t('Distance or time') : t('Group')} data-testid="lr-chips">
      {chips.map((chip) => <button key={chip.id} type="button" className="g-lf-chip" aria-pressed={chip.on} onClick={chip.set}>{chip.label}</button>)}
    </div>
  ) : null;

  if (phone) {
    return (
      <div className="g-rl g-rl-phone" data-folded={railFolded || undefined}>
        <div className="g-rl-phone-rail">
          <FoldArrow className="g-rl-fold-rail" open={!railFolded} label={railFolded ? t('Open the rail') : t('Fold the rail')} onClick={() => setRailFolded(!railFolded)} />
          {railNav}
        </div>
        <div className="g-rl-phone-main">
          {actions}
          {chipRow}
          {levelChips}
          {groupList(groups)}
        </div>
        {sheetOpen && source ? (
          <div className="g-rl-sheet" role="dialog" aria-modal="true" aria-label={code}>
            <div className="g-rl-sheet-top">
              <button type="button" className="g-icon-btn" aria-label={t('Close')} onClick={() => setSheetOpen(false)}><X aria-hidden="true" /></button>
            </div>
            <div className="g-rl-sheet-body">{pane}</div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="g-rl g-rl-desk" data-rail-folded={railFolded || undefined} data-list-folded={listFolded || undefined}>
      <aside className="g-rl-col g-rl-col-rail">{railNav}</aside>
      <section className="g-rl-col g-rl-col-list" aria-label={railType?.label} data-folded={listFolded || undefined} {...(listFolded ? { inert: '' } : {})}>
        {searchBox}
        {chipRow}
        {levelChips}
        {groupList(groups)}
      </section>
      <section className="g-rl-col g-rl-col-pane">{actions}{pane}</section>
      <FoldArrow className="g-rl-fold-rail" open={!railFolded} label={railFolded ? t('Open the rail') : t('Fold the rail')} onClick={() => setRailFolded(!railFolded)} />
      <FoldArrow className="g-rl-fold-list" open={!listFolded} label={listFolded ? t('Open the list') : t('Fold the list')} onClick={() => setListFolded(!listFolded)} />
    </div>
  );
}
