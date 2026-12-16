// Annotation layer: freehand pen, highlighter and text drawn over a song chart, saved per user and song.
// Coordinates are CSS pixels relative to the chart, stored with the chart width they were drawn at,
// so marks scale with the chart when the screen or orientation changes.
import { h } from './ui.js';

export const PEN_COLOURS = ['#e11d48', '#2563eb', '#16a34a', '#111827', '#f59e0b'];
const HIT_SLOP = 14;

export function emptyDrawing() {
  return { v: 1, width: 0, items: [] };
}

export function parseDrawing(data) {
  try {
    const d = JSON.parse(data);
    return d && Array.isArray(d.items) ? d : emptyDrawing();
  } catch {
    return emptyDrawing();
  }
}

/**
 * Wraps `host` (the element holding the chart) with a canvas overlay.
 * `onChange` is called after each edit so the caller can enable Undo etc.
 */
export class AnnotationLayer {
  constructor(host) {
    this.host = host;
    this.drawing = emptyDrawing();
    this.history = [];
    this.tool = 'pen';
    this.colour = PEN_COLOURS[0];
    this.selected = null;
    this.editing = false;
    this.onChange = () => {};
    this.canvas = h('canvas', { class: 'annotation-canvas', 'aria-hidden': 'true' });
    this.ctx = this.canvas.getContext('2d');
    host.append(this.canvas);
    this.resizeObserver = new ResizeObserver(() => this.redraw());
    this.resizeObserver.observe(host);
    this.pointers = new Map();
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
      this.canvas.addEventListener(type, (e) => this[`on${type.slice(7)}`](e));
    }
  }

  get scale() {
    const w = this.host.clientWidth;
    return this.drawing.width ? w / this.drawing.width : 1;
  }

  load(drawing) {
    this.drawing = drawing ?? emptyDrawing();
    this.history = [];
    this.selected = null;
    this.redraw();
  }

  isEmpty() {
    return this.drawing.items.length === 0;
  }

  serialize() {
    return JSON.stringify(this.drawing);
  }

  setEditing(on) {
    this.editing = on;
    this.canvas.classList.toggle('editing', on);
    this.selected = null;
    this.redraw();
  }

  setTool(tool) {
    this.tool = tool;
    if (tool !== 'select') this.selected = null;
    this.redraw();
  }

  /** Records the current state so the next change can be undone. */
  checkpoint() {
    this.history.push(JSON.stringify(this.drawing));
    if (this.history.length > 100) this.history.shift();
  }

  undo() {
    const last = this.history.pop();
    if (last) this.drawing = JSON.parse(last);
    this.selected = null;
    this.redraw();
    this.onChange();
  }

  clear() {
    if (this.isEmpty()) return;
    this.checkpoint();
    this.drawing.items = [];
    this.selected = null;
    this.redraw();
    this.onChange();
  }

  deleteSelected() {
    if (this.selected == null) return;
    this.checkpoint();
    this.drawing.items.splice(this.selected, 1);
    this.selected = null;
    this.redraw();
    this.onChange();
  }

  // ----- input -----
  point(e) {
    const r = this.canvas.getBoundingClientRect();
    const s = this.scale;
    return [(e.clientX - r.left) / s, (e.clientY - r.top) / s];
  }

  ondown(e) {
    if (!this.editing) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size > 1) {
      // Second finger: drop the stroke just started and scroll instead.
      if (this.active?.kind === 'stroke') {
        this.drawing.items.pop();
        this.history.pop();
      }
      this.active = { kind: 'scroll' };
      return;
    }
    this.canvas.setPointerCapture(e.pointerId);
    if (!this.drawing.width) this.drawing.width = this.host.clientWidth;
    const [x, y] = this.point(e);
    if (this.tool === 'pen' || this.tool === 'highlight') {
      this.checkpoint();
      const hl = this.tool === 'highlight';
      const item = { t: hl ? 'hl' : 'pen', c: hl ? '#facc15' : this.colour, w: hl ? 18 : 3, pts: [round(x), round(y)] };
      this.drawing.items.push(item);
      this.active = { kind: 'stroke', item };
    } else if (this.tool === 'text') {
      this.active = null;
      const text = prompt('Text to add');
      if (text?.trim()) {
        this.checkpoint();
        this.drawing.items.push({ t: 'text', c: this.colour, x: round(x), y: round(y), s: 28, text: text.trim() });
        this.onChange();
      }
      this.redraw();
    } else if (this.tool === 'select') {
      this.selected = this.hitTest(x, y);
      this.active = this.selected == null ? null : { kind: 'move', from: [x, y], moved: false };
      this.redraw();
      this.onChange();
    }
  }

  onmove(e) {
    if (!this.editing || !this.pointers.has(e.pointerId)) return;
    const prev = this.pointers.get(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.active?.kind === 'scroll') {
      window.scrollBy(0, (prev.y - e.clientY) / this.pointers.size);
      return;
    }
    const [x, y] = this.point(e);
    if (this.active?.kind === 'stroke') {
      this.active.item.pts.push(round(x), round(y));
      this.redraw();
    } else if (this.active?.kind === 'move') {
      if (!this.active.moved) { this.checkpoint(); this.active.moved = true; }
      const [fx, fy] = this.active.from;
      moveItem(this.drawing.items[this.selected], x - fx, y - fy);
      this.active.from = [x, y];
      this.redraw();
    }
  }

  onup(e) {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size === 0) {
      const changed = this.active?.kind === 'stroke' || this.active?.moved;
      this.active = null;
      if (changed) this.onChange();
    }
  }

  oncancel(e) {
    this.onup(e);
  }

  hitTest(x, y) {
    for (let i = this.drawing.items.length - 1; i >= 0; i--) {
      const b = bounds(this.drawing.items[i], this.ctx);
      if (x >= b.x - HIT_SLOP && x <= b.x + b.w + HIT_SLOP && y >= b.y - HIT_SLOP && y <= b.y + b.h + HIT_SLOP) return i;
    }
    return null;
  }

  // ----- drawing -----
  redraw() {
    const dpr = window.devicePixelRatio || 1;
    const w = this.host.clientWidth;
    const hgt = this.host.clientHeight;
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(hgt * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(hgt * dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${hgt}px`;
    }
    const ctx = this.ctx;
    const s = this.scale;
    ctx.setTransform(dpr * s, 0, 0, dpr * s, 0, 0);
    ctx.clearRect(0, 0, w / s, hgt / s);
    this.drawing.items.forEach((item, i) => {
      drawItem(ctx, item);
      if (i === this.selected) {
        const b = bounds(item, ctx);
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = '#4f46e5';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12);
        ctx.restore();
      }
    });
  }

  destroy() {
    this.resizeObserver.disconnect();
  }
}

const round = (n) => Math.round(n * 10) / 10;

function drawItem(ctx, item) {
  ctx.save();
  if (item.t === 'text') {
    ctx.fillStyle = item.c;
    ctx.font = textFont(item);
    ctx.textBaseline = 'top';
    item.text.split('\n').forEach((line, i) => ctx.fillText(line, item.x, item.y + i * item.s * 1.15));
  } else {
    ctx.strokeStyle = item.c;
    ctx.lineWidth = item.w;
    ctx.lineCap = item.t === 'hl' ? 'butt' : 'round';
    ctx.lineJoin = 'round';
    if (item.t === 'hl') ctx.globalAlpha = 0.35;
    const p = item.pts;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    if (p.length === 2) ctx.lineTo(p[0] + 0.1, p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke();
  }
  ctx.restore();
}

const textFont = (item) => `700 ${item.s}px "Marker Felt", "Comic Sans MS", "Segoe Print", cursive`;

function bounds(item, ctx) {
  if (item.t === 'text') {
    ctx.save();
    ctx.font = textFont(item);
    const lines = item.text.split('\n');
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width));
    ctx.restore();
    return { x: item.x, y: item.y, w, h: lines.length * item.s * 1.15 };
  }
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (let i = 0; i < item.pts.length; i += 2) {
    minX = Math.min(minX, item.pts[i]); maxX = Math.max(maxX, item.pts[i]);
    minY = Math.min(minY, item.pts[i + 1]); maxY = Math.max(maxY, item.pts[i + 1]);
  }
  const pad = item.w / 2;
  return { x: minX - pad, y: minY - pad, w: maxX - minX + item.w, h: maxY - minY + item.w };
}

function moveItem(item, dx, dy) {
  if (item.t === 'text') {
    item.x = round(item.x + dx);
    item.y = round(item.y + dy);
  } else {
    for (let i = 0; i < item.pts.length; i += 2) {
      item.pts[i] = round(item.pts[i] + dx);
      item.pts[i + 1] = round(item.pts[i + 1] + dy);
    }
  }
}
