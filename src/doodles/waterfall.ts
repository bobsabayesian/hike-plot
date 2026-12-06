import { clipPolyline, type Rect, type XY } from '../geo/clip';
import type { Fit } from '../geo/project';
import type { WaterLine } from '../features/types';
import type { Relief } from '../relief/relief';

/**
 * Waterfalls in 3D: where a stream runs off a side of the map that faces the viewer, flowing downhill as it reaches
 * the edge, it pours down to the floor (the base's wall, or the empty paper below the edge) as a few wavy strands,
 * with a splash at the bottom.
 */
export interface Fall {
  /** the strands and the splash, page mm */
  lines: XY[][];
  /** the middle of the fall on the page, top to bottom, and how far either side of it other lines are cut */
  cutter: XY[];
  cutR: number;
}

/** A side must turn at least this much toward the viewer (the same as a base wall). */
const MIN_FACING = 0.03;
/** An end this close to the frame's edge (mm) is where the stream leaves the map. */
const EDGE_EPS = 0.05;
/** How far in (mm) the stream is looked at to see which way it flows. */
const LOOK_IN_MM = 3;
/** The ground must drop at least this much (m) toward the edge for the water to be flowing out. */
const MIN_DROP_M = 0.5;
const STRANDS = 4;

interface Exit { x: number; y: number; tx: number; ty: number }

/** Where streams leave the map over a side facing the viewer, flowing out. */
export function streamExits(r: Relief, view: { turn: number; tilt: number }, water: WaterLine[], fit: Pick<Fit, 'toMm'>, frame: Rect): Exit[] {
  const yaw = (view.turn * Math.PI) / 180;
  const st = Math.sin((Math.min(89, Math.max(0, view.tilt)) * Math.PI) / 180);
  if (st < 0.05) return [];
  const facing = (nx: number, ny: number) => st * (Math.sin(yaw) * nx + Math.cos(yaw) * ny) >= MIN_FACING;
  const x1 = frame.x + frame.w;
  const y1 = frame.y + frame.h;
  const edgeAt = ([x, y]: XY): { nx: number; ny: number } | undefined =>
    Math.abs(y - y1) < EDGE_EPS ? { nx: 0, ny: 1 } : Math.abs(y - frame.y) < EDGE_EPS ? { nx: 0, ny: -1 }
      : Math.abs(x - frame.x) < EDGE_EPS ? { nx: -1, ny: 0 } : Math.abs(x - x1) < EDGE_EPS ? { nx: 1, ny: 0 } : undefined;
  const ground = (x: number, y: number) => r.surface.sample(x, y);
  /** the point `d` mm along the line from its end at index 0 */
  const along = (line: XY[], d: number): XY => {
    let left = d;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!, b = line[i]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l >= left) return [a[0] + ((b[0] - a[0]) * left) / l, a[1] + ((b[1] - a[1]) * left) / l];
      left -= l;
    }
    return line[line.length - 1]!;
  };

  const out: Exit[] = [];
  for (const w of water) {
    if (w.kind !== 'river') continue;
    for (const piece of clipPolyline(w.coords.map(([la, lo]) => fit.toMm(la, lo)), frame)) {
      if (piece.length < 2) continue;
      for (const line of [piece, [...piece].reverse()]) {
        const end = line[0]!;
        const edge = edgeAt(end);
        if (!edge || !facing(edge.nx, edge.ny)) continue;
        const inner = along(line, LOOK_IN_MM);
        if (ground(end[0], end[1]) > ground(inner[0], inner[1]) - MIN_DROP_M) continue; // flowing in, or flat
        if (out.some((e) => Math.hypot(e.x - end[0], e.y - end[1]) < 1.5)) continue; // the same stream, cut into pieces
        out.push({ x: end[0], y: end[1], tx: edge.ny !== 0 ? 1 : 0, ty: edge.nx !== 0 ? 1 : 0 });
      }
    }
  }
  return out;
}

/** The waterfalls, `widthMm` wide on the page, falling from the ground at each exit to `floorZ` (relief height units). */
export function waterfalls(r: Relief, exits: Exit[], floorZ: number, widthMm: number): Fall[] {
  const { camera } = r;
  const P = (x: number, y: number, z: number) => camera.project(x, y, z);
  const out: Fall[] = [];
  for (const [n, e] of exits.entries()) {
    const top = r.heightMm(r.surface.sample(e.x, e.y));
    if (top - floorZ < 1) continue; // nowhere to fall
    // the width across, on the flat map, so that it comes out about widthMm on the page
    const w = widthMm / Math.max(0.05, camera.scale);
    const steps = Math.max(10, Math.ceil((top - floorZ) / 0.6));
    const lines: XY[][] = [];
    for (let s = 0; s < STRANDS; s++) {
      const off = (s / (STRANDS - 1) - 0.5) * w;
      // nearly the same wave for every strand, so they run side by side instead of twisting round each other
      const phase = n * 1.7 + s * 0.5;
      const strand: XY[] = [];
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        // the strands sway gently, and spread a little as they fall
        const o = off * (0.8 + 0.4 * t) + Math.sin(phase + k * 0.35) * w * 0.05;
        strand.push(P(e.x + e.tx * o, e.y + e.ty * o, top + (floorZ - top) * t));
      }
      lines.push(strand);
    }
    // the splash: a curl out to each side at the foot, and a smaller one in the middle
    const foot = P(e.x, e.y, floorZ);
    const W = widthMm;
    const curl = (from: number, to: number, lift: number): XY[] => Array.from({ length: 7 }, (_, i) => {
      const t = i / 6;
      return [foot[0] + from + (to - from) * t, foot[1] - Math.sin(Math.PI * t) * lift];
    });
    lines.push(curl(-0.45 * W, -1.5 * W, 0.6 * W), curl(0.45 * W, 1.5 * W, 0.6 * W), curl(-0.9 * W, -2.1 * W, 0.3 * W), curl(0.9 * W, 2.1 * W, 0.3 * W));
    out.push({ lines, cutter: [P(e.x, e.y, top), foot], cutR: W / 2 + 0.4 });
  }
  return out;
}
