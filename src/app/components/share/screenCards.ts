// "Cards from the screen" (athlete share): which cards of the run page can be picked, and how the captured
// cards stack into one image. Pure, so it runs under node --test; the DOM capture lives in ShareScreenCards.tsx.

export type ScreenCardKey = 'score' | 'map' | 'planned' | 'chart' | 'segments' | 'zones' | 'page';

export type ScreenCardSpec = {
  key: ScreenCardKey;
  label: string;
  /** The element on the run page this card is captured from. */
  selector: string;
  /** Left out of the capture (a card that holds another card). */
  skipSelector?: string;
};

/** In page order. The labels are i18n keys. */
export const SCREEN_CARDS: ReadonlyArray<ScreenCardSpec> = [
  // The workout score, first on the phone's run page (owner 2026-12-15: "shouldn't there be a card with the score?").
  { key: 'score', label: 'Workout score', selector: '[data-testid="review-summary"]' },
  // The map sits in the run summary card (owner 2026-12-22).
  { key: 'map', label: 'Map', selector: '[data-testid="run-summary-card"] .g-activity-map' },
  { key: 'planned', label: 'Planned vs actual', selector: '#planned-vs-actual' },
  { key: 'chart', label: 'Pace and heart rate', selector: '#workout-analysis' },
  { key: 'segments', label: 'Segments', selector: '#workout-segments' },
  { key: 'zones', label: 'Heart-rate zones', selector: '#workout-zones' },
  { key: 'page', label: 'Whole page', selector: '[data-testid="workout-details-v2"]' },
];

/** "Whole page" already holds every card, so it stands alone; picking a card drops it. */
export function toggleScreenCard(selected: ReadonlyArray<ScreenCardKey>, key: ScreenCardKey): ScreenCardKey[] {
  if (selected.includes(key)) return selected.filter((item) => item !== key);
  if (key === 'page') return ['page'];
  return [...selected.filter((item) => item !== 'page'), key];
}

/** The picked cards in page order, whatever order they were tapped in. */
export function orderedScreenCards(selected: ReadonlyArray<ScreenCardKey>, available: ReadonlyArray<ScreenCardKey>): ScreenCardKey[] {
  return SCREEN_CARDS.map((card) => card.key).filter((key) => selected.includes(key) && available.includes(key));
}

/**
 * Sent on the window as a capture begins: a chart that is still waiting to animate in (it rises when first scrolled
 * into view) stands at its final state at once, or a card shared from the top of the page comes out flat (2026-12-19).
 */
export const SCREEN_CAPTURE_EVENT = 'rc:screen-capture';

export const STACK_PADDING = 20;
export const STACK_GAP = 14;
export const STACK_HEADER = 56;
/** Browsers refuse canvases much taller than this. */
export const STACK_MAX_SIDE = 16000;

export type StackLayout = {
  ratio: number;
  width: number;
  height: number;
  header: { x: number; y: number; width: number; height: number };
  items: Array<{ x: number; y: number; width: number; height: number }>;
};

/**
 * Cards of CSS size `sizes` stacked top to bottom under a title header, all at the widest card's width, scaled by
 * `ratio` (lowered when the stack would be taller than a canvas may be). Output values are device pixels.
 */
export function stackLayout(sizes: ReadonlyArray<{ width: number; height: number }>, preferredRatio = 2): StackLayout {
  const inner = Math.max(1, ...sizes.map((size) => size.width));
  const cssHeight = STACK_PADDING * 2 + STACK_HEADER + sizes.reduce((sum, size) => sum + size.height, 0) + STACK_GAP * Math.max(0, sizes.length - 1);
  const cssWidth = inner + STACK_PADDING * 2;
  const ratio = Math.min(preferredRatio, STACK_MAX_SIDE / cssHeight, STACK_MAX_SIDE / cssWidth);
  const px = (value: number) => Math.round(value * ratio);
  let y = STACK_PADDING + STACK_HEADER;
  const items = sizes.map((size) => {
    const item = { x: px(STACK_PADDING + (inner - size.width) / 2), y: px(y), width: px(size.width), height: px(size.height) };
    y += size.height + STACK_GAP;
    return item;
  });
  return {
    ratio,
    width: px(cssWidth),
    height: px(cssHeight),
    header: { x: px(STACK_PADDING), y: px(STACK_PADDING), width: px(inner), height: px(STACK_HEADER) },
    items,
  };
}
