import { useEffect, useMemo, useState } from 'react';
import { chartColor } from '../../lib/theme.js';

let ctx = null;
function measure(text, size, font) {
  ctx ||= document.createElement('canvas').getContext('2d');
  ctx.font = `700 ${size}px ${font}`;
  return ctx.measureText(text).width;
}

const key = (w) => w.toLocaleLowerCase();

/**
 * Deterministische word-cloud layout: grootste woorden in het midden, overige via een
 * elliptische Archimedes-spiraal geplaatst zonder overlap.
 */
function layout(words, width, height, font) {
  if (!words.length) return [];
  const counts = words.map((w) => w.count);
  const maxC = Math.max(...counts), minC = Math.min(...counts);
  const n = words.length;
  let maxSize = n < 6 ? 150 : n < 15 ? 120 : n < 40 ? 96 : 76;
  const minSize = n < 40 ? 30 : 22;
  for (let attempt = 0; attempt < 6; attempt++) {
    const placed = [];
    const rects = [];
    let failed = 0;
    for (const w of words) {
      const ratio = maxC === minC ? 1 : (w.count - minC) / (maxC - minC);
      const size = Math.round(minSize + (maxSize - minSize) * Math.sqrt(ratio));
      const bw = measure(w.word, size, font) + 18;
      const bh = size * 1.12 + 6;
      let ok = false;
      for (let t = 0; t < 1200; t += 0.35) {
        const r = 3.2 * t;
        const x = width / 2 + r * Math.cos(t) * 1.6 - bw / 2;
        const y = height / 2 + r * Math.sin(t) * 0.9 - bh / 2;
        if (x < 0 || y < 0 || x + bw > width || y + bh > height) { if (r > width) break; continue; }
        if (rects.some((q) => x < q.x + q.w && x + bw > q.x && y < q.y + q.h && y + bh > q.y)) continue;
        rects.push({ x, y, w: bw, h: bh });
        placed.push({ ...w, size, x: x + 9, y: y + 3 });
        ok = true;
        break;
      }
      if (!ok) failed++;
    }
    if (failed === 0 || attempt === 5) return placed;
    maxSize *= 0.85;
  }
  return [];
}

export default function WordCloud({ words = [], theme, width = 1480, height = 560 }) {
  const [fontsReady, setFontsReady] = useState(false);
  useEffect(() => { document.fonts?.ready.then(() => setFontsReady(true)); }, []);
  const resolvedFont = useMemo(() => {
    const map = { inter: "'Inter Variable'", grotesk: "'Space Grotesk Variable'", serif: "'Fraunces Variable'", rounded: "'Nunito Variable'" };
    return `${map[theme?.font] || "'Inter Variable'"}, sans-serif`;
  }, [theme?.font]);
  const sig = words.map((w) => `${w.word}:${w.count}`).join('|');
  const placed = useMemo(() => layout(words, width, height, resolvedFont), [sig, width, height, resolvedFont, fontsReady]); // eslint-disable-line
  return (
    <div className="wc" style={{ width, height, fontFamily: resolvedFont }}>
      {placed.map((w, i) => (
        <span key={key(w.word)} className="wc-word"
          style={{ transform: `translate(${w.x}px, ${w.y}px)`, fontSize: w.size, color: chartColor(theme, i) }}>
          {w.word}
        </span>
      ))}
    </div>
  );
}
