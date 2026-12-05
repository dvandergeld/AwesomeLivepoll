import { useState } from 'react';
import { Copy, Trash2, Plus } from 'lucide-react';
import { useT } from '../../lib/i18n.jsx';
import { useApp } from '../../lib/app.jsx';
import { SLIDE_META, TYPE_ORDER } from '../../lib/slideMeta.js';
import { Stage, SlideView } from '../stage/Stage.jsx';
import { Menu } from '../ui.jsx';

export function AddSlideMenu({ onAdd, compact }) {
  const { t } = useT();
  return (
    <Menu align="left" trigger={({ toggle, open }) => (
      <button type="button" className={`btn btn-primary ${compact ? 'btn-sm' : 'add-slide-btn'}`} onClick={toggle} aria-expanded={open}>
        <Plus size={18} /><span>{t('editor.newSlide')}</span>
      </button>
    )}>
      <div className="type-grid">
        {TYPE_ORDER.map((type) => {
          const M = SLIDE_META[type];
          return (
            <button key={type} type="button" className="type-tile" onClick={() => onAdd(type)}>
              <span className="type-icon" style={{ '--tc': M.color }}><M.icon size={20} /></span>
              <span className="type-name">{t(`types.${type}`)}</span>
              <span className="type-desc">{t(`types.${type}_desc`)}</span>
            </button>
          );
        })}
      </div>
    </Menu>
  );
}

export default function SlideList({ slides, selectedId, onSelect, onReorder, onDuplicate, onDelete, presentation, theme }) {
  const { settings } = useApp();
  const { t } = useT();
  const [dragId, setDragId] = useState(null);
  const [overIndex, setOverIndex] = useState(null);

  function drop(e) {
    e.preventDefault();
    if (dragId == null || overIndex == null) return reset();
    const ids = slides.map((s) => s.id);
    const from = ids.indexOf(dragId);
    ids.splice(from, 1);
    ids.splice(overIndex > from ? overIndex - 1 : overIndex, 0, dragId);
    onReorder(ids);
    reset();
  }
  const reset = () => { setDragId(null); setOverIndex(null); };

  function onKey(e, i) {
    if (e.key === 'ArrowDown' && i < slides.length - 1) { e.preventDefault(); onSelect(slides[i + 1].id); e.currentTarget.nextElementSibling?.focus(); }
    if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); onSelect(slides[i - 1].id); e.currentTarget.previousElementSibling?.focus(); }
  }

  return (
    <ol className="slide-list" onDragOver={(e) => e.preventDefault()} onDrop={drop} aria-label={t('editor.slides')}>
      {slides.map((s, i) => {
        const M = SLIDE_META[s.type];
        return (
          <li key={s.id}
            className={`slide-item ${s.id === selectedId ? 'selected' : ''} ${dragId === s.id ? 'dragging' : ''} ${overIndex === i ? 'drop-before' : ''} ${overIndex === slides.length && i === slides.length - 1 ? 'drop-after' : ''}`}
            draggable tabIndex={0}
            onClick={() => onSelect(s.id)} onKeyDown={(e) => onKey(e, i)}
            onDragStart={(e) => { setDragId(s.id); e.dataTransfer.effectAllowed = 'move'; }}
            onDragOver={(e) => { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setOverIndex(e.clientY < r.top + r.height / 2 ? i : i + 1); }}
            onDragEnd={reset}
          >
            <span className="slide-num">{i + 1}</span>
            <div className="slide-thumb">
              <Stage theme={theme}><SlideView slide={s} theme={theme} presentation={presentation} publicUrl={settings?.publicUrl} preview /></Stage>
              <span className="slide-type-badge" style={{ '--tc': M.color }} title={t(`types.${s.type}`)}><M.icon size={12} /></span>
            </div>
            <div className="slide-actions">
              <button type="button" title={t('common.duplicate')} aria-label={t('common.duplicate')} onClick={(e) => { e.stopPropagation(); onDuplicate(s); }}><Copy size={14} /></button>
              <button type="button" title={t('common.delete')} aria-label={t('common.delete')} onClick={(e) => { e.stopPropagation(); onDelete(s); }} disabled={slides.length <= 1}><Trash2 size={14} /></button>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
