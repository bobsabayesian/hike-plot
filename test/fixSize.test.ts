import { describe, expect, it } from 'vitest';
import { fixedName, fixSvgSize } from '../src/export/fixSize';

// the top of a poster that Illustrator re-saved: 22.5 × 28.75 in written as points with no units
const resaved = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1620" height="2070" viewBox="0 0 1620 2070">
  <g id="Pen_1" data-name="Pen 1"><path d="M10 10 L20 20" stroke="#000"/></g>
</svg>`;
const poster = { wMm: 22.5 * 25.4, hMm: 28.75 * 25.4 };

describe('fixing a re-saved SVG', () => {
  it("with this poster open, gives it the poster's exact size in mm and changes nothing else", () => {
    const r = fixSvgSize(resaved, poster);
    if (r.status !== 'fixed') throw new Error(r.status);
    expect(r.basis).toBe('poster');
    expect(r.svg).toContain('width="571.5mm" height="730.25mm" viewBox="0 0 1620 2070"');
    expect(r.svg.replace(/width="[^"]*" height="[^"]*"/, '')).toBe(resaved.replace(/width="[^"]*" height="[^"]*"/, ''));
  });
  it('with no poster (or a poster of another shape), reads the numbers as points, 72 to the inch', () => {
    for (const page of [undefined, { wMm: 300, hMm: 300 }]) {
      const r = fixSvgSize(resaved, page);
      if (r.status !== 'fixed') throw new Error(r.status);
      expect(r.basis).toBe('points');
      expect(r.wMm).toBeCloseTo(571.5, 6);
      expect(r.hMm).toBeCloseTo(730.25, 6);
    }
  });
  it('a size given in px is fixed too', () => {
    const r = fixSvgSize('<svg width="720px" height="360px" viewBox="0 0 720 360"></svg>');
    expect(r).toMatchObject({ status: 'fixed', wMm: 254, hMm: 127 });
  });
  it('a file without a size takes it from the viewBox; one without a viewBox gets one, so the drawing scales', () => {
    expect(fixSvgSize("<svg viewBox='0 0 144 72'></svg>")).toMatchObject({ status: 'fixed', wMm: 50.8, hMm: 25.4 });
    const r = fixSvgSize('<svg width="144" height="72"><g/></svg>');
    if (r.status !== 'fixed') throw new Error(r.status);
    expect(r.svg).toMatch(/^<svg viewBox="0 0 144 72" width="50.8mm" height="25.4mm"><g\/><\/svg>$/);
  });
  it("leaves alone a file that already says its size (like the app's own export)", () => {
    expect(fixSvgSize('<svg width="571.5mm" height="730.25mm" viewBox="0 0 571.5 730.25"/>')).toEqual({ status: 'ok', width: '571.5mm', height: '730.25mm' });
    expect(fixSvgSize('<svg width="22.5in" height="28.75in"/>')).toMatchObject({ status: 'ok' });
  });
  it('says so when it is not an SVG, or there is nothing to go on', () => {
    expect(fixSvgSize('hello')).toMatchObject({ status: 'error' });
    expect(fixSvgSize('<svg><g/></svg>')).toMatchObject({ status: 'error' });
  });
  it('names the copy after the file', () => {
    expect(fixedName('hike-poster-6.svg')).toBe('hike-poster-6-fixed-size.svg');
    expect(fixedName('Poster.SVG')).toBe('Poster-fixed-size.svg');
  });
});
