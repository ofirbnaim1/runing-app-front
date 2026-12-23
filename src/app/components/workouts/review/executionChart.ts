// The flat drawing of the "plan vs execution" columns (owner 2026-11-18, option ג of sketch 1iQ1eyzp…): every column is
// as wide as the time it took, as tall as its pace (faster is taller), with its target range as a dashed box inside it
// and its pace above it. Time runs right to left. Plain SVG, no 3D; selection lives in React, this class draws it and
// reports taps.
import { buildChartAxis, groupVisible, overPlanLabel, paceShare, type ChartAxis, type ChartColumn, type ChartGroup, type ChartView } from './execution-columns';
import { columnLabelLines, columnNumberFit, isTwoLineLabel } from './column-text';
import { columnSeconds, timeWidths } from './column-widths';
import { SCREEN_CAPTURE_EVENT } from '../../share/screenCards';

const NS = 'http://www.w3.org/2000/svg';
const RESULT: Record<string, string> = { good: '#8be5b6', fast: '#ffb07a', slow: '#8fc8ff', partial: '#f5c76b', bad: '#ff7a5c' };
const ZONE = ['#7c83ff', '#a98bff', '#e58bff', '#f5c76b', '#ff7a5c'];
const BY_RESULT: Record<string, string> = { warm: '#c4b4ff', rest: '#7f8bd6', strides: '#f7cbff' };
const BY_TYPE: Record<string, string> = { warm: '#7f9be6', main: '#cf7fc9', rest: '#4f5f9f', strides: '#e8b14a' };

/** Colours of the legend, the same as the columns. */
export const CHART_COLORS = { result: RESULT, byResult: BY_RESULT, byType: BY_TYPE };

const PHONE_MAX_WIDTH = 640;
const INTRO_MS = 520;

type Selection = { group: number; column: number | null } | null;
type Attrs = Record<string, string | number>;

type Col = {
  seg: number; ki: number; data: ChartColumn; group: ChartGroup; on: boolean; seconds: number;
  x0: number; x1: number; top: number;
  g: SVGElement; bar: SVGElement; hatch: SVGElement | null; box: SVGElement | null; rib: SVGElement | null; dot: SVGElement; edge: SVGElement;
  num: SVGElement; dv: SVGElement; lab: SVGElement;
};
type Tick = { pace: number; line: SVGElement; txt: SVGElement };
/** A segment's band; `over` is the second band of a segment, under the km run past its planned length. */
type Band = { seg: number; over: boolean; label: string; line: SVGElement; txt: SVGElement };

/** The colour of the "beyond the plan" band and its text: the peach of the result scale, not a verdict. */
const OVER_COLOR = '#f2c3a0';

/** Half the drawn width of a label's widest line; 0 where the browser cannot measure (tests, a hidden chart). */
function labelHalfWidth(text: SVGElement): number {
  let widest = 0;
  for (const span of Array.from(text.children)) {
    try { widest = Math.max(widest, (span as SVGTextContentElement).getComputedTextLength()); } catch { /* not measurable */ }
  }
  return widest / 2;
}

function el(name: string, attrs: Attrs, parent?: Element): SVGElement {
  const node = document.createElementNS(NS, name) as SVGElement;
  for (const key of Object.keys(attrs)) node.setAttribute(key, String(attrs[key]));
  if (parent) parent.appendChild(node);
  return node;
}
function set(node: SVGElement, attrs: Attrs): void {
  for (const key of Object.keys(attrs)) node.setAttribute(key, String(attrs[key]));
}
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
function clock(pace: number): string {
  const seconds = Math.round(pace);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

let chartId = 0;

export class ExecutionChart {
  private stage: HTMLElement;
  private onTap: (group: number | null, column: number | null) => void;
  private unitText: string;
  private svg: SVGElement;
  private defs: SVGElement;
  private grid: SVGElement;
  private colsLayer: SVGElement;
  private topLayer: SVGElement;
  private unit: SVGElement | null = null;
  private baseLine: SVGElement | null = null;
  private id: string;
  private grads: Record<string, string> = {};
  private axis: ChartAxis | null = null;
  private groups: ChartGroup[] = [];
  private view: ChartView = { warm: false, strides: false, color: 'result' };
  private cols: Col[] = [];
  private ticks: Tick[] = [];
  private bands: Band[] = [];
  private sel: number | null = null;
  private focus: Col | null = null;
  private hover: number | null = null;
  private rise = 1;
  private raf = 0;
  private reduced: boolean;
  private resize: ResizeObserver | null = null;
  private seen: IntersectionObserver | null = null;
  private phone = true;
  private W = 0;
  private H = 0;
  private padL = 34;
  private padR = 2;
  private padT = 26;
  private Hm = 150;
  /** Room for the second label line ("ק"מ" over "4") when the shown columns have km labels. */
  private lift = 0;

  constructor(stage: HTMLElement, unit: string, onTap: (group: number | null, column: number | null) => void) {
    this.stage = stage;
    this.unitText = unit;
    this.onTap = onTap;
    this.id = `xc${++chartId}`;
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.svg = el('svg', { 'aria-hidden': 'true', style: 'display:block;width:100%;height:auto;overflow:visible' }, stage);
    this.defs = el('defs', {}, this.svg);
    this.grid = el('g', {}, this.svg);
    this.colsLayer = el('g', {}, this.svg);
    this.topLayer = el('g', {}, this.svg);
    stage.addEventListener('click', this.handleClick);
    stage.addEventListener('pointermove', this.handleMove);
    stage.addEventListener('pointerleave', this.handleLeave);
    if (typeof ResizeObserver !== 'undefined') {
      this.resize = new ResizeObserver(() => {
        const width = Math.round(stage.clientWidth);
        if (width && width !== this.W) { this.fit(width); this.render(); }
      });
      this.resize.observe(stage);
    }
    const width = Math.round(stage.clientWidth);
    if (width) this.fit(width);
    if (!this.reduced && typeof IntersectionObserver !== 'undefined') {
      this.rise = 0;
      this.seen = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        this.seen?.disconnect();
        this.seen = null;
        this.intro();
      }, { threshold: 0.15 });
      this.seen.observe(stage);
    }
    window.addEventListener(SCREEN_CAPTURE_EVENT, this.settle);
  }

  /** "Cards from the screen" is about to take this chart: it stands at full height now, without the rise. */
  private settle = (): void => {
    this.seen?.disconnect();
    this.seen = null;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.rise === 1) return;
    this.rise = 1;
    this.render();
  };

  destroy(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener(SCREEN_CAPTURE_EVENT, this.settle);
    this.resize?.disconnect();
    this.seen?.disconnect();
    this.stage.removeEventListener('click', this.handleClick);
    this.stage.removeEventListener('pointermove', this.handleMove);
    this.stage.removeEventListener('pointerleave', this.handleLeave);
    this.svg.remove();
  }

  /** New columns (the stream arrives after the page: a block turns into its km). */
  setData(groups: ChartGroup[], axis: ChartAxis | null): void {
    this.groups = groups;
    this.focus = null;
    this.hover = null;
    [this.grid, this.colsLayer, this.topLayer].forEach((layer) => { layer.textContent = ''; });
    this.ticks = [];
    this.reaxis(axis);
    this.baseLine = el('line', { stroke: 'rgba(255,255,255,.16)', 'stroke-width': 1 }, this.grid);
    this.unit = this.axis ? el('text', { fill: '#9e97ae', direction: 'rtl', 'text-anchor': 'end' }, this.grid) : null;
    if (this.unit) this.unit.textContent = this.unitText;
    const cols: Col[] = [];
    groups.forEach((group, seg) => {
      group.columns.forEach((data, ki) => {
        const g = el('g', { style: 'transition:opacity .2s ease' }, this.colsLayer);
        const bar = el('rect', { 'stroke-width': 1 }, g);
        const hatch = data.over ? el('rect', { fill: this.hatchFill(), 'pointer-events': 'none' }, g) : null;
        const rib = data.zone != null ? el('rect', { fill: ZONE[clamp(data.zone, 1, 5) - 1], rx: 1 }, g) : null;
        const ranged = this.axis && data.targetPace != null;
        const box = ranged ? el('rect', { fill: 'rgba(255,255,255,.06)', stroke: 'rgba(246,243,250,.85)', 'stroke-width': 1, 'stroke-dasharray': '3 2' }, g) : null;
        const dot = el('circle', { stroke: '#15121b', 'stroke-width': 1.5, opacity: 0 }, g);
        const edge = el('rect', { fill: 'none', stroke: 'rgba(255,255,255,.55)', 'stroke-width': 1.2, opacity: 0 }, g);
        const num = el('text', { class: 'g-num', 'font-weight': 700, fill: data.ghost ? RESULT.bad : '#f6f3fa', 'text-anchor': 'middle', direction: 'ltr' }, g);
        num.textContent = data.text;
        const dv = el('text', { class: 'g-num', 'font-weight': 600, fill: 'rgba(21,18,27,.8)', 'text-anchor': 'middle', direction: 'ltr' }, g);
        dv.textContent = data.mark;
        // A group with one <text> per line: lines in one <text> share a single bidi run, and the browser moved letters
        // of "מקטע" onto the number's line ("מקט5" over "ע", owner 2026-12-02).
        const lab = el('g', { fill: '#f6f3fa', 'font-weight': 500, 'text-anchor': 'middle', direction: 'rtl', opacity: 0, 'data-col-label': '' }, this.topLayer);
        cols.push({
          seg, ki, data, group, on: groupVisible(group, this.view), seconds: columnSeconds(data),
          x0: 0, x1: 0, top: 0, g, bar, hatch, box, rib, dot, edge, num, dv, lab,
        });
      });
    });
    this.cols = cols;
    this.bands = groups.flatMap((group, seg) => {
      const line = el('polyline', { fill: 'none', 'stroke-width': 1.3, stroke: 'rgba(255,255,255,.3)', 'stroke-linejoin': 'round' }, this.topLayer);
      const txt = el('text', { fill: '#cbc4d8', 'text-anchor': 'middle', direction: 'ltr' }, this.topLayer);
      txt.textContent = group.name;
      const bands: Band[] = [{ seg, over: false, label: group.name, line, txt }];
      // The km run past the plan get their own dashed band, so the plan's band spans only what was planned
      // (sketch DWKSNApxt6…, option א). Its text starts at the band and runs right, into the room under the plan.
      if (group.columns.some((column) => column.over)) {
        const overLine = el('polyline', { fill: 'none', 'stroke-width': 1.3, stroke: OVER_COLOR, 'stroke-dasharray': '3 2', 'stroke-linejoin': 'round' }, this.topLayer);
        const overTxt = el('text', { fill: OVER_COLOR, 'text-anchor': 'end', direction: 'rtl', 'data-over-band': '' }, this.topLayer);
        bands.push({ seg, over: true, label: '', line: overLine, txt: overTxt });
      }
      return bands;
    });
    this.paint();
    if (this.W) { this.fit(this.W); this.render(); }
  }

  setView(view: ChartView): void {
    const recolor = view.color !== this.view.color;
    this.view = view;
    this.cols.forEach((col) => { col.on = groupVisible(col.group, view); });
    if (recolor) this.paint();
    this.reaxis(null);
    this.render();
  }

  /**
   * The pace axis of what is shown: the hidden warm-up no longer stretches it, so a few seconds between reps read as a
   * difference in height (sketch option ג scales to the shown columns). Falls back to the axis of the whole run.
   */
  private reaxis(whole: ChartAxis | null): void {
    const shown = this.groups.filter((group) => groupVisible(group, this.view));
    const next = buildChartAxis(shown) ?? whole ?? this.axis;
    this.axis = next;
    this.ticks.forEach((tick) => { tick.line.remove(); tick.txt.remove(); });
    this.ticks = (next?.ticks ?? []).map((pace) => {
      const line = el('line', { stroke: 'rgba(255,255,255,.08)', 'stroke-width': 1 }, this.grid);
      const txt = el('text', { class: 'g-num', fill: '#9e97ae', direction: 'ltr', 'text-anchor': 'end', 'font-size': this.phone ? 10.5 : 11.5 }, this.grid);
      txt.textContent = clock(pace);
      return { pace, line, txt };
    });
    if (this.grid.firstChild) this.ticks.forEach((tick) => { this.grid.insertBefore(tick.txt, this.grid.firstChild); this.grid.insertBefore(tick.line, this.grid.firstChild); });
  }

  setSelection(selection: Selection): void {
    this.sel = selection?.group ?? null;
    this.focus = selection && selection.column != null
      ? this.cols.find((col) => col.seg === selection.group && col.ki === selection.column) ?? null
      : null;
    this.render();
  }

  private intro(): void {
    const start = performance.now();
    const frame = (now: number) => {
      const progress = clamp((now - start) / INTRO_MS, 0, 1);
      this.rise = 1 - (1 - progress) ** 3;
      this.render();
      this.raf = progress < 1 ? requestAnimationFrame(frame) : 0;
    };
    this.raf = requestAnimationFrame(frame);
  }

  private handleClick = (event: MouseEvent): void => {
    const col = this.pick(event);
    if (!col) { this.onTap(null, null); return; }
    if (this.sel !== col.seg) { this.onTap(col.seg, null); return; }
    if (col.group.columns.length === 1 || col.group.kind === 'strides') { this.onTap(null, null); return; }
    this.onTap(col.seg, this.focus === col ? null : col.ki);
  };

  private handleMove = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    const col = this.pick(event);
    const seg = col ? col.seg : null;
    if (seg === this.hover) return;
    this.hover = seg;
    this.stage.style.cursor = col ? 'pointer' : 'default';
    this.render();
  };

  private handleLeave = (): void => {
    if (this.hover === null) return;
    this.hover = null;
    this.render();
  };

  /** A milky fill: the colour, a touch lighter at the top. */
  private grad(color: string): string {
    if (this.grads[color]) return this.grads[color];
    const id = `${this.id}g${Object.keys(this.grads).length}`;
    const gradient = el('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, this.defs);
    el('stop', { offset: 0, 'stop-color': color, 'stop-opacity': 0.95 }, gradient);
    el('stop', { offset: 1, 'stop-color': color, 'stop-opacity': 0.62 }, gradient);
    this.grads[color] = `url(#${id})`;
    return this.grads[color];
  }

  private hatched = '';

  /** Thin diagonal lines laid over a column run past the plan. */
  private hatchFill(): string {
    if (this.hatched) return this.hatched;
    const id = `${this.id}h`;
    const pattern = el('pattern', { id, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, this.defs);
    el('rect', { width: 2, height: 6, fill: 'rgba(255,255,255,.28)' }, pattern);
    this.hatched = `url(#${id})`;
    return this.hatched;
  }

  private colorOf(col: Col): string {
    const kind = col.data.rest ? 'rest'
      : col.group.kind === 'strides' ? 'strides'
        : col.group.kind === 'warmup' || col.group.kind === 'cooldown' ? 'warm' : 'main';
    if (this.view.color === 'type') return BY_TYPE[kind];
    if (col.data.tone) return RESULT[col.data.tone];
    return BY_RESULT[kind] ?? BY_RESULT.warm;
  }

  private paint(): void {
    for (const col of this.cols) {
      if (col.data.ghost) {
        set(col.bar, { fill: 'rgba(255,122,92,.1)', stroke: RESULT.bad, 'stroke-dasharray': '4 3' });
        continue;
      }
      const color = this.colorOf(col);
      // A km past the plan stays in its colour, faded and hatched: run, but not asked for.
      set(col.bar, { fill: this.grad(color), stroke: 'none', 'fill-opacity': col.data.over ? 0.5 : 1 });
      const tone = col.data.tone;
      if (tone) col.dot.setAttribute('fill', RESULT[tone]);
    }
  }

  private fit(W: number): void {
    this.W = W;
    const phone = W < PHONE_MAX_WIDTH;
    this.phone = phone;
    this.padL = phone ? 34 : 40;
    this.padR = 2;
    this.padT = phone ? 26 : 30;
    this.Hm = phone ? 150 : 210;
    this.H = Math.round(this.padT + this.Hm + (phone ? 58 : 62));
    this.svg.setAttribute('viewBox', `0 0 ${W} ${this.H}`);
    const small = phone ? 10.5 : 11.5;
    this.cols.forEach((col) => { col.lab.setAttribute('font-size', String(phone ? 11 : 12)); col.dv.setAttribute('font-size', String(small)); col.dot.setAttribute('r', String(phone ? 3 : 3.6)); });
    this.bands.forEach((band) => band.txt.setAttribute('font-size', String(phone ? 12 : 13)));
    this.ticks.forEach((tick) => tick.txt.setAttribute('font-size', String(small)));
    if (this.unit) this.unit.setAttribute('font-size', String(small));
  }

  private get base(): number {
    return this.padT + this.Hm;
  }

  private paceY(pace: number): number {
    return this.base - (this.axis ? this.Hm * paceShare(this.axis, pace) : this.Hm * 0.5);
  }

  private columnHeight(col: Col): number {
    const data = col.data;
    if (data.ghost) return data.targetPace != null ? this.base - this.paceY(data.targetPace) : this.Hm * data.plainShare;
    if (this.axis && positive(data.paceSeconds)) return this.base - this.paceY(data.paceSeconds);
    return this.Hm * (this.axis ? 0.1 : data.plainShare);
  }

  /** Lays the shown columns out right to left, true to time; hidden ones get no width. */
  private layout(): void {
    const phone = this.phone;
    const gIn = phone ? 1.5 : 2;
    const gOut = phone ? 6 : 10;
    const on = this.cols.filter((col) => col.on);
    let gaps = 0;
    for (let index = 0; index < on.length - 1; index += 1) gaps += on[index].seg === on[index + 1].seg ? gIn : gOut;
    const room = this.W - this.padL - this.padR - gaps;
    const widths = timeWidths(on.map((col) => col.seconds), room, phone ? 2 : 3);
    let x = this.W - this.padR;
    on.forEach((col, index) => {
      col.x1 = x;
      col.x0 = x - widths[index];
      const next = on[index + 1];
      x = col.x0 - (next ? (next.seg === col.seg ? gIn : gOut) : 0);
    });
  }

  private pick(event: MouseEvent): Col | null {
    const rect = this.svg.getBoundingClientRect();
    if (!rect.width) return null;
    const scale = this.W / rect.width;
    const x = (event.clientX - rect.left) * scale;
    const y = (event.clientY - rect.top) * scale;
    if (y < this.padT - 22 || y > this.base + 50 + this.lift) return null;
    let best: Col | null = null;
    let distance = 1e9;
    for (const col of this.cols) {
      if (!col.on) continue;
      const away = x < col.x0 ? col.x0 - x : x > col.x1 ? x - col.x1 : 0;
      if (away < distance) { distance = away; best = col; }
    }
    return best && distance <= 6 ? best : null;
  }

  private render(): void {
    if (!this.W || !this.baseLine) return;
    const phone = this.phone;
    const base = this.base;
    const left = this.padL;
    const right = this.W - this.padR;
    for (const tick of this.ticks) {
      const y = this.paceY(tick.pace);
      set(tick.line, { x1: left, x2: right, y1: y, y2: y });
      set(tick.txt, { x: left - 6, y: y + 4 });
    }
    set(this.baseLine, { x1: left, x2: right, y1: base + 0.5, y2: base + 0.5 });
    if (this.unit) set(this.unit, { x: 0, y: phone ? 10 : 11 });
    this.layout();
    const labelSize = phone ? 11 : 12;
    const lineGap = phone ? 13 : 14;
    // The km labels of one segment read alike: all "ק"מ" over the number, or all the number alone (its narrowest km decides).
    const kmRoom = new Map<number, number>();
    for (const col of this.cols) {
      if (!col.on || !isTwoLineLabel(col.data.label)) continue;
      const w = Math.max(0.5, col.x1 - col.x0);
      kmRoom.set(col.seg, Math.min(kmRoom.get(col.seg) ?? Infinity, w));
    }
    // Room for the second line only when a segment shows it, so a chart of numbers alone keeps its height.
    const twoLines = this.cols.some((col) => kmRoom.has(col.seg) && columnLabelLines(col.data.label, col.data.short, kmRoom.get(col.seg)! + 4, labelSize).length > 1);
    this.lift = twoLines ? lineGap : 0;
    const H = Math.round(this.padT + this.Hm + (phone ? 58 : 62) + this.lift);
    if (H !== this.H) { this.H = H; this.svg.setAttribute('viewBox', `0 0 ${this.W} ${H}`); }
    const sel = this.sel;
    for (const col of this.cols) {
      const shown = col.on;
      const display = shown ? '' : 'none';
      col.g.style.display = display;
      col.lab.style.display = display;
      if (!shown) continue;
      const { x0, x1, data } = col;
      const w = Math.max(0.5, x1 - x0);
      const h = Math.max(1, this.columnHeight(col) * this.rise);
      const top = base - h;
      col.top = top;
      set(col.bar, { x: x0, y: top, width: w, height: h, rx: Math.min(4, w / 3) });
      if (col.hatch) set(col.hatch, { x: x0, y: top, width: w, height: h, rx: Math.min(4, w / 3) });
      if (col.rib) set(col.rib, { x: x0, y: base + 3, width: w, height: 3 });
      // The target range: a dashed box inside the column, from the fast end to the slow end of the target.
      let boxTop = top;
      let boxBottom = top;
      if (col.box && data.targetPace != null) {
        const block = data.block;
        const fast = positive(block.targetFast) ? block.targetFast : data.targetPace;
        const slow = positive(block.targetSlow) ? block.targetSlow : data.targetPace;
        const yFast = base - (base - this.paceY(Math.min(fast, slow))) * this.rise;
        const ySlow = base - (base - this.paceY(Math.max(fast, slow))) * this.rise;
        const hBox = Math.max(2, ySlow - yFast);
        set(col.box, { x: x0 + 0.5, y: yFast, width: Math.max(0, w - 1), height: hBox, rx: Math.min(3, w / 4) });
        col.box.style.display = w > 4 ? '' : 'none';
        if (w > 4) { boxTop = Math.min(top, yFast); boxBottom = yFast + hBox; }
      }
      const typeDot = Boolean(data.tone) && this.view.color === 'type' && w > 7;
      set(col.dot, { cx: (x0 + x1) / 2, cy: base - Math.min(10, h / 2), opacity: typeDot ? 1 : 0 });
      // Emphasis: the picked segment stays, the others step back; the picked column gets a frame.
      const inSel = sel === col.seg;
      const opacity = sel === null
        ? (col.seg === this.hover ? 1 : data.rest ? 0.55 : 0.92)
        : inSel
          ? (this.focus && this.focus !== col ? 0.6 : 1)
          : col.seg === this.hover ? 0.6 : 0.32;
      col.g.style.opacity = String(opacity);
      set(col.edge, { x: x0 - 1.5, y: top - 1.5, width: w + 3, height: h + 3, rx: Math.min(5, w / 3 + 1), opacity: this.focus === col ? 1 : 0 });
      // The pace above the column, upright, smaller in a narrow column, none in a sliver (the panel carries it).
      const full = phone ? 12 : 13.5;
      const fit = columnNumberFit(data.text, w + 2, full, phone ? 9 : 10);
      const hidden = fit.size === 0 || (data.rest && w < 34) || this.rise < 0.98;
      set(col.num, { x: (x0 + x1) / 2, y: boxTop - 5, 'font-size': fit.size || full, opacity: hidden ? 0 : 1 });
      // The miss ("+6″") inside the column, near its top, when there is room for it.
      const markRoom = w >= 34 && base - Math.max(top, boxBottom) >= 24 && Boolean(data.mark);
      set(col.dv, { x: (x0 + x1) / 2, y: Math.max(top, boxBottom) + 14, opacity: markRoom && this.rise >= 0.98 ? 1 : 0 });
      // The column's own label under it while its segment is open: "ק"מ" over "4", one line for any other label.
      const lines = columnLabelLines(data.label, data.short, (kmRoom.get(col.seg) ?? w) + 4, labelSize);
      if (col.lab.dataset.lines !== lines.join('\n')) {
        col.lab.dataset.lines = lines.join('\n');
        col.lab.textContent = '';
        for (const line of lines) el('text', {}, col.lab).textContent = line;
      }
      // Kept inside the chart: the first km sits at the right edge and its "ק"מ" is wider than the column.
      let cx = (x0 + x1) / 2;
      const half = labelHalfWidth(col.lab);
      cx = Math.max(this.padL + half, Math.min(this.W - half, cx));
      const labelY = base + (phone ? 20 : 22);
      Array.from(col.lab.children).forEach((line, index) => set(line as SVGElement, { x: cx, y: labelY + index * lineGap }));
      set(col.lab, { opacity: inSel && w >= 10 ? 1 : 0, 'font-weight': this.focus === col ? 700 : 500 });
    }
    const off = (phone ? 30 : 34) + this.lift;
    const charW = phone ? 6.4 : 7;
    for (const band of this.bands) {
      const own = this.cols.filter((col) => col.seg === band.seg && col.on && col.data.over === band.over);
      const shown = own.length > 0;
      band.line.style.display = shown ? '' : 'none';
      band.txt.style.display = shown ? '' : 'none';
      if (!shown) continue;
      const r = own[0].x1;
      const l = own[own.length - 1].x0;
      const y = base + off;
      set(band.line, { points: `${r},${y - 4} ${r},${y} ${l},${y} ${l},${y - 4}` });
      const active = sel === band.seg;
      const width = r - l;
      if (band.over) {
        // "+1 ק"מ מעבר לתכנית" where it clears the plan's label, "+1 ק"מ" where it does not.
        const plan = this.bands.find((other) => other.seg === band.seg && !other.over);
        const planOwn = this.cols.filter((col) => col.seg === band.seg && col.on && !col.data.over);
        const planLeft = planOwn.length > 0 && plan
          ? (planOwn[0].x1 + planOwn[planOwn.length - 1].x0) / 2 - (plan.label.length * charW) / 2
          : Infinity;
        const long = overPlanLabel(own.map((col) => col.data), false);
        const label = phone || l + long.length * charW + 8 > planLeft ? overPlanLabel(own.map((col) => col.data), true) : long;
        if (band.txt.textContent !== label) band.txt.textContent = label;
        set(band.line, { opacity: 1 });
        set(band.txt, { x: Math.max(this.padL, l), y: y + 16, opacity: 1 });
        continue;
      }
      set(band.line, { stroke: active ? 'rgba(227,160,255,.75)' : 'rgba(255,255,255,.3)', opacity: width >= 14 ? 1 : 0 });
      set(band.txt, {
        x: (r + l) / 2, y: y + 16, fill: active ? '#f6f3fa' : '#cbc4d8',
        opacity: width >= Math.max(26, band.label.length * charW) ? 1 : 0,
      });
    }
  }
}
