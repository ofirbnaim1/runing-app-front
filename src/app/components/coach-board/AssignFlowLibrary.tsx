import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { ArrowRight, ChevronLeft, FolderPlus, LayoutGrid, List, MoreHorizontal, Pencil, Plus, Search, Star, Trash2 } from 'lucide-react';
import { t, tn } from '../../i18n/i18n.ts';
import { createWorkoutTemplateFolder, deleteWorkoutTemplateFolder, renameWorkoutTemplateFolder, updateWorkoutTemplate } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { cn } from '../ui/utils';
import { UNFILED_FOLDER_ID } from '../planning/library-folders';
import { toPlanSteps } from '../planning/workout-builder-state';
import { CoachTipsPanel } from '../planning/CoachTips';
import { WorkoutCodeChip } from '../planning/WorkoutCodeChip';
import { liveWorkoutCode } from '../planning/workout-code';
import { formatPlannedDistance } from '../../utils/formatters';
import { describeBoardDay } from '../planning/assignment-board';
import { estimatePart, estimateWorkoutForAthlete, type AthletePaceContext } from './athlete-estimate';
import { libraryItemType, searchLibrary } from './library-search';
import { WorkoutTypeTag } from './LibraryRecipeCard';
import {
  assignParts,
  AUTO_TYPE_FOLDER_PREFIX,
  explorerFolderOf,
  explorerFolders,
  isFixedFolder,
  folderPath,
  paceTone,
  recipeCard,
  stridesLine,
  sortTemplates,
  type ExplorerFolder,
  type FolderSort,
  type LastUse,
  type MainBlock,
} from './assign-flow';

// Assign flow, step 1: the Library as an Explorer. Large folders ("Workout types", "My folders"), open one
// with a double click, rename in place, a right-click menu; inside a folder the workouts are a short list
// (the main sets and the km) next to a preview pane with the whole workout and the coach-only tips.

type Owner = { clubId: string; coachEmail: string };
type Toast = (message: string, tone: 'success' | 'error') => void;

export type AssignFlowLibraryProps = {
  owner: Owner;
  folders: WorkoutTemplateFolder[];
  onFoldersChange: (updater: (current: WorkoutTemplateFolder[]) => WorkoutTemplateFolder[]) => void;
  templates: ReadonlyArray<WorkoutTemplate>;
  /** A workout moved to another folder here; the board's own list follows on its next load. */
  onTemplateMoved: (templateId: string, folderId: string) => void;
  lastUse: ReadonlyMap<string, LastUse>;
  referencePace: AthletePaceContext;
  favorites: ReadonlySet<string>;
  onToggleFavorite: (templateId: string) => void;
  selectedId: string;
  onSelect: (template: WorkoutTemplate) => void;
  onContinue: (template: WorkoutTemplate) => void;
  onNewWorkout: () => void;
  notify: Toast;
};

const TEMPLATE_DRAG_TYPE = 'application/x-rc-template';

/** A Windows-style yellow folder with depth: back, tab, front flap. */
function FolderGlyph({ size = 72, open = false }: { size?: number; open?: boolean }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 90 72" aria-hidden="true" className="g-af-folder-glyph">
      <defs>
        <linearGradient id="afBack" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e9b04a" /><stop offset="1" stopColor="#c98a24" /></linearGradient>
        <linearGradient id="afFront" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffe08a" /><stop offset="1" stopColor="#f3bc4c" /></linearGradient>
      </defs>
      <path d="M6 10a6 6 0 0 1 6-6h20l8 8h38a6 6 0 0 1 6 6v44a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6z" fill="url(#afBack)" />
      <rect x="12" y="16" width="66" height="30" rx="3" fill="#fff8e6" opacity="0.9" transform={open ? 'rotate(-4 45 30)' : undefined} />
      <path d={open ? 'M2 30a5 5 0 0 1 5-5h76a5 5 0 0 1 5 6l-5 33a6 6 0 0 1-6 5H12a6 6 0 0 1-6-5z' : 'M6 26a5 5 0 0 1 5-5h68a5 5 0 0 1 5 5v36a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6z'} fill="url(#afFront)" />
      <path d="M8 24h74" stroke="#fff3c4" strokeOpacity="0.7" strokeWidth="1.2" />
    </svg>
  );
}

function shortDate(date: string): string {
  const info = describeBoardDay(date);
  return info ? `${info.day}.${Number(date.slice(5, 7))}` : date;
}

type CardFacts = { meters: number | null; seconds: number | null; mainMeters: number | null };

function cardFacts(template: WorkoutTemplate, pace: AthletePaceContext): CardFacts {
  const estimate = estimateWorkoutForAthlete(template.steps, pace);
  const main = estimatePart(assignParts(template.steps ?? []).main, pace);
  return {
    meters: estimate.status === 'unavailable' ? null : estimate.meters,
    seconds: estimate.status === 'unavailable' ? null : estimate.seconds,
    mainMeters: main?.meters ?? null,
  };
}

export function AssignFlowLibrary({
  owner, folders, onFoldersChange, templates, onTemplateMoved, lastUse, referencePace, favorites, onToggleFavorite,
  selectedId, onSelect, onContinue, onNewWorkout, notify,
}: AssignFlowLibraryProps) {
  const [currentId, setCurrentId] = useState('');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'icons' | 'list'>('icons');
  const [sort, setSort] = useState<FolderSort>('recent');
  const [focusedFolder, setFocusedFolder] = useState('');
  const [renamingId, setRenamingId] = useState('');
  const [renameText, setRenameText] = useState('');
  const [menu, setMenu] = useState<{ folder: ExplorerFolder; x: number; y: number } | null>(null);
  const [deleting, setDeleting] = useState<ExplorerFolder | null>(null);
  const [busy, setBusy] = useState(false);
  const [dropTarget, setDropTarget] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  const ids = useMemo(() => new Set(folders.map((folder) => folder.folderId)), [folders]);
  const facts = useMemo(() => new Map(templates.map((template) => [template.templateId, cardFacts(template, referencePace)])), [templates, referencePace]);
  const autoFolder = currentId.startsWith(AUTO_TYPE_FOLDER_PREFIX);
  const shown = useMemo(() => explorerFolders(folders, templates, currentId === UNFILED_FOLDER_ID || autoFolder ? '' : currentId), [autoFolder, currentId, folders, templates]);
  const path = useMemo(() => (currentId && currentId !== UNFILED_FOLDER_ID && !autoFolder ? folderPath(folders, currentId) : []), [autoFolder, currentId, folders]);
  const searching = query.trim().length > 0;
  const inFolder = useMemo(() => {
    if (searching) return searchLibrary([...templates], query, referencePace);
    if (!currentId) return [];
    const list = templates.filter((template) => explorerFolderOf(template, folders, ids) === currentId);
    return sortTemplates(list, sort, lastUse, (item) => facts.get(item.templateId)?.mainMeters ?? 0);
  }, [currentId, facts, folders, ids, lastUse, query, referencePace, searching, sort, templates]);
  const allFolders = [...shown.types, ...shown.mine];
  const currentName = currentId === UNFILED_FOLDER_ID ? t('No folder') : autoFolder ? allFolders.find((folder) => folder.id === currentId)?.name ?? '' : path.at(-1)?.name ?? '';
  const selectedInList = inFolder.find((template) => template.templateId === selectedId) ?? null;
  const listRef = useRef<HTMLDivElement>(null);
  const onRowKey = (event: ReactKeyboardEvent, template: WorkoutTemplate, index: number) => {
    if (event.key === 'Enter') { event.preventDefault(); onContinue(template); return; }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = Math.min(inFolder.length - 1, Math.max(0, index + step));
    onSelect(inFolder[at]);
    listRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[at]?.focus();
  };

  useEffect(() => {
    if (!menu) return undefined;
    const close = (event: MouseEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMenu(null); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(null); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', onKey); };
  }, [menu]);

  const open = (folderId: string) => {
    setCurrentId(folderId);
    setFocusedFolder('');
    setQuery('');
    setMenu(null);
  };
  const goUp = () => {
    if (currentId === UNFILED_FOLDER_ID || autoFolder || path.length <= 1) open('');
    else open(path[path.length - 2].folderId);
  };

  const startRename = (folderId: string, name: string) => {
    if (folderId === UNFILED_FOLDER_ID || folderId.startsWith(AUTO_TYPE_FOLDER_PREFIX)) return;
    setRenamingId(folderId);
    setRenameText(name);
    setMenu(null);
  };
  const commitRename = async () => {
    const id = renamingId;
    const name = renameText.trim();
    setRenamingId('');
    const before = folders.find((folder) => folder.folderId === id);
    if (!before || !name || name === before.name) return;
    onFoldersChange((current) => current.map((folder) => (folder.folderId === id ? { ...folder, name } : folder)));
    try {
      await renameWorkoutTemplateFolder(id, { ...owner, name });
    } catch (error) {
      onFoldersChange((current) => current.map((folder) => (folder.folderId === id ? { ...folder, name: before.name } : folder)));
      notify(toApiError(error).message, 'error');
    }
  };

  const createFolder = async (parentId: string) => {
    if (busy) return;
    const siblings = new Set(folders.filter((folder) => (folder.parentFolderId ?? '') === parentId).map((folder) => folder.name.trim().toLocaleLowerCase()));
    const base = t('New folder');
    let name = base;
    for (let n = 2; siblings.has(name.toLocaleLowerCase()) || folders.some((folder) => folder.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase()); n += 1) name = `${base} ${n}`;
    setBusy(true);
    setMenu(null);
    try {
      const created = await createWorkoutTemplateFolder({ ...owner, name, parentFolderId: parentId || null });
      onFoldersChange((current) => [...current, created]);
      if (parentId !== currentId) setCurrentId(parentId);
      setFocusedFolder(created.folderId);
      startRename(created.folderId, created.name);
    } catch (error) {
      notify(toApiError(error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    const target = deleting;
    if (!target) return;
    setBusy(true);
    try {
      await deleteWorkoutTemplateFolder(owner.clubId, owner.coachEmail, target.id);
      const parent = folders.find((folder) => folder.folderId === target.id)?.parentFolderId ?? '';
      onFoldersChange((current) => current
        .filter((folder) => folder.folderId !== target.id)
        .map((folder) => (folder.parentFolderId === target.id ? { ...folder, parentFolderId: parent } : folder)));
      templates.filter((template) => template.folderId === target.id).forEach((template) => onTemplateMoved(template.templateId, ''));
      if (currentId === target.id) open(parent && ids.has(parent) ? parent : '');
      notify(t('Folder "{name}" deleted · its workouts moved to "No folder"', { name: target.name }), 'success');
    } catch (error) {
      notify(toApiError(error).message, 'error');
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  const moveTemplate = async (templateId: string, folderId: string) => {
    const template = templates.find((item) => item.templateId === templateId);
    const target = folderId === UNFILED_FOLDER_ID || folderId.startsWith(AUTO_TYPE_FOLDER_PREFIX) ? '' : folderId;
    if (!template || (template.folderId ?? '') === target) return;
    onTemplateMoved(templateId, target);
    try {
      await updateWorkoutTemplate(templateId, {
        ...owner,
        name: template.name,
        notes: template.notes,
        description: template.description ?? '',
        workoutType: template.workoutType ?? '',
        code: template.code ?? '',
        folderId: target,
        steps: toPlanSteps(template.steps),
      });
      const name = target ? folders.find((folder) => folder.folderId === target)?.name ?? '' : t('No folder');
      notify(t('{workout} moved to {folder}', { workout: template.name, folder: name }), 'success');
    } catch (error) {
      onTemplateMoved(templateId, template.folderId ?? '');
      notify(toApiError(error).message, 'error');
    }
  };

  const dropProps = (folderId: string) => ({
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes(TEMPLATE_DRAG_TYPE)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      if (dropTarget !== folderId) setDropTarget(folderId);
    },
    onDragLeave: () => setDropTarget((current) => (current === folderId ? '' : current)),
    onDrop: (event: DragEvent) => {
      const templateId = event.dataTransfer.getData(TEMPLATE_DRAG_TYPE);
      setDropTarget('');
      if (templateId) { event.preventDefault(); void moveTemplate(templateId, folderId); }
    },
  });

  const openMenu = (event: ReactMouseEvent, folder: ExplorerFolder) => {
    event.preventDefault();
    event.stopPropagation();
    setFocusedFolder(folder.id);
    setMenu({ folder, x: event.clientX, y: event.clientY });
  };

  const focused = allFolders.find((folder) => folder.id === focusedFolder) ?? null;
  const onGridKey = (event: ReactKeyboardEvent) => {
    if (renamingId || !focused) return;
    if (event.key === 'Enter') { event.preventDefault(); open(focused.id); }
    if (event.key === 'F2') { event.preventDefault(); startRename(focused.id, focused.name); }
    if (event.key === 'Delete' && !isFixedFolder(focused)) { event.preventDefault(); setDeleting(focused); }
  };

  const folderLabel = (folder: ExplorerFolder) => (folder.kind === 'unfiled' ? t('No folder') : folder.name);
  const folderTile = (folder: ExplorerFolder) => {
    const isFocused = focusedFolder === folder.id;
    const renaming = renamingId === folder.id;
    const meta = [tn(folder.count, '{count} workout', '{count} workouts'), folder.folders ? tn(folder.folders, '{count} folder', '{count} folders') : ''].filter(Boolean).join(' · ');
    return (
      <div
        key={folder.id}
        role="option"
        aria-selected={isFocused}
        tabIndex={isFocused ? 0 : -1}
        className={cn('g-af-folder', view === 'list' && 'is-row', isFocused && 'is-focused', dropTarget === folder.id && 'is-drop')}
        onClick={() => setFocusedFolder(folder.id)}
        onDoubleClick={() => open(folder.id)}
        onContextMenu={(event) => openMenu(event, folder)}
        data-testid="assign-flow-folder"
        {...dropProps(folder.id)}
      >
        <FolderGlyph size={view === 'list' ? 30 : 72} open={dropTarget === folder.id} />
        <div className="g-af-folder-text">
          {renaming ? (
            <>
              <input
                className="g-af-rename"
                value={renameText}
                autoFocus
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) => setRenameText(event.target.value)}
                onBlur={() => void commitRename()}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === 'Enter') void commitRename();
                  if (event.key === 'Escape') setRenamingId('');
                }}
                aria-label={t('Folder name')}
              />
              <span className="g-af-hint">{t('Enter to save')}</span>
            </>
          ) : (
            <>
              <span className="g-af-folder-name">{folderLabel(folder)}</span>
              <span className="g-af-folder-meta">{meta}</span>
            </>
          )}
        </div>
        <button
          type="button"
          className="g-af-more"
          aria-label={t('Folder actions')}
          onClick={(event) => openMenu(event, folder)}
        >
          <MoreHorizontal size={15} />
        </button>
      </div>
    );
  };

  const folderSection = (title: string, list: ExplorerFolder[]) => (list.length === 0 ? null : (
    <section className="g-af-section">
      <h3 className="g-af-section-title">{title}</h3>
      <div className={cn('g-af-folder-grid', view === 'list' && 'is-list')} role="listbox" aria-label={title} onKeyDown={onGridKey}>
        {list.map(folderTile)}
      </div>
    </section>
  ));

  const paceChip = (anchor: string) => (anchor ? <span className={cn('g-af-pace', `is-${paceTone(anchor)}`)}>{anchor}</span> : null);
  const setLine = (block: MainBlock) => (
    <>
      <span className="g-num">{block.repeats ? `${block.repeats} × ` : ''}{block.extent}</span>
      {paceChip(block.anchor)}
      {block.rest ? <span className="g-af-rest">· {block.rest}</span> : null}
    </>
  );

  const row = (template: WorkoutTemplate, index: number) => {
    const recipe = recipeCard(template.steps);
    const fact = facts.get(template.templateId);
    const isSelected = template.templateId === selectedId;
    return (
      <div
        key={template.templateId}
        role="option"
        aria-selected={isSelected}
        aria-label={template.name}
        title={template.name}
        tabIndex={isSelected || (!selectedInList && index === 0) ? 0 : -1}
        className={cn('g-af-wrow', isSelected && 'is-selected')}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.setData(TEMPLATE_DRAG_TYPE, template.templateId);
          event.dataTransfer.effectAllowed = 'move';
        }}
        onClick={() => onSelect(template)}
        onDoubleClick={() => onContinue(template)}
        onKeyDown={(event) => onRowKey(event, template, index)}
        data-testid="assign-flow-card"
      >
        <span className="g-af-wrow-main">
          {recipe.mains.length
            ? recipe.mains.map((block, at) => (
              <span key={at} className="contents">
                {at > 0 ? <span className="g-muted">+</span> : null}
                {setLine(block)}
              </span>
            ))
            : <span className="truncate">{template.name}</span>}
          {recipe.strides.length ? <span className="g-af-strides-tag">+ {t('Strides')}</span> : null}
          {searching ? <WorkoutTypeTag workoutType={libraryItemType(template)} /> : null}
        </span>
        {favorites.has(template.templateId) ? <Star size={13} className="g-af-wrow-star" aria-label={t('Favorite')} /> : null}
        <span className="g-af-wrow-km g-num">{fact?.meters ? (fact.meters / 1000).toFixed(1) : '—'}</span>
      </div>
    );
  };

  const pane = (template: WorkoutTemplate) => {
    const recipe = recipeCard(template.steps);
    const fact = facts.get(template.templateId);
    const use = lastUse.get(template.templateId);
    const code = liveWorkoutCode({ code: template.code, workoutType: template.workoutType, steps: template.steps, name: template.name });
    return (
      <aside className="g-af-pane" aria-live="polite" data-testid="assign-flow-preview">
        <header className="g-af-card-head">
          <div className="min-w-0">
            <div className="g-af-card-title">{template.name}</div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <WorkoutTypeTag workoutType={libraryItemType(template)} />
              <WorkoutCodeChip code={code} />
            </div>
          </div>
          <button
            type="button"
            className={cn('g-af-star', favorites.has(template.templateId) && 'is-on')}
            aria-pressed={favorites.has(template.templateId)}
            aria-label={t('Favorite')}
            onClick={() => onToggleFavorite(template.templateId)}
          >
            <Star size={16} />
          </button>
        </header>
        <div className="g-af-recipe">
          {recipe.warmup ? <div className="g-af-recipe-row"><span>{t('Warm-up')}</span><b>{recipe.warmup}</b></div> : null}
          {recipe.strides.length ? <div className="g-af-recipe-row"><span>{t('Strides')}</span><b>{stridesLine(recipe.strides)}</b></div> : null}
          {recipe.mains.map((block, index) => (
            <div key={index} className="g-af-main-band">
              <span>{t('Main part')}</span>
              <b>
                {block.repeats ? `${block.repeats} × ` : ''}{block.extent}
                {block.anchor ? <> {t('pace {anchor}', { anchor: block.anchor })}</> : null}
                {block.rest ? <span className="g-af-rest"> · {t('rest {value}', { value: block.rest })}</span> : null}
              </b>
            </div>
          ))}
          {recipe.cooldown ? <div className="g-af-recipe-row"><span>{t('Cool-down')}</span><b>{recipe.cooldown}</b></div> : null}
        </div>
        <dl className="g-af-card-stats">
          <div><dt>{t('Total')}</dt><dd>{fact?.meters ? formatPlannedDistance(fact.meters / 1000) : '—'}</dd></div>
          <div><dt>{t('Estimated time')}</dt><dd>{fact?.seconds ? `~${Math.round(fact.seconds / 60)}′` : '—'}</dd></div>
          <div><dt>{t('Main volume')}</dt><dd>{fact?.mainMeters ? formatPlannedDistance(fact.mainMeters / 1000) : '—'}</dd></div>
        </dl>
        <span className="g-af-card-foot">
          {use
            ? t('Last scheduled {date} · {athletes}', { date: shortDate(use.date), athletes: tn(use.athletes, '{count} athlete', '{count} athletes') })
            : t('Not scheduled yet')}
        </span>
        <CoachTipsPanel tips={template.coachTips} />
        <button type="button" className="g-btn g-btn-accent self-start" onClick={() => onContinue(template)} data-testid="assign-flow-continue-review">
          {t('Continue to paces and athletes')} <ChevronLeft size={16} />
        </button>
      </aside>
    );
  };

  const inside = Boolean(currentId) && !searching;
  const folderCount = folders.length;
  return (
    <div className="g-af-library" data-testid="assign-flow-library">
      <div className="g-af-bar">
        <button type="button" className="g-icon-btn" onClick={goUp} disabled={!currentId && !searching} aria-label={t('Up one folder')}>
          <ArrowRight size={16} />
        </button>
        <nav className="g-af-crumbs" aria-label={t('Folder path')}>
          <button type="button" className={cn('g-af-crumb', dropTarget === UNFILED_FOLDER_ID && 'is-drop')} onClick={() => open('')} {...dropProps(UNFILED_FOLDER_ID)}>
            {t('Library')}
          </button>
          {currentId === UNFILED_FOLDER_ID ? (<><ChevronLeft size={14} className="g-muted" /><span className="g-af-crumb is-current">{t('No folder')}</span></>) : null}
          {autoFolder ? (<><ChevronLeft size={14} className="g-muted" /><span className="g-af-crumb is-current">{currentName}</span></>) : null}
          {path.map((folder, index) => (
            <span key={folder.folderId} className="contents">
              <ChevronLeft size={14} className="g-muted" />
              <button
                type="button"
                className={cn('g-af-crumb', index === path.length - 1 && 'is-current', dropTarget === folder.folderId && 'is-drop')}
                onClick={() => open(folder.folderId)}
                {...dropProps(folder.folderId)}
              >
                {folder.name}
              </button>
            </span>
          ))}
          {inside ? <span className="g-af-crumb-count">· {tn(inFolder.length, '{count} workout', '{count} workouts')}</span> : null}
        </nav>
        <label className="g-search g-af-search">
          <Search size={15} aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('Search the Library: 5×1500, tempo…')}
            aria-label={t('Search the Library')}
          />
        </label>
      </div>

      <div className="g-af-toolbar">
        {inside ? (
          <>
            <div className="g-af-pills" role="radiogroup" aria-label={t('Sort')}>
              {([['recent', t('Recent')], ['volume', t('By volume')], ['name', t('A–Z')]] as const).map(([value, label]) => (
                <button key={value} type="button" role="radio" aria-checked={sort === value} className={cn('g-af-pill', sort === value && 'is-on')} onClick={() => setSort(value)}>{label}</button>
              ))}
            </div>
            <span className="g-af-divider" />
            <button type="button" className="g-btn g-btn-sm" onClick={onNewWorkout}><Plus size={14} />{t('New workout')}</button>
            {currentId !== UNFILED_FOLDER_ID ? (
              <>
                <button type="button" className="g-btn g-btn-sm" onClick={() => void createFolder(currentId)} disabled={busy}><FolderPlus size={14} />{t('New folder')}</button>
                <button type="button" className="g-btn g-btn-sm" onClick={() => startRename(currentId, currentName)}><Pencil size={14} />{t('Rename')}</button>
                <button
                  type="button"
                  className="g-btn g-btn-sm g-af-danger"
                  onClick={() => setDeleting({ id: currentId, name: currentName, count: inFolder.length, folders: shown.mine.length, kind: 'mine' })}
                >
                  <Trash2 size={14} />{t('Delete')}
                </button>
              </>
            ) : null}
          </>
        ) : !searching ? (
          <>
            <button type="button" className="g-btn g-btn-sm" onClick={() => void createFolder('')} disabled={busy}><FolderPlus size={14} />{t('New folder')}</button>
            <button type="button" className="g-btn g-btn-sm" disabled={!focused || isFixedFolder(focused)} onClick={() => focused && startRename(focused.id, focused.name)}><Pencil size={14} />{t('Rename')}</button>
            <button type="button" className="g-btn g-btn-sm g-af-danger" disabled={!focused || isFixedFolder(focused)} onClick={() => focused && setDeleting(focused)}><Trash2 size={14} />{t('Delete')}</button>
          </>
        ) : (
          <span className="g-small g-muted">{tn(inFolder.length, '{count} workout found', '{count} workouts found')}</span>
        )}
        {inside || searching ? null : <div className="g-af-view" role="radiogroup" aria-label={t('View')}>
          <button type="button" role="radio" aria-checked={view === 'icons'} className={cn('g-af-view-btn', view === 'icons' && 'is-on')} onClick={() => setView('icons')} aria-label={t('Icons')}><LayoutGrid size={15} /></button>
          <button type="button" role="radio" aria-checked={view === 'list'} className={cn('g-af-view-btn', view === 'list' && 'is-on')} onClick={() => setView('list')} aria-label={t('List')}><List size={15} /></button>
        </div>}
      </div>

      <div className="g-af-scroll">
        {!searching && !currentId ? (
          <>
            {folderSection(t('Workout types'), shown.types)}
            {folderSection(t('My folders'), shown.mine)}
            {allFolders.length === 0 ? <p className="g-small g-muted">{t('No folders yet. "New folder" starts one.')}</p> : null}
          </>
        ) : null}
        {inside && shown.mine.length > 0 ? folderSection(t('Folders'), shown.mine) : null}
        {(inside || searching) ? (
          inFolder.length > 0
            ? (
              <div className="g-af-split">
                <div className="g-af-wlist" role="listbox" aria-label={currentName || t('Search the Library')} ref={listRef}>{inFolder.map(row)}</div>
                {selectedInList ? pane(selectedInList) : <aside className="g-af-pane is-empty">{t('Choose a workout from the list to see all of it')}</aside>}
              </div>
            )
            : <p className="g-small g-muted">{searching ? t('No workout matches the search.') : t('This folder has no workouts yet.')}</p>
        ) : null}
      </div>

      <div className="g-af-footer">
        {inside || searching ? (
          <>
            <span className="g-small g-muted">{t('↑↓ to browse · double-click or Enter = select and continue')}</span>
          </>
        ) : (
          <span className="g-small g-muted">
            {tn(folderCount, '{count} folder', '{count} folders')} · {tn(templates.length, '{count} workout', '{count} workouts')} · {t('Double-click opens · right-click or ⋯ to rename and delete · drag a workout onto a folder')}
          </span>
        )}
      </div>

      {menu ? (
        <div ref={menuRef} className="g-af-menu" style={{ top: menu.y, left: menu.x }} role="menu" data-testid="assign-flow-folder-menu">
          <button type="button" role="menuitem" onClick={() => open(menu.folder.id)}>{t('Open')}</button>
          {!isFixedFolder(menu.folder) ? (
            <>
              <button type="button" role="menuitem" onClick={() => startRename(menu.folder.id, menu.folder.name)}>{t('Rename')}</button>
              <button type="button" role="menuitem" onClick={() => void createFolder(menu.folder.id)}>{t('New folder inside')}</button>
              <hr />
              <button type="button" role="menuitem" className="is-danger" onClick={() => { setDeleting(menu.folder); setMenu(null); }}>
                {t('Delete')}
                <small>{t('The workouts move to "No folder"')}</small>
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      <Dialog open={Boolean(deleting)} onOpenChange={(next) => { if (!next) setDeleting(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('Delete the folder "{name}"?', { name: deleting?.name ?? '' })}</DialogTitle>
            <DialogDescription>
              {tn(deleting?.count ?? 0, 'Its {count} workout moves to "No folder" and its folders move up one level. No workout is deleted.', 'Its {count} workouts move to "No folder" and its folders move up one level. No workout is deleted.')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" className="g-btn" onClick={() => setDeleting(null)}>{t('Cancel')}</button>
            <button type="button" className="g-btn g-af-danger-solid" onClick={() => void confirmDelete()} disabled={busy}>{t('Delete folder')}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
