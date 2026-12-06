import { clipPolyline, simplifyXY, type Rect, type XY } from '../geo/clip';
import type { Fit } from '../geo/project';
import type { Prim } from '../scene/types';
import { placeLandmarks, type LandmarkPlacement, type PlaceInput } from './select';
import { inkWidth, type Pen } from '../scene/pens';
import type { FeatureSettings, Icon, LabelKind, LandmarkKind, WaterLine } from './types';

const f = (n: number) => +n.toFixed(2);
const toD = (lines: XY[][]) => lines.map((l) => l.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('')).join('');

/** Rivers, streams and lake outlines as thin strokes clipped to the map frame (real geometry, plotter-safe). */
export function waterPrims(water: WaterLine[], fit: Fit, frame: Rect, s: FeatureSettings, pen: Pen, cut: (lines: XY[][]) => XY[][] = (l) => l): Prim[] {
  const lines: XY[][] = [];
  for (const w of water) {
    const mm = simplifyXY(w.coords.map(([la, lo]) => fit.toMm(la, lo)), 0.08);
    lines.push(...clipPolyline(mm, frame));
  }
  return waterLinesPrim(cut(lines), s, pen);
}

/** Water lines that are already page polylines, as one stroked path in the water pen. */
export function waterLinesPrim(lines: XY[][], s: FeatureSettings, pen: Pen): Prim[] {
  if (!lines.length) return [];
  // more than one pass: the line is as wide as that many passes of the pen side by side, and the plotter draws exactly that many
  const n = Math.max(1, Math.min(4, Math.round(s.waterPasses ?? 1)));
  const passes = n > 1 ? { widthMm: +(n * inkWidth(pen)).toFixed(4), minPasses: n } : { widthMm: s.waterWeightMm };
  return [{ kind: 'path', d: toD(lines), color: pen.color, pen: pen.id, mode: 'stroke', ...passes }];
}

/** a small circle outline centered at (cx, cy) */
const ring = (cx: number, cy: number, rr: number) => `M${f(cx - rr)} ${f(cy)}a${f(rr)} ${f(rr)} 0 1 0 ${f(2 * rr)} 0a${f(rr)} ${f(rr)} 0 1 0 ${f(-2 * rr)} 0Z`;

/** Simple outline glyph per kind, centered on (x, y); strokes only so it plots. */
export function markerPath(kind: LandmarkKind, x: number, y: number, r: number, icon: Icon = 'default'): string {
  const circle = (rr: number) => `M${f(x - rr)} ${f(y)}a${f(rr)} ${f(rr)} 0 1 0 ${f(2 * rr)} 0a${f(rr)} ${f(rr)} 0 1 0 ${f(-2 * rr)} 0Z`;
  switch (icon) {
    case 'none': return '';
    case 'crosshair': return circle(r * 0.62) + `M${f(x - r * 1.25)} ${f(y)}h${f(r * 2.5)}M${f(x)} ${f(y - r * 1.25)}v${f(r * 2.5)}`;
    case 'circle': return circle(r);
    case 'dot': return circle(r) + circle(r * 0.5);
    case 'triangle': return `M${f(x)} ${f(y - r)}L${f(x + r * 0.95)} ${f(y + r * 0.7)}L${f(x - r * 0.95)} ${f(y + r * 0.7)}Z`;
    case 'diamond': return `M${f(x)} ${f(y - r)}L${f(x + r)} ${f(y)}L${f(x)} ${f(y + r)}L${f(x - r)} ${f(y)}Z`;
    case 'square': return `M${f(x - r * 0.8)} ${f(y - r * 0.8)}h${f(r * 1.6)}v${f(r * 1.6)}h${f(-r * 1.6)}Z`;
    case 'star': {
      let d = '';
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const rr = i % 2 ? r * 0.42 : r * 1.05;
        d += `${i ? 'L' : 'M'}${f(x + Math.cos(a) * rr)} ${f(y + Math.sin(a) * rr)}`;
      }
      return d + 'Z';
    }
    case 'tent': return `M${f(x - r)} ${f(y + r * 0.8)}L${f(x)} ${f(y - r * 0.9)}L${f(x + r)} ${f(y + r * 0.8)}ZM${f(x - r * 0.35)} ${f(y + r * 0.8)}L${f(x)} ${f(y - r * 0.05)}L${f(x + r * 0.35)} ${f(y + r * 0.8)}`;
    case 'flag': return `M${f(x - r * 0.5)} ${f(y + r)}V${f(y - r)}L${f(x + r * 0.9)} ${f(y - r * 0.55)}L${f(x - r * 0.5)} ${f(y - r * 0.1)}`;
    case 'camera': return `M${f(x - r)} ${f(y - r * 0.5)}h${f(r * 2)}v${f(r * 1.3)}h${f(-r * 2)}ZM${f(x - r * 0.4)} ${f(y - r * 0.5)}L${f(x - r * 0.25)} ${f(y - r * 0.85)}h${f(r * 0.5)}L${f(x + r * 0.4)} ${f(y - r * 0.5)}` + ring(x, y + r * 0.15, r * 0.38);
    case 'cup': return `M${f(x - r * 0.7)} ${f(y - r * 0.4)}h${f(r * 1.2)}v${f(r * 1.2)}h${f(-r * 1.2)}ZM${f(x + r * 0.5)} ${f(y - r * 0.1)}h${f(r * 0.3)}v${f(r * 0.6)}h${f(-r * 0.3)}M${f(x - r * 0.35)} ${f(y - r * 0.95)}v${f(r * 0.35)}M${f(x + r * 0.05)} ${f(y - r * 0.95)}v${f(r * 0.35)}`;
    case 'paw': return ring(x, y + r * 0.35, r * 0.5) + ring(x - r * 0.75, y - r * 0.15, r * 0.2) + ring(x - r * 0.28, y - r * 0.65, r * 0.2) + ring(x + r * 0.28, y - r * 0.65, r * 0.2) + ring(x + r * 0.75, y - r * 0.15, r * 0.2);
    case 'hill': {
      // an old map's molehill: a rounded hump on a ground line, with short shading strokes down its right-hand side
      let d = `M${f(x - r * 1.1)} ${f(y + r * 0.6)}C${f(x - r * 0.7)} ${f(y + r * 0.6)} ${f(x - r * 0.55)} ${f(y - r * 0.9)} ${f(x)} ${f(y - r * 0.9)}C${f(x + r * 0.55)} ${f(y - r * 0.9)} ${f(x + r * 0.7)} ${f(y + r * 0.6)} ${f(x + r * 1.1)} ${f(y + r * 0.6)}`;
      for (const t of [0.3, 0.5, 0.7]) {
        // a point on the right-hand curve, and a stroke from just inside it down towards the ground line
        const u = 1 - t, bx = 3 * u * u * t * 0.55 + 3 * u * t * t * 0.7 + t * t * t * 1.1, by = u * u * u * -0.9 + 3 * u * u * t * -0.9 + 3 * u * t * t * 0.6 + t * t * t * 0.6;
        d += `M${f(x + r * (bx - 0.08))} ${f(y + r * (by + 0.12))}L${f(x + r * (bx - 0.02))} ${f(y + r * 0.5)}`;
      }
      return d;
    }
    case 'pin': return `M${f(x - r * 0.9)} ${f(y + r * 0.8)}V${f(y - r * 0.1)}L${f(x)} ${f(y - r)}L${f(x + r * 0.9)} ${f(y - r * 0.1)}V${f(y + r * 0.8)}Z`;
  }
  switch (kind) {
    case 'peak':
      return `M${f(x)} ${f(y - r)}L${f(x + r * 0.95)} ${f(y + r * 0.7)}L${f(x - r * 0.95)} ${f(y + r * 0.7)}Z`;
    case 'pass':
      return `M${f(x)} ${f(y - r)}L${f(x + r)} ${f(y)}L${f(x)} ${f(y + r)}L${f(x - r)} ${f(y)}Z`;
    case 'hut':
      return `M${f(x - r * 0.8)} ${f(y - r * 0.8)}h${f(r * 1.6)}v${f(r * 1.6)}h${f(-r * 1.6)}Z`;
    case 'viewpoint':
      return circle(r);
    case 'trailhead':
      return `M${f(x - r)} ${f(y)}h${f(2 * r)}M${f(x)} ${f(y - r)}v${f(2 * r)}`;
    case 'waypoint':
      return circle(r) + circle(r * 0.3);
    default:
      return '';
  }
}

export interface LandmarkDraw extends PlaceInput {
  /** the pen a label of this kind is drawn with */
  penFor: (kind: LabelKind) => Pen;
  fontFamily: string;
  fontKey: 'sans' | 'serif';
  trackingMm: number;
}

export function landmarkPrims(inp: LandmarkDraw): { prims: Prim[] } & Pick<LandmarkPlacement, 'entries' | 'pool' | 'open' | 'obstacles' | 'halos'> {
  const { labels, entries, pool, open, obstacles, halos } = placeLandmarks(inp);
  const prims: Prim[] = [];
  // markers are grouped by pen so each pen gets one path; labels carry their own pen
  const markers = labels.filter((l) => l.marker);
  const byPen = new Map<string, { pen: Pen; ds: string[] }>();
  for (const l of markers) {
    const pen = inp.penFor(l.kind);
    const g = byPen.get(pen.id) ?? { pen, ds: [] };
    g.ds.push(markerPath(l.kind as LandmarkKind, l.marker![0], l.marker![1], inp.markerR, inp.settings.overrides[l.id]?.icon ?? inp.settings.icons?.[l.kind as LandmarkKind]));
    byPen.set(pen.id, g);
  }
  for (const { pen, ds } of byPen.values())
    prims.push({ kind: 'path', mode: 'stroke', color: pen.color, pen: pen.id, widthMm: 0.35, round: true, d: ds.join('') });
  for (const l of labels) {
    const pen = inp.penFor(l.kind);
    prims.push({
      kind: 'text', text: l.text, x: l.x, y: l.y, anchor: l.anchor, sizeMm: inp.sizeMm,
      trackingMm: inp.trackingMm, fontFamily: inp.fontFamily, fontKey: inp.fontKey, color: pen.color, pen: pen.id,
      ref: l.id,
      ...(l.rotate ? { rotate: l.rotate } : {}),
    });
  }
  return { prims, entries, pool, open, obstacles, halos };
}
