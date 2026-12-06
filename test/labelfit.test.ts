import { describe, expect, it } from 'vitest';
import { textToStrokes } from '../src/export/strokefont';
import { prepareScene, type FontSet } from '../src/export/outlines';
import { textWidthMm } from '../src/features/measure';
import { buildScene, viewBBox } from '../src/scene/buildScene';
import { defaultProject } from '../src/scene/project';
import { latToPx, loadTerrain, lonToPx, TILE } from '../src/topo/terrain';
import { sampleTrack } from '../src/sample';
import type { PathPrim, TextPrim } from '../src/scene/types';

const PT = 25.4 / 72;
const label = (text: string, fontKey: 'sans' | 'serif', anchor: TextPrim['anchor'] = 'start'): TextPrim => ({
  kind: 'text', text, x: 100, y: 50, anchor, sizeMm: 11 * PT, trackingMm: 11 * PT * 0.05, fontFamily: '', fontKey, color: '#000',
});
const xs = (d: string) => [...d.matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)].map((m) => +m[1]!);
const ys = (d: string) => [...d.matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)].map((m) => +m[2]!);
/** the width the layout made room for: the filled letters' advances and the spacing between them */
const room = (t: TextPrim) => textWidthMm(t.text, t.sizeMm, t.fontKey, t.trackingMm) - t.trackingMm;

describe('pen letters fit the room the layout gave them', () => {
  it('without a limit the pen letters run wider than the filled ones (the old problem)', () => {
    const t = label('Sunrise Cuddles', 'serif');
    const d = textToStrokes(t)!;
    expect(Math.max(...xs(d)) - t.x).toBeGreaterThan(room(t) + 1);
  });
  for (const font of ['sans', 'serif'] as const) {
    for (const text of ['Start', 'Mount Massive', 'Sunrise Cuddles']) {
      it(`${font} "${text}" stays inside its box, whichever way it is anchored`, () => {
        for (const anchor of ['start', 'middle', 'end'] as const) {
          const t = label(text, font, anchor);
          const d = textToStrokes(t, font, room(t))!;
          const left = anchor === 'start' ? t.x : anchor === 'middle' ? t.x - room(t) / 2 : t.x - room(t);
          expect(Math.min(...xs(d))).toBeGreaterThanOrEqual(left - 1e-6);
          expect(Math.max(...xs(d))).toBeLessThanOrEqual(left + room(t) + 1e-6);
        }
      });
    }
  }
  it('text that already fits is left exactly as it was', () => {
    const t = label('Finish', 'sans');
    expect(textToStrokes(t, 'sans', 1000)).toBe(textToStrokes(t));
  });
  it('a justified title (its own width) is not squeezed', () => {
    const t = { ...label('MOUNT MASSIVE', 'sans'), fitWidthMm: 200 };
    expect(textToStrokes(t, 'sans', 10)).toBe(textToStrokes(t));
  });
  it('the plotter export draws small text inside the same box as the design', () => {
    const fake = { unitsPerEm: 1000, charToGlyph: () => ({ advanceWidth: 500, getPath: () => ({ toPathData: () => 'M0 0L1 1', commands: [] }) }) };
    const t = label('Sunrise Cuddles', 'serif');
    const scene = { widthMm: 300, heightMm: 300, paper: '#fff', prims: [t] };
    const out = prepareScene(scene, 'plotter', { sans: fake, serif: fake } as unknown as FontSet, { plotterText: 'auto' });
    const d = (out.prims[0] as PathPrim).d;
    expect(Math.max(...xs(d))).toBeLessThanOrEqual(t.x + room(t) + 1e-6);
    // and as tall as before: the letters are only as much smaller as they had to be
    expect(Math.max(...ys(d)) - Math.min(...ys(d))).toBeGreaterThan(t.sizeMm * 0.5);
  });
});

// a cone of terrain, with a stream running straight through the middle of the view
const cone = async (z: number, tx: number, ty: number) => {
  const cx = lonToPx(-121.7, z);
  const cy = latToPx(46.82, z);
  const out = new Float32Array(TILE * TILE);
  const slope = 2000 / (2 ** z * TILE * 0.0008);
  for (let r = 0; r < TILE; r++) for (let c = 0; c < TILE; c++) out[r * TILE + c] = Math.max(0, 2000 - slope * Math.hypot(tx * TILE + c - cx, ty * TILE + r - cy));
  return out;
};

describe('water is cut around labels', () => {
  it('a stream under a label with a clear zone gets a gap there; without the zone it does not', async () => {
    const base = { ...defaultProject(), points: sampleTrack() };
    const b = viewBBox(base)!;
    const midLat = (b.minLat + b.maxLat) / 2;
    const midLon = (b.minLon + b.maxLon) / 2;
    const stream = { id: 'w1', kind: 'river' as const, name: 'Creek', coords: Array.from({ length: 41 }, (_, i): [number, number] => [midLat, b.minLon + ((b.maxLon - b.minLon) * i) / 40]) };
    const osm = { landmarks: [], water: [stream], covers: b };
    const terrain = await loadTerrain(b, cone);
    const pieces = (clearMm: number) => {
      const p = { ...base, customLandmarks: [{ id: 'custom-1', name: 'Camp', at: 'latlon' as const, lat: midLat, lon: midLon }] };
      p.features = { ...p.features, overrides: { 'custom-1': { clearMm, side: 'above' as const } } };
      const water = buildScene(p, terrain, osm).prims.filter((x): x is PathPrim => x.kind === 'path' && x.part === 'water');
      return water.reduce((n, x) => n + (x.d.match(/M/g)?.length ?? 0), 0);
    };
    expect(pieces(0)).toBe(1);
    expect(pieces(2)).toBeGreaterThan(1);
  });
});
