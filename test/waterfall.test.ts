import { describe, expect, it } from 'vitest';
import { streamExits, waterfalls } from '../src/doodles/waterfall';
import { defaultDoodles, normalizeDoodles } from '../src/doodles/types';
import { buildRelief, defaultRelief } from '../src/relief/relief';
import { floorZ } from '../src/relief/base';
import { buildScene, viewBBox } from '../src/scene/buildScene';
import { defaultProject, type Project } from '../src/scene/project';
import { latToPx, loadTerrain, lonToPx, TILE } from '../src/topo/terrain';
import { fitBBox } from '../src/geo/project';
import { sampleTrack } from '../src/sample';
import type { WaterLine } from '../src/features/types';
import type { PathPrim } from '../src/scene/types';

// a cone of terrain with its top in the middle of the view, so every stream runs downhill to the edges
const base = { ...defaultProject(), points: sampleTrack() };
const box = viewBBox(base)!;
const midLat = (box.minLat + box.maxLat) / 2;
const midLon = (box.minLon + box.maxLon) / 2;
const cone = async (z: number, tx: number, ty: number) => {
  const cx = lonToPx(midLon, z);
  const cy = latToPx(midLat, z);
  const out = new Float32Array(TILE * TILE);
  const slope = 2000 / (2 ** z * TILE * 0.0008);
  for (let r = 0; r < TILE; r++) for (let c = 0; c < TILE; c++) out[r * TILE + c] = Math.max(0, 2000 - slope * Math.hypot(tx * TILE + c - cx, ty * TILE + r - cy));
  return out;
};
/** a stream from the middle straight out past one side (south = the bottom of the map) */
const stream = (id: string, to: 'south' | 'north', reverse = false): WaterLine => {
  const end = to === 'south' ? box.minLat - 0.3 : box.maxLat + 0.3;
  const coords = Array.from({ length: 400 }, (_, i): [number, number] => [midLat + ((end - midLat) * i) / 399, midLon + 0.001]);
  return { id, kind: 'river', name: id, coords: reverse ? coords.reverse() : coords };
};
const frame = { x: 30, y: 30, w: 400, h: 500 };
/** terrain for well beyond the view, so the frame's edges have real ground under them */
const wide = { minLat: box.minLat - 0.2, maxLat: box.maxLat + 0.2, minLon: box.minLon - 0.2, maxLon: box.maxLon + 0.2 };

describe('where streams leave the map', () => {
  it('seen from the south, a stream running off the south side is a waterfall, one running off the north is not', async () => {
    const terrain = await loadTerrain(wide, cone);
    const fit = fitBBox(box, frame);
    const r = buildRelief(terrain, fit, frame, { ...defaultRelief(), enabled: true, turn: 0, tilt: 55 });
    const exits = streamExits(r, { turn: 0, tilt: 55 }, [stream('s', 'south'), stream('n', 'north')], fit, frame);
    expect(exits).toHaveLength(1);
    expect(exits[0]!.y).toBeCloseTo(frame.y + frame.h, 3);
    // the way the line is drawn does not matter: the ground says which way it flows
    expect(streamExits(r, { turn: 0, tilt: 55 }, [stream('s', 'south', true)], fit, frame)).toHaveLength(1);
    // turned round, the north side is the front
    const r2 = buildRelief(terrain, fit, frame, { ...defaultRelief(), enabled: true, turn: 180, tilt: 55 });
    const back = streamExits(r2, { turn: 180, tilt: 55 }, [stream('s', 'south'), stream('n', 'north')], fit, frame);
    expect(back).toHaveLength(1);
    expect(back[0]!.y).toBeCloseTo(frame.y, 3);
    // seen from straight above there is no side to fall down
    expect(streamExits(r, { turn: 0, tilt: 0 }, [stream('s', 'south')], fit, frame)).toHaveLength(0);
  });
  it('a waterfall falls from the edge to the floor: strands top to bottom, a splash at the foot', async () => {
    const terrain = await loadTerrain(wide, cone);
    const fit = fitBBox(box, frame);
    const r = buildRelief(terrain, fit, frame, { ...defaultRelief(), enabled: true, turn: 0, tilt: 55 });
    const exits = streamExits(r, { turn: 0, tilt: 55 }, [stream('s', 'south')], fit, frame);
    const [fall] = waterfalls(r, exits, floorZ(r, 12), 2);
    expect(fall!.lines).toHaveLength(4 + 4);
    const [top, foot] = fall!.cutter;
    expect(foot![1]).toBeGreaterThan(top![1]); // falls down the page
    for (const strand of fall!.lines.slice(0, 4)) expect(strand.at(-1)![1]).toBeCloseTo(foot![1], 0);
  });
});

describe('waterfalls on the poster', () => {
  const make = (fn?: (p: Project) => void) => {
    const p: Project = { ...base, relief: { ...base.relief, enabled: true, tilt: 55, turn: 0, style: 'rows', base: { ...base.relief.base, enabled: true } }, doodles: { ...base.doodles, enabled: true, waterfalls: true, kinds: { ...base.doodles.kinds, sun: false } } };
    fn?.(p);
    return p;
  };
  const osm = { landmarks: [], water: [stream('s', 'south')], covers: box };
  const water = (s: ReturnType<typeof buildScene>) => s.prims.filter((x): x is PathPrim => x.kind === 'path' && x.part === 'water');
  it('adds the falling water in the water pen, and only when asked', async () => {
    const terrain = await loadTerrain(wide, cone);
    const on = water(buildScene(make(), terrain, osm));
    const off = water(buildScene(make((p) => { p.doodles.waterfalls = false; }), terrain, osm));
    expect(on.length).toBe(off.length + 1);
    expect(on.at(-1)!.pen).toBe(off[0]!.pen);
    const flat = water(buildScene(make((p) => { p.relief.enabled = false; }), terrain, osm));
    expect(flat.length).toBe(off.length);
  });
  it('off by default, and old projects open with it off', () => {
    expect(defaultDoodles().waterfalls).toBe(false);
    expect(normalizeDoodles({ enabled: true }).waterfalls).toBe(false);
    expect(normalizeDoodles({ waterfalls: true }).waterfalls).toBe(true);
  });
});
