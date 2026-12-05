import { Quote } from 'lucide-react';

const sizeFor = (text, base) => (text.length < 40 ? base : text.length < 100 ? base * 0.8 : text.length < 200 ? base * 0.66 : base * 0.55);

const Who = ({ item, show }) => (show && item.name ? <span className="ow-name">{item.name}</span> : null);

export default function OpenWall({ items = [], mode = 'cards', spotlightId, t, showNames = false }) {
  if (!items.length) return <div className="ow-empty">{t('stage.noApproved')}</div>;
  if (mode === 'spotlight') {
    const idx = Math.max(0, items.findIndex((i) => i.id === spotlightId));
    const item = items.find((i) => i.id === spotlightId) || items[items.length - 1];
    return (
      <div className="ow-spotlight" key={item.id}>
        <Quote className="ow-quote-icon" size={72} />
        <p style={{ fontSize: sizeFor(item.text, 64) }}>{item.text}</p>
        {showNames && item.name && <span className="ow-name big">— {item.name}</span>}
        <span className="ow-counter">{spotlightId ? idx + 1 : items.length} / {items.length}</span>
      </div>
    );
  }
  if (mode === 'list') {
    const latest = [...items].reverse().slice(0, 7);
    return (
      <ul className="ow-list">
        {latest.map((i) => <li key={i.id} style={{ fontSize: sizeFor(i.text, 34) }}>{i.text}<Who item={i} show={showNames} /></li>)}
      </ul>
    );
  }
  const latest = items.slice(-15);
  // Eén lettergrootte voor alle kaartjes (op basis van het langste antwoord): rustiger beeld.
  const longest = latest.reduce((a, i) => (i.text.length > a.length ? i.text : a), '');
  const cardSize = sizeFor(longest, latest.length > 8 ? 26 : latest.length > 4 ? 36 : 44);
  return (
    <div className={`ow-cards n${Math.min(latest.length, 15)}`}>
      {latest.map((i, k) => (
        <div key={i.id} className="ow-card" style={{ fontSize: cardSize, '--k': k }}>
          {i.text}
          <Who item={i} show={showNames} />
        </div>
      ))}
    </div>
  );
}
