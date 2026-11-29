// Where the hover bubble goes: above the element and centred; below it when there is no room above;
// always inside the screen, with the arrow still pointing at the element's middle.

const GAP = 8;
const EDGE = 8;

export function placeTip(
  anchor: { left: number; top: number; width: number; height: number },
  tip: { width: number; height: number },
  viewport: { width: number; height: number },
): { left: number; top: number; side: 'top' | 'bottom'; arrow: number } {
  const center = anchor.left + anchor.width / 2;
  const maxLeft = Math.max(EDGE, viewport.width - tip.width - EDGE);
  const left = Math.min(Math.max(center - tip.width / 2, EDGE), maxLeft);
  const above = anchor.top - GAP - tip.height;
  const side = above >= EDGE || anchor.top + anchor.height + GAP + tip.height > viewport.height ? 'top' : 'bottom';
  const top = side === 'top' ? Math.max(EDGE, above) : anchor.top + anchor.height + GAP;
  const arrow = Math.min(Math.max(center - left, 12), tip.width - 12);
  return { left, top, side, arrow };
}
