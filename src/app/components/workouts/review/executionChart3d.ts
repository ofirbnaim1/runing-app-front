// The 3D drawing of the "plan vs execution" columns: a small perspective projection onto SVG polygons, painted back to
// front, moved by springs in one requestAnimationFrame loop that sleeps when nothing moves. No 3D library: the whole
// chart is a few dozen polygons. Selection lives in React; this class draws it and reports taps.
import { groupVisible, paceShare, type ChartAxis, type ChartColumn, type ChartGroup, type ChartView } from './execution-columns';
import { columnLabel, columnNumberFit } from './column-text';

const NS = 'http://www.w3.org/2000/svg';
const BG = [15, 14, 19];
const WHITE = [255, 255, 255];
const RESULT: Record<string, string> = { good: '#8be5b6', fast: '#ffb07a', slow: '#8fc8ff', partial: '#f5c76b', bad: '#ff7a5c' };
const ZONE = ['#7c83ff', '#a98bff', '#e58bff', '#f5c76b', '#ff7a5c'];
const BY_RESULT: Record<string, string> = { warm: '#c4b4ff', rest: '#7f8bd6', strides: '#f7cbff' };
const BY_TYPE: Record<string, string> = { warm: '#7f9be6', main: '#cf7fc9', rest: '#4f5f9f', strides: '#e8b14a' };

/** Colours of the legend, the same as the columns. */
export const CHART_COLORS = { result: RESULT, byResult: BY_RESULT, byType: BY_TYPE };

const PHONE_MAX_WIDTH = 640;

type Point = [number, number];
type Selection = { group: number; column: number | null } | null;
type Attrs = Record<string, string | number>;

type Col = {
  seg: number; ki: number; data: ChartColumn; group: ChartGroup; on: boolean; weight: number;
  w: number; vw: number; tw: number; t: number; vt: number; tt: number; f: number; vf: number; tf: number;
  op: number; top: number; rise: number; v: number; tv: number; narrow: boolean;
  box: [number, number, number, number] | null; base: [Point, Point] | null;
  sh: SVGElement; glow: SVGElement; g: SVGElement; right: SVGElement; topF: SVGElement; front: SVGElement; shine: SVGElement;
  veil: SVGElement; rib: SVGElement | null; ring: SVGElement | null; dot: SVGElement; num: SVGElement; dv: SVGElement; lab: SVGElement;
};
type Tick = { pace: number; line: SVGElement; txt: SVGElement };
type Band = { seg: number; label: string; line: SVGElement; txt: SVGElement };

function hex(color: string): number[] {
  return [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)];
}
function mix(a: number[], b: number[], share: number): string {
  return `rgb(${a.map((value, index) => Math.round(value + (b[index] - value) * share)).join(',')})`;
}
function el(name: string, attrs: Attrs, parent?: Element): SVGElement {
  const node = document.createElementNS(NS, name) as SVGElement;
  for (const key of Object.keys(attrs)) node.setAttribute(key, String(attrs[key]));
  if (parent) parent.appendChild(node);
  return node;
}
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
function points(list: Point[]): string {
  return list.map((point) => `${point[0].toFixed(1)},${point[1].toFixed(1)}`).join(' ');
}
function backOut(value: number): number {
  const s = 1.9;
  const x = value - 1;
  return x * x * ((s + 1) * x + s) + 1;
}
function clock(pace: number): string {
  const seconds = Math.round(pace);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

let chartId = 0;

export class ExecutionChart3D {
  private stage: HTMLElement;
  private onTap: (group: number | null, column: number | null) => void;
  private unitText: string;
  private svg: SVGElement;
  private defs: SVGElement;
  private wall: SVGElement;
  private shadow: SVGElement;
  private colsLayer: SVGElement;
  private topLayer: SVGElement;
  private floor: SVGElement | null = null;
  private unit: SVGElement | null = null;
  private id: string;
  private grads: Record<string, string> = {};
  private groups: ChartGroup[] = [];
  private axis: ChartAxis | null = null;
  private view: ChartView = { warm: false, strides: false, color: 'result' };
  private cols: Col[] = [];
  private ticks: Tick[] = [];
  private bands: Band[] = [];
  private sel: number | null = null;
  private focus: Col | null = null;
  private hover: number | null = null;
  /** The selection waits for the columns to rise on the first view. */
  private pending: Selection = null;
  private introDone = false;
  private raf = 0;
  private last = 0;
  private riseAt = 0;
  private timer = 0;
  private reduced: boolean;
  private resize: ResizeObserver | null = null;
  private seen: IntersectionObserver | null = null;
  private phone = true;
  private W = 0;
  private H = 0;
  private L = 300;
  private yaw = 0; private pitch = 0; private F = 900; private d = 24; private popZ = 30; private Hm = 158; private wallZ = 30;
  private gIn = 2.5; private gOut = 6; private Z = 1; private cx = 0; private cy = 0;

  constructor(stage: HTMLElement, unit: string, onTap: (group: number | null, column: number | null) => void) {
    this.stage = stage;
    this.unitText = unit;
    this.onTap = onTap;
    this.id = `xc${++chartId}`;
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.svg = el('svg', { 'aria-hidden': 'true', style: 'display:block;width:100%;height:auto;overflow:visible' }, stage);
    this.defs = el('defs', {}, this.svg);
    this.wall = el('g', {}, this.svg);
    this.shadow = el('g', {}, this.svg);
    this.colsLayer = el('g', {}, this.svg);
    this.topLayer = el('g', {}, this.svg);
    stage.addEventListener('click', this.handleClick);
    stage.addEventListener('pointermove', this.handleMove);
    stage.addEventListener('pointerleave', this.handleLeave);
    if (typeof ResizeObserver !== 'undefined') {
      this.resize = new ResizeObserver(() => {
        const width = Math.round(stage.clientWidth);
        if (width && width !== this.W) { this.fit(width); this.targets(true); this.render(); }
      });
      this.resize.observe(stage);
    }
    const width = Math.round(stage.clientWidth);
    if (width) this.fit(width);
    if (typeof IntersectionObserver !== 'undefined') {
      this.seen = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        this.seen?.disconnect();
        this.seen = null;
        this.intro();
      }, { threshold: 0.15 });
      this.seen.observe(stage);
    } else {
      this.introDone = true;
    }
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.timer);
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
    this.axis = axis;
    this.focus = null;
    this.hover = null;
    const cols: Col[] = [];
    [this.wall, this.shadow, this.colsLayer, this.topLayer].forEach((layer) => { layer.textContent = ''; });
    const small = () => (this.phone ? 10.5 : 11.5);
    this.ticks = (axis?.ticks ?? []).map((pace) => {
      const line = el('line', { stroke: 'rgba(255,255,255,.1)', 'stroke-width': 1 }, this.wall);
      const txt = el('text', { class: 'g-num', 'font-size': small(), fill: '#9e97ae', direction: 'ltr' }, this.wall);
      txt.textContent = clock(pace);
      return { pace, line, txt };
    });
    this.floor = el('polygon', { fill: 'rgba(255,255,255,.035)', stroke: 'rgba(255,255,255,.08)', 'stroke-linejoin': 'round' }, this.wall);
    this.unit = axis ? el('text', { 'font-size': small(), fill: '#9e97ae', 'text-anchor': 'start' }, this.wall) : null;
    if (this.unit) this.unit.textContent = this.unitText;
    groups.forEach((group, seg) => {
      group.columns.forEach((data, ki) => {
        const sh = el('polygon', { fill: 'rgba(0,0,0,.34)' }, this.shadow);
        const glow = el('polygon', { opacity: 0 }, this.shadow);
        const g = el('g', {}, this.colsLayer);
        const right = el('polygon', { 'stroke-linejoin': 'round', 'stroke-width': 1.5 }, g);
        const topF = el('polygon', { 'stroke-linejoin': 'round', 'stroke-width': 1.5 }, g);
        const front = el('polygon', { 'stroke-linejoin': 'round', 'stroke-width': 1.5 }, g);
        const shine = el('line', { stroke: 'rgba(255,255,255,.75)', 'stroke-width': 1, 'stroke-linecap': 'round' }, g);
        const veil = el('polygon', { fill: '#0f0e13', opacity: 0 }, g);
        const rib = data.zone != null ? el('polygon', { fill: ZONE[clamp(data.zone, 1, 5) - 1] }, g) : null;
        const ring = data.targetPace != null && axis ? el('polyline', { fill: 'none', 'stroke-width': 1.3, 'stroke-dasharray': '3.5 2.5', 'stroke-linejoin': 'round' }, g) : null;
        const dot = el('circle', { r: 3, stroke: '#15121b', 'stroke-width': 1.5, opacity: 0 }, g);
        const num = el('text', { class: 'g-num', 'font-weight': 700, fill: data.ghost ? RESULT.bad : '#15121b', 'text-anchor': 'middle', direction: 'ltr' }, g);
        num.textContent = data.text;
        const dv = el('text', { class: 'g-num', 'font-weight': 500, fill: 'rgba(21,18,27,.78)', 'text-anchor': 'middle', direction: 'ltr' }, g);
        dv.textContent = data.mark;
        const lab = el('text', { fill: '#f6f3fa', 'font-weight': 500, 'text-anchor': 'middle', opacity: 0 }, this.topLayer);
        cols.push({
          seg, ki, data, group, on: groupVisible(group, this.view), weight: data.weight,
          w: 0, vw: 0, tw: 0, t: 0, vt: 0, tt: 0, f: 0, vf: 0, tf: 0, op: 1, top: 1, rise: 1, v: 0, tv: 0, narrow: false, box: null, base: null,
          sh, glow, g, right, topF, front, shine, veil, rib, ring, dot, num, dv, lab,
        });
      });
    });
    this.cols = cols;
    this.bands = groups.map((group, seg) => {
      const line = el('polyline', { fill: 'none', 'stroke-width': 1.4, stroke: 'rgba(255,255,255,.3)', 'stroke-linejoin': 'round' }, this.topLayer);
      const txt = el('text', { fill: '#cbc4d8', 'text-anchor': 'middle', direction: 'ltr' }, this.topLayer);
      txt.textContent = group.name;
      return { seg, label: group.name, line, txt };
    });
    this.paint();
    this.order();
    if (this.W) this.fit(this.W);
    this.targets(true);
    if (this.W) this.render();
  }

  setView(view: ChartView): void {
    const recolor = view.color !== this.view.color;
    this.view = view;
    this.cols.forEach((col) => { col.on = groupVisible(col.group, view); });
    if (recolor) this.paint();
    this.order();
    this.targets();
    this.wake();
  }

  setSelection(selection: Selection): void {
    if (!this.introDone) { this.pending = selection; return; }
    this.apply(selection);
  }

  private apply(selection: Selection): void {
    this.sel = selection?.group ?? null;
    this.focus = selection && selection.column != null
      ? this.cols.find((col) => col.seg === selection.group && col.ki === selection.column) ?? null
      : null;
    this.order();
    this.targets();
    this.wake();
  }

  private intro(): void {
    if (this.reduced) { this.finishIntro(); return; }
    this.cols.forEach((col) => { col.rise = 0; });
    this.render();
    this.riseAt = performance.now();
    this.wake();
    this.timer = window.setTimeout(() => this.finishIntro(), 1250);
  }

  private finishIntro(): void {
    if (this.introDone) return;
    this.introDone = true;
    this.apply(this.pending);
  }

  private handleClick = (event: MouseEvent): void => {
    this.finishIntro();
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
    this.targets();
    this.wake();
  };

  private handleLeave = (): void => {
    if (this.hover === null) return;
    this.hover = null;
    this.targets();
    this.wake();
  };

  private grad(color: string): string {
    if (this.grads[color]) return this.grads[color];
    const id = `${this.id}g${Object.keys(this.grads).length}`;
    const rgb = hex(color);
    const gradient = el('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, this.defs);
    el('stop', { offset: 0, 'stop-color': mix(rgb, WHITE, 0.3) }, gradient);
    el('stop', { offset: 0.45, 'stop-color': color }, gradient);
    el('stop', { offset: 1, 'stop-color': mix(rgb, BG, 0.2) }, gradient);
    this.grads[color] = `url(#${id})`;
    return this.grads[color];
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
      const color = this.colorOf(col);
      if (col.data.ghost) {
        const line = RESULT.bad;
        col.front.setAttribute('fill', 'rgba(255,122,92,.1)');
        col.front.setAttribute('stroke', line);
        col.front.setAttribute('stroke-dasharray', '4 3');
        col.right.setAttribute('fill', 'rgba(255,122,92,.06)');
        col.right.setAttribute('stroke', 'rgba(255,122,92,.5)');
        col.topF.setAttribute('fill', 'rgba(255,122,92,.14)');
        col.topF.setAttribute('stroke', 'rgba(255,122,92,.5)');
        col.shine.setAttribute('opacity', '0');
        col.glow.setAttribute('fill', line);
        continue;
      }
      const rgb = hex(color);
      const side = mix(rgb, BG, 0.46);
      const top = mix(rgb, WHITE, 0.42);
      col.front.setAttribute('fill', this.grad(color));
      col.front.setAttribute('stroke', color);
      col.right.setAttribute('fill', side);
      col.right.setAttribute('stroke', side);
      col.topF.setAttribute('fill', top);
      col.topF.setAttribute('stroke', top);
      col.glow.setAttribute('fill', color);
      const tone = col.data.tone;
      if (tone) col.dot.setAttribute('fill', RESULT[tone]);
      col.dot.setAttribute('opacity', this.view.color === 'type' && tone ? '1' : '0');
    }
  }

  private fit(W: number): void {
    this.W = W;
    const phone = W < PHONE_MAX_WIDTH;
    this.phone = phone;
    this.yaw = ((phone ? 15 : 17) * Math.PI) / 180;
    this.pitch = ((phone ? 15 : 17) * Math.PI) / 180;
    this.F = phone ? 900 : 1400;
    this.d = phone ? 24 : 36;
    this.popZ = phone ? 30 : 44;
    this.Hm = phone ? 158 : 214;
    this.wallZ = this.d / 2 + 16;
    this.gIn = phone ? 2.5 : 4;
    this.gOut = phone ? 6 : 11;
    this.L = W - (phone ? 44 : 62);
    this.Z = 1; this.cx = 0; this.cy = 0;
    const list: Point[] = [];
    const half = this.L / 2;
    for (const x of [-half - 6, half + 6]) for (const y of [0, this.Hm]) for (const z of [-this.d / 2 - this.popZ, this.wallZ]) list.push(this.P(x, y, z));
    const xs = list.map((point) => point[0]);
    const ys = list.map((point) => point[1]);
    const width = Math.max(...xs) - Math.min(...xs);
    const padRight = phone ? 36 : 48;
    this.Z = (W - padRight - 4) / width;
    this.cx = W - padRight - Math.max(...xs) * this.Z;
    const top = Math.min(...ys) * this.Z;
    const bottom = Math.max(...ys) * this.Z;
    this.cy = 18 - top;
    this.H = Math.round(bottom - top + 18 + (phone ? 60 : 64));
    this.svg.setAttribute('viewBox', `0 0 ${W} ${this.H}`);
    const size = phone ? 11 : 12;
    this.cols.forEach((col) => { col.lab.setAttribute('font-size', String(size)); col.dv.setAttribute('font-size', String(phone ? 10.5 : 11.5)); col.dot.setAttribute('r', String(phone ? 3 : 3.6)); });
    this.bands.forEach((band) => band.txt.setAttribute('font-size', String(phone ? 12 : 13)));
    this.ticks.forEach((tick) => tick.txt.setAttribute('font-size', String(phone ? 10.5 : 11.5)));
    if (this.unit) this.unit.setAttribute('font-size', String(phone ? 10.5 : 11.5));
  }

  private P(x: number, y: number, z: number): Point {
    const cy = Math.cos(this.yaw); const sy = Math.sin(this.yaw); const cp = Math.cos(this.pitch); const sp = Math.sin(this.pitch);
    const x1 = x * cy + z * sy; const z1 = -x * sy + z * cy; const y2 = y * cp + z1 * sp; const z2 = -y * sp + z1 * cp; const s = this.F / (this.F + z2);
    return [this.cx + x1 * s * this.Z, this.cy - y2 * s * this.Z];
  }

  private paceHeight(pace: number): number {
    return this.axis ? this.Hm * paceShare(this.axis, pace) : this.Hm * 0.5;
  }

  private columnHeight(col: Col): number {
    const data = col.data;
    if (data.ghost) return data.targetPace != null ? this.paceHeight(data.targetPace) : this.Hm * data.plainShare;
    if (this.axis && data.paceSeconds != null && data.paceSeconds > 0) return this.paceHeight(data.paceSeconds);
    return this.Hm * (this.axis ? 0.1 : data.plainShare);
  }

  private gapAfter(index: number): number {
    const cols = this.cols;
    let next: Col | null = null;
    for (let j = index + 1; j < cols.length; j += 1) if (cols[j].on) { next = cols[j]; break; }
    if (!next) return 0;
    return (next.seg === cols[index].seg ? this.gIn : this.gOut) * clamp(cols[index].w / 6, 0, 1);
  }

  private totalGaps(): number {
    const on = this.cols.filter((col) => col.on);
    let gaps = 0;
    for (let index = 0; index < on.length - 1; index += 1) gaps += on[index].seg === on[index + 1].seg ? this.gIn : this.gOut;
    return gaps;
  }

  private targets(snap = false): void {
    const cols = this.cols;
    const sel = this.sel;
    const avail = this.L - this.totalGaps();
    const phone = this.phone;
    if (sel === null) {
      const sum = cols.reduce((total, col) => total + (col.on ? col.weight : 0), 0);
      const unit = sum > 0 ? Math.min(avail / sum, phone ? 86 : 150) : 0;
      cols.forEach((col) => { col.tw = col.on ? col.weight * unit : 0; });
    } else {
      const selected = (col: Col) => (col.data.rest ? col.weight : Math.max(col.weight, 0.72));
      let sw = 0; let ow = 0;
      cols.forEach((col) => { if (!col.on) return; if (col.seg === sel) sw += selected(col); else ow += col.weight; });
      const minOther = phone ? 4.6 : 9;
      const maxSelected = phone ? 64 : 92;
      const S = sw > 0 ? Math.min(maxSelected, (avail - ow * minOther) / sw) : 0;
      const other = ow ? Math.min((avail - S * sw) / ow, phone ? 86 : 150) : 0;
      cols.forEach((col) => { col.tw = !col.on ? 0 : col.seg === sel ? selected(col) * S : col.weight * other; });
    }
    for (const col of cols) {
      const on = col.seg === sel;
      col.tt = on ? 1 : col.seg === this.hover && sel === null ? 0.22 : col.seg === this.hover ? 0.14 : 0;
      col.tf = this.focus === col ? 1 : 0;
      col.top = sel === null ? 1 : on ? 1 : col.seg === this.hover ? 0.62 : 0.36;
      col.tv = on && this.focus && this.focus !== col ? 1 : 0;
      col.narrow = col.tw < 38;
      if (snap || this.reduced) { col.w = col.tw; col.t = col.tt; col.f = col.tf; col.op = col.top; col.v = col.tv; col.vw = 0; col.vt = 0; col.vf = 0; }
    }
  }

  private order(): void {
    const reversed = this.cols.slice().reverse();
    reversed.filter((col) => col.seg !== this.sel).concat(reversed.filter((col) => col.seg === this.sel)).forEach((col) => this.colsLayer.appendChild(col.g));
  }

  private pick(event: MouseEvent): Col | null {
    const rect = this.svg.getBoundingClientRect();
    const scale = this.W / rect.width;
    const x = (event.clientX - rect.left) * scale;
    const y = (event.clientY - rect.top) * scale;
    let best: Col | null = null;
    let distance = 1e9;
    for (const col of this.cols) {
      if (!col.box || !col.on) continue;
      const away = x < col.box[0] ? col.box[0] - x : x > col.box[1] ? x - col.box[1] : 0;
      if (away < distance) { distance = away; best = col; }
    }
    if (!best || distance > 10) return null;
    return y < best.box![2] - 34 || y > best.box![3] + 30 ? null : best;
  }

  private wake(): void {
    if (this.reduced) { this.render(); return; }
    if (this.raf) return;
    this.last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.03, (now - this.last) / 1000);
      this.last = now;
      const more = this.step(dt, now);
      this.render();
      this.raf = more ? requestAnimationFrame(frame) : 0;
    };
    this.raf = requestAnimationFrame(frame);
  }

  private spring(col: Col, value: 't' | 'f' | 'w', speed: 'vt' | 'vf' | 'vw', target: 'tt' | 'tf' | 'tw', dt: number, stiffness: number, damping: number): boolean {
    const accel = -stiffness * (col[value] - col[target]) - damping * col[speed];
    col[speed] += accel * dt;
    col[value] += col[speed] * dt;
    return Math.abs(col[value] - col[target]) > 0.002 || Math.abs(col[speed]) > 0.01;
  }

  private step(dt: number, now: number): boolean {
    let more = false;
    this.cols.forEach((col, index) => {
      if (this.spring(col, 't', 'vt', 'tt', dt, 190, 15)) more = true;
      if (this.spring(col, 'f', 'vf', 'tf', dt, 240, 20)) more = true;
      if (this.spring(col, 'w', 'vw', 'tw', dt, 210, 24)) more = true;
      col.v += (col.tv - col.v) * Math.min(1, dt * 14);
      if (Math.abs(col.v - col.tv) > 0.004) more = true; else col.v = col.tv;
      col.op += (col.top - col.op) * Math.min(1, dt * 14);
      if (Math.abs(col.op - col.top) > 0.004) more = true; else col.op = col.top;
      if (this.riseAt) {
        const progress = (now - this.riseAt - index * (420 / this.cols.length)) / 520;
        col.rise = progress <= 0 ? 0 : progress >= 1 ? 1 : backOut(progress);
        if (progress < 1) more = true;
      }
    });
    if (this.riseAt && !more) this.riseAt = 0;
    return more;
  }

  private render(): void {
    if (!this.W || !this.floor) return;
    const P = this.P.bind(this);
    const { d, cols } = this;
    const half = this.L / 2;
    const phone = this.phone;
    const zb = this.wallZ;
    this.floor.setAttribute('points', points([P(-half - 6, 0, -d / 2 - this.popZ - 8), P(half + 6, 0, -d / 2 - this.popZ - 8), P(half + 6, 0, zb), P(-half - 6, 0, zb)]));
    for (const tick of this.ticks) {
      const y = this.paceHeight(tick.pace);
      const a = P(-half - 6, y, zb);
      const b = P(half + 6, y, zb);
      tick.line.setAttribute('x1', String(a[0])); tick.line.setAttribute('y1', String(a[1]));
      tick.line.setAttribute('x2', String(b[0])); tick.line.setAttribute('y2', String(b[1]));
      tick.txt.setAttribute('x', String(b[0] + 5)); tick.txt.setAttribute('y', String(b[1] + 4));
    }
    if (this.unit && this.ticks.length > 0) {
      const top = P(half + 6, this.paceHeight(this.ticks[0].pace), zb);
      this.unit.setAttribute('x', String(this.W - 1));
      this.unit.setAttribute('y', String(Math.max(11, top[1] - 16)));
    }
    let total = 0;
    cols.forEach((col, index) => { total += Math.max(0, col.w) + this.gapAfter(index); });
    let x = total / 2;
    cols.forEach((col, index) => {
      const width = Math.max(0, col.w);
      const x1 = x;
      const x0 = x - width;
      x = x0 - this.gapAfter(index);
      const gone = !col.on && width < 0.6;
      const display = gone ? 'none' : '';
      col.g.style.display = display; col.sh.style.display = display; col.glow.style.display = display; col.lab.style.display = display;
      if (gone) { col.box = null; col.base = null; return; }
      const pop = col.t * this.popZ + col.f * (phone ? 9 : 13);
      const zF = -d / 2 - pop;
      const zB = d / 2 - pop;
      let h = Math.max(0.5, this.columnHeight(col) * col.rise);
      if (col.w < 0.4) h = 0.5;
      const fl = P(x0, 0, zF); const fr = P(x1, 0, zF); const tr = P(x1, h, zF); const tl = P(x0, h, zF);
      const br = P(x1, 0, zB); const tbr = P(x1, h, zB); const tbl = P(x0, h, zB);
      col.front.setAttribute('points', points([fl, fr, tr, tl]));
      col.veil.setAttribute('points', points([fl, fr, tr, tl]));
      col.veil.setAttribute('opacity', (0.34 * col.v).toFixed(3));
      col.right.setAttribute('points', points([fr, br, tbr, tr]));
      col.topF.setAttribute('points', points([tl, tr, tbr, tbl]));
      col.shine.setAttribute('x1', String(tl[0])); col.shine.setAttribute('y1', String(tl[1]));
      col.shine.setAttribute('x2', String(tr[0])); col.shine.setAttribute('y2', String(tr[1]));
      col.g.setAttribute('opacity', col.op.toFixed(3));
      col.box = [fl[0] - 1, br[0] + 1, Math.min(tl[1], tbl[1]), fr[1]];
      col.sh.setAttribute('points', points([P(x0, 0, zF), P(x1 + 7, 0, zF + 5), P(x1 + 7, 0, zB + 7), P(x0, 0, zB)]));
      col.glow.setAttribute('points', points([P(x0 - 5, 0, zF - 6), P(x1 + 5, 0, zF - 6), P(x1 + 5, 0, zB + pop), P(x0 - 5, 0, zB + pop)]));
      col.glow.setAttribute('opacity', (0.2 * clamp(col.t, 0, 1)).toFixed(3));
      col.rib?.setAttribute('points', points([P(x0, 0, zF - 4), P(x1, 0, zF - 4), P(x1, 0, zF - (phone ? 12 : 14)), P(x0, 0, zF - (phone ? 12 : 14))]));
      if (col.ring && col.data.targetPace != null) {
        const ty = this.paceHeight(col.data.targetPace) * col.rise;
        const o = 2;
        const a = P(x0 - o, ty, zF - o); const b = P(x1 + o, ty, zF - o); const e = P(x1 + o, ty, zB + o); const g = P(x0 - o, ty, zB + o);
        const above = ty > h;
        col.ring.setAttribute('points', above ? points([a, b, e, g, a]) : points([a, b, e]));
        col.ring.setAttribute('stroke', above ? 'rgba(255,255,255,.92)' : 'rgba(21,18,27,.72)');
        col.ring.setAttribute('fill', above ? 'rgba(255,255,255,.1)' : 'none');
        col.ring.setAttribute('opacity', col.w < 7 ? '.45' : '1');
      }
      if (col.data.tone && this.view.color === 'type') {
        const dp = P((x0 + x1) / 2, Math.min(13, h / 2), zF);
        col.dot.setAttribute('cx', String(dp[0])); col.dot.setAttribute('cy', String(dp[1]));
        col.dot.setAttribute('opacity', col.w > 7 ? '1' : '0');
      }
      const show = clamp((col.t - 0.35) / 0.4, 0, 1);
      const xc = (x0 + x1) / 2;
      // 2026-11-11: a narrow column turned its pace on its side and read "6:06" sideways; it now shrinks upright.
      const full = col.tw >= 52 ? (phone ? 14 : 16) : (phone ? 12.5 : 14.5);
      const fit = columnNumberFit(col.data.text, col.tw, full, phone ? 9.5 : 10.5);
      const fs = fit.size || full;
      const yT = h - (fs + 5);
      const O = P(xc, yT, zF); const ex = P(xc + 1, yT, zF); const ey = P(xc, yT - 1, zF);
      const matrix = (origin: Point) => `matrix(${[ex[0] - O[0], ex[1] - O[1], ey[0] - O[0], ey[1] - O[1], origin[0], origin[1]].map((value) => value.toFixed(3)).join(' ')})`;
      const lines = fit.lines.join('\n');
      if (col.num.dataset.lines !== lines) {
        col.num.dataset.lines = lines;
        col.num.textContent = '';
        fit.lines.forEach((line, i) => { const span = el('tspan', { x: 0, dy: i === 0 ? '0' : '1.05em' }, col.num); span.textContent = line; });
      }
      col.num.setAttribute('font-size', String(fs));
      col.num.setAttribute('transform', matrix(O));
      col.num.setAttribute('text-anchor', 'middle');
      col.num.setAttribute('dy', '0');
      // A recovery keeps its number only with room; a column thinner than the digits, or too short for them, has none.
      const hidden = (col.data.rest && col.tw < 38) || fit.size === 0 || h < 40 + (fit.lines.length - 1) * fs * 1.1;
      col.num.setAttribute('opacity', (hidden ? 0 : show).toFixed(2));
      const O2 = P(xc, yT - fs - 1, zF);
      col.dv.setAttribute('transform', matrix(O2));
      col.dv.setAttribute('opacity', !col.narrow && col.tw >= 44 && h >= fs * 3 ? show.toFixed(2) : '0');
      // The full label ("ק"מ 4") stays while it fits the column and the gap beside it; only then the bare number.
      const label = columnLabel(col.data.label, col.data.short, col.tw + this.gapAfter(index) - 2, phone ? 11 : 12);
      if (col.lab.textContent !== label) col.lab.textContent = label;
      col.lab.setAttribute('x', ((fl[0] + fr[0]) / 2).toFixed(1));
      col.lab.setAttribute('y', ((fl[1] + fr[1]) / 2 + (phone ? 22 : 25)).toFixed(1));
      col.lab.setAttribute('opacity', (col.seg === this.sel && col.tw >= 12 ? show : 0).toFixed(2));
      col.lab.setAttribute('font-weight', col === this.focus ? '700' : '500');
      col.base = [fl, fr];
    });
    const off = phone ? 30 : 34;
    for (const band of this.bands) {
      const own = cols.filter((col) => col.seg === band.seg && col.base);
      const first = own[0];
      const last = own[own.length - 1];
      const shown = Boolean(first && last);
      band.line.style.display = shown ? '' : 'none';
      band.txt.style.display = shown ? '' : 'none';
      if (!shown) continue;
      const r = first.base![1];
      const l = last.base![0];
      const yr = r[1] + off;
      const yl = l[1] + off;
      band.line.setAttribute('points', points([[r[0], yr - 4], [r[0], yr], [l[0], yl], [l[0], yl - 4]]));
      const active = this.sel === band.seg;
      band.line.setAttribute('stroke', active ? 'rgba(227,160,255,.75)' : 'rgba(255,255,255,.3)');
      const width = r[0] - l[0];
      band.txt.setAttribute('x', ((r[0] + l[0]) / 2).toFixed(1));
      band.txt.setAttribute('y', ((yr + yl) / 2 + 16).toFixed(1));
      band.txt.setAttribute('opacity', width >= Math.max(30, band.label.length * (phone ? 6.6 : 7.2)) ? '1' : '0');
      band.line.setAttribute('opacity', width >= 26 ? '1' : '0');
      band.txt.setAttribute('fill', active ? '#f6f3fa' : '#cbc4d8');
    }
  }
}
