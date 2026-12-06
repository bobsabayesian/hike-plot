import { describe, expect, it } from 'vitest';
import { buildScene, viewBBox } from '../src/scene/buildScene';
import { defaultProject } from '../src/scene/project';
import { prepareScene, type FontSet } from '../src/export/outlines';
import { defaultFeatures } from '../src/features/types';
import { fromFile, toFile } from '../src/projectFile';
import { sampleTrack } from '../src/sample';
import type { PathPrim } from '../src/scene/types';

const fake = { unitsPerEm: 1000, charToGlyph: () => ({ advanceWidth: 500, getPath: () => ({ toPathData: () => 'M0 0L1 1', commands: [] }) }) };
const fonts = { sans: fake, serif: fake } as unknown as FontSet;

const setup = (passes?: number) => {
  const p = { ...defaultProject(), points: sampleTrack() };
  p.terrain.enabled = false;
  if (passes !== undefined) p.features = { ...p.features, waterPasses: passes };
  const b = viewBBox(p)!;
  const mid = (b.minLat + b.maxLat) / 2;
  const stream = { id: 'w1', kind: 'river' as const, name: 'Creek', coords: Array.from({ length: 21 }, (_, i): [number, number] => [mid, b.minLon + ((b.maxLon - b.minLon) * i) / 20]) };
  const scene = buildScene(p, undefined, { landmarks: [], water: [stream], covers: b });
  const plotted = prepareScene(scene, 'plotter', fonts, { pens: p.pens }).prims.filter((x): x is PathPrim => x.kind === 'path' && x.part === 'water');
  return { p, plotted };
};

describe('water passes', () => {
  it('1 by default: one line at the water weight, as before', () => {
    expect(defaultFeatures().waterPasses).toBe(1);
    expect(setup().plotted).toHaveLength(1);
  });
  for (const n of [2, 3, 4]) {
    it(`${n} passes plot exactly ${n} lines side by side, whatever the pen`, () => {
      const { plotted } = setup(n);
      expect(plotted).toHaveLength(n);
      expect(new Set(plotted.map((x) => x.d)).size).toBe(n);
    });
  }
  it('old projects open with 1 pass', () => {
    const file = JSON.parse(JSON.stringify(toFile(defaultProject())));
    delete file.project.features.waterPasses;
    expect(fromFile(file).features.waterPasses).toBe(1);
  });
});
