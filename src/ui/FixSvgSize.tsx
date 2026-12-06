import { useRef, useState } from 'react';
import { fixedName, fixSvgSize } from '../export/fixSize';

const inches = (mm: number) => +(mm / 25.4).toFixed(2);

/**
 * Drop an SVG that went through Illustrator (or another program) and get it back with its real size, so the plotter
 * draws it full size instead of at 75%. The fixed copy downloads; the drawing in it is not changed.
 */
export function FixSvgSize({ page }: { page?: { wMm: number; hMm: number } }) {
  const [over, setOver] = useState(false);
  const [msg, setMsg] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const take = async (file?: File) => {
    if (!file) return;
    if (!/\.svg$/i.test(file.name) && file.type !== 'image/svg+xml') { setMsg(`${file.name} is not an SVG file.`); return; }
    const r = fixSvgSize(await file.text(), page);
    if (r.status === 'error') { setMsg(r.message); return; }
    if (r.status === 'ok') { setMsg(`${file.name} already says its size (${r.width} × ${r.height}), so it plots at that size. Nothing to fix.`); return; }
    const url = URL.createObjectURL(new Blob([r.svg], { type: 'image/svg+xml' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: fixedName(file.name) });
    a.click();
    URL.revokeObjectURL(url);
    const size = `${inches(r.wMm)} × ${inches(r.hMm)} in (${Math.round(r.wMm)} × ${Math.round(r.hMm)} mm)`;
    setMsg(r.basis === 'poster'
      ? `Saved ${fixedName(file.name)} at this poster's size, ${size}.`
      : `Saved ${fixedName(file.name)} at ${size}, reading its ${r.before.w} × ${r.before.h} as points (1/72 in), as Illustrator writes them. Its shape is not this poster's, so check that size is right.`);
  };

  return (
    <div className="fix-size">
      <div className={`drop small${over ? ' over' : ''}`} role="button" tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
        onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }}>
        Fix a re-saved SVG: drop it here, or click to choose
        <input ref={input} type="file" accept=".svg,image/svg+xml" hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <div className="hint" aria-live="polite">{msg || 'An SVG saved again in Illustrator plots at 75% of its size, because its size lost its units. This writes the size back in mm (the drawing is not changed) and downloads the fixed copy.'}</div>
    </div>
  );
}
