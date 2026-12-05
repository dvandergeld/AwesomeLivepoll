import { useState } from 'react';
import { Check, EyeOff, Sparkles, Undo2, CheckCheck, LayoutGrid, List } from 'lucide-react';
import { Toggle } from '../ui.jsx';
import { useT } from '../../lib/i18n.jsx';
import { Segmented } from '../ui.jsx';

export default function Moderation({ slide, results, state, emit }) {
  const { t, lang } = useT();
  const [tab, setTab] = useState('pending');
  const items = results?.items || [];
  const by = (s) => items.filter((i) => i.status === s);
  const counts = { pending: by('pending').length, approved: by('approved').length, hidden: by('hidden').length };
  const list = by(tab).slice().reverse();
  const mode = state.openDisplay || slide.data.display;

  return (
    <div className="moderation">
      <div className="mod-display">
        <span className="small muted">{t('present.displayAs')}</span>
        <Segmented size="sm" value={mode} onChange={(m) => emit('open:display', { mode: m })} options={[
          { value: 'cards', icon: LayoutGrid, label: t('editor.dispCards') },
          { value: 'spotlight', icon: Sparkles, label: t('editor.dispSpotlight') },
          { value: 'list', icon: List, label: t('editor.dispList') },
        ]} />
      </div>
      {slide.data.askName && slide.data.askName !== 'off' && (
        <Toggle label={t('present.showNames')} checked={(state.showNames ?? slide.data.showNames) !== false}
          onChange={(visible) => emit('open:names', { visible })} />
      )}
      <div className="mod-tabs" role="tablist">
        {['pending', 'approved', 'hidden'].map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
            {t(`present.tab_${k}`)} <span className="badge">{counts[k]}</span>
          </button>
        ))}
      </div>
      {tab === 'pending' && counts.pending > 1 && (
        <button type="button" className="btn btn-soft btn-sm mod-all" onClick={() => emit('open:approveAll')}><CheckCheck size={16} />{t('present.approveAll')}</button>
      )}
      <ul className="mod-list">
        {list.length === 0 && <li className="mod-empty">{t(`present.empty_${tab}`)}</li>}
        {list.map((i) => (
          <li key={i.id} className={`mod-item ${state.spotlightId === i.id ? 'spot' : ''}`}>
            <p>{i.text}</p>
            {i.name && <span className="mod-name">— {i.name}</span>}
            <div className="mod-actions">
              <span className="mod-time">{new Date(i.at).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}</span>
              {i.status !== 'approved' && (
                <button type="button" className="mod-btn ok" onClick={() => emit('open:status', { id: i.id, status: 'approved' })} title={t('present.approve')}><Check size={16} />{t('present.approve')}</button>
              )}
              {i.status !== 'hidden' && (
                <button type="button" className="mod-btn" onClick={() => emit('open:status', { id: i.id, status: 'hidden' })} title={t('present.hide')}><EyeOff size={16} /></button>
              )}
              {i.status === 'hidden' && (
                <button type="button" className="mod-btn" onClick={() => emit('open:status', { id: i.id, status: 'pending' })} title={t('present.restore')}><Undo2 size={16} /></button>
              )}
              <button type="button" className={`mod-btn ${state.spotlightId === i.id ? 'on' : ''}`}
                onClick={() => emit('open:spotlight', { id: state.spotlightId === i.id ? null : i.id })} title={t('present.spotlight')}>
                <Sparkles size={16} />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
