/**
 * Putting the real size back into an SVG that another program re-saved. Adobe Illustrator (and some others) write the
 * page size as plain numbers counted at 72 per inch, but plotter software reads a plain number as a pixel, 96 per
 * inch, so the drawing comes out at 75%. This rewrites the size in millimetres and leaves the drawing untouched.
 */

export type FixResult =
  | { status: 'fixed'; svg: string; wMm: number; hMm: number; before: { w: number; h: number }; basis: 'poster' | 'points' }
  | { status: 'ok'; width: string; height: string }
  | { status: 'error'; message: string };

const MM_PER_IN = 25.4;
const UNITLESS = /^\s*(\d+(?:\.\d+)?|\.\d+)\s*(px)?\s*$/i;
/** How close the file's shape must be to the poster's for the poster's size to be used (1%). */
const SHAPE_TOLERANCE = 0.01;

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(["'])([^"']*)\\1`))?.[2];
const f = (n: number) => String(+n.toFixed(3));

/**
 * The SVG with its size written in mm. `page` is the open poster's size: when the file has the poster's shape, the
 * poster's exact size is used; otherwise a plain number is taken as a point (1/72 in), which is what re-saving wrote.
 */
export function fixSvgSize(text: string, page?: { wMm: number; hMm: number }): FixResult {
  const root = text.match(/<svg\b[^>]*>/i);
  if (!root) return { status: 'error', message: 'This does not look like an SVG file.' };
  const tag = root[0];
  const width = attr(tag, 'width');
  const height = attr(tag, 'height');
  const viewBox = attr(tag, 'viewBox')?.trim().split(/[\s,]+/).map(Number);
  const box = viewBox && viewBox.length === 4 && viewBox.every(Number.isFinite) && viewBox[2]! > 0 && viewBox[3]! > 0 ? viewBox : undefined;

  const plain = (v: string | undefined) => (v === undefined ? undefined : v.match(UNITLESS)?.[1]);
  const wPlain = plain(width);
  const hPlain = plain(height);
  // a size in real units (mm, cm, in, pt, pc) already prints right
  if (width !== undefined && height !== undefined && wPlain === undefined && hPlain === undefined && !/%/.test(width + height))
    return { status: 'ok', width, height };

  const w = wPlain !== undefined ? +wPlain : box?.[2];
  const h = hPlain !== undefined ? +hPlain : box?.[3];
  if (!w || !h) return { status: 'error', message: 'The file has no size to fix (no width and height, and no viewBox).' };

  const fitsPage = page && page.wMm > 0 && page.hMm > 0 && Math.abs(w / h / (page.wMm / page.hMm) - 1) <= SHAPE_TOLERANCE;
  const wMm = fitsPage ? page!.wMm : (w / 72) * MM_PER_IN;
  const hMm = fitsPage ? page!.hMm : (h / 72) * MM_PER_IN;

  // the new root tag: the size in mm, and a viewBox so the drawing scales to it (one is added when it was missing)
  let next = tag;
  const set = (name: string, value: string) => {
    const re = new RegExp(`(\\s${name}\\s*=\\s*)(["'])[^"']*\\2`);
    next = re.test(next) ? next.replace(re, `$1$2${value}$2`) : next.replace(/^<svg\b/i, `<svg ${name}="${value}"`);
  };
  set('width', `${f(wMm)}mm`);
  set('height', `${f(hMm)}mm`);
  if (!box) set('viewBox', `0 0 ${f(w)} ${f(h)}`);

  return { status: 'fixed', svg: text.slice(0, root.index!) + next + text.slice(root.index! + tag.length), wMm, hMm, before: { w, h }, basis: fitsPage ? 'poster' : 'points' };
}

/** A name for the fixed copy: `poster.svg` → `poster-fixed-size.svg`. */
export const fixedName = (name: string) => `${name.replace(/\.svg$/i, '') || 'drawing'}-fixed-size.svg`;
