// The board Library column: collapsed to a rail, normal, or wide with a details pane. The coach drags its
// edge to resize; a width too narrow to read collapses it, a width that fits the details pane makes it wide.
// The choice is remembered in this browser.

export type LibraryLayout = {
  open: boolean;
  /** Width in px while open. */
  width: number;
};

export const LIBRARY_LAYOUT_KEY = 'rc.board.library.layout.v1';
export const LIBRARY_NORMAL_WIDTH = 320;
export const LIBRARY_WIDE_WIDTH = 600;
export const LIBRARY_MIN_WIDTH = 280;
export const LIBRARY_MAX_WIDTH = 760;
/** Dragged below this, the column collapses to its rail. */
export const LIBRARY_COLLAPSE_BELOW = 220;
/** From this width the column shows the details pane beside the list. */
export const LIBRARY_WIDE_FROM = 540;

export const DEFAULT_LIBRARY_LAYOUT: LibraryLayout = { open: true, width: LIBRARY_NORMAL_WIDTH };

export function isWideLibrary(layout: LibraryLayout): boolean {
  return layout.open && layout.width >= LIBRARY_WIDE_FROM;
}

/** The layout after dragging the edge to `width`. */
export function resizeLibrary(width: number): LibraryLayout {
  if (!Number.isFinite(width) || width < LIBRARY_COLLAPSE_BELOW) return { open: false, width: LIBRARY_NORMAL_WIDTH };
  return { open: true, width: Math.round(Math.min(LIBRARY_MAX_WIDTH, Math.max(LIBRARY_MIN_WIDTH, width))) };
}

/** The width the edge drag gives: the column grows when the edge moves toward the board. */
export function draggedWidth(startWidth: number, startX: number, x: number, rtl: boolean): number {
  // The Library sits at the inline end, so its start edge faces the board: right in RTL, left in LTR.
  return rtl ? startWidth + (x - startX) : startWidth - (x - startX);
}

/** The narrow / wide toggle. */
export function toggleWide(layout: LibraryLayout): LibraryLayout {
  return { open: true, width: isWideLibrary(layout) ? LIBRARY_NORMAL_WIDTH : LIBRARY_WIDE_WIDTH };
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function storage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readLibraryLayout(fallbackOpen: boolean, store: StorageLike | null = storage()): LibraryLayout {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(LIBRARY_LAYOUT_KEY) ?? 'null');
    if (parsed && typeof parsed === 'object') {
      const { open, width } = parsed as Partial<LibraryLayout>;
      if (typeof open === 'boolean' && typeof width === 'number') return { open, width: resizeLibrary(width).width };
    }
  } catch {
    // Unreadable: start from the default.
  }
  return { ...DEFAULT_LIBRARY_LAYOUT, open: fallbackOpen };
}

export function writeLibraryLayout(layout: LibraryLayout, store: StorageLike | null = storage()): void {
  try {
    store?.setItem(LIBRARY_LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // A private window or blocked storage: the layout just does not persist.
  }
}
