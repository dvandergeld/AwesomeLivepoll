// Voorbeeldresultaten voor de preview in de editor.
const WORDS = ['inspiratie', 'samen', 'energie', 'innovatie', 'focus', 'plezier', 'groei', 'creatief', 'leren', 'verbinding',
  'nieuwsgierig', 'teamwork', 'durf', 'vertrouwen', 'ambitie', 'rust', 'koffie', 'ideeën'];
const OPEN = ['Meer tijd voor vragen uit de zaal zou fijn zijn!', 'Heel inspirerend, vooral het tweede deel.',
  'Kunnen we de slides achteraf ontvangen?', 'Graag meer praktijkvoorbeelden.', 'Top georganiseerd 👏', 'Wat is de volgende stap?'];

export function sampleResults(slide) {
  const d = slide.data;
  switch (slide.type) {
    case 'multiple_choice': {
      const base = [42, 27, 18, 33, 12, 22, 9, 15, 6, 11, 4, 8];
      const counts = Object.fromEntries(d.options.map((o, i) => [o.id, base[i % base.length]]));
      return { type: slide.type, total: Object.values(counts).reduce((a, b) => a + b, 0), counts };
    }
    case 'wordcloud':
      return { type: slide.type, total: 64, words: WORDS.map((w, i) => ({ word: w, count: Math.max(1, Math.round(24 / (i * 0.6 + 1))) })) };
    case 'open':
      return { type: slide.type, total: OPEN.length, pending: 0, items: OPEN.map((text, i) => ({ id: i + 1, text, status: 'approved', at: i })) };
    case 'scale': {
      const stats = {};
      d.statements.forEach((s, i) => {
        const steps = d.max - d.min + 1;
        const dist = Array.from({ length: steps }, (_, k) => Math.round(10 * Math.exp(-((k - (steps * (0.45 + 0.2 * ((i % 3) - 1)))) ** 2) / 4)));
        const count = dist.reduce((a, b) => a + b, 0) || 1;
        const sum = dist.reduce((a, b, k) => a + b * (d.min + k), 0);
        stats[s.id] = { dist, count, sum, avg: sum / count };
      });
      return { type: slide.type, total: 40, stats };
    }
    default: return null;
  }
}
