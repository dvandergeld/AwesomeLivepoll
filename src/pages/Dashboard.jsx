import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Play, MoreHorizontal, Copy, Trash2, Pencil, Search, Presentation, Layers, MessageSquare, Users, BarChart3, History } from 'lucide-react';
import { api } from '../lib/api.js';
import { useT } from '../lib/i18n.jsx';
import { useApp } from '../lib/app.jsx';
import { formatCode } from '../lib/theme.js';
import { Button, Modal, Field, Menu, MenuItem, EmptyState, Spinner, useConfirm, useToast } from '../components/ui.jsx';
import { Stage, SlideView } from '../components/stage/Stage.jsx';

function Thumb({ id }) {
  const { settings } = useApp();
  const [data, setData] = useState(null);
  useEffect(() => { api(`/presentations/${id}`).then(setData).catch(() => {}); }, [id]);
  if (!data) return <div className="thumb-skeleton" />;
  return (
    <Stage theme={data.theme}>
      <SlideView slide={data.slides[0]} theme={data.theme} presentation={data.presentation} publicUrl={settings?.publicUrl} preview />
    </Stage>
  );
}

function relTime(ts, lang) {
  const diff = (ts - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [u, s] of units) if (Math.abs(diff) >= s) return rtf.format(Math.round(diff / s), u);
  return rtf.format(0, 'minute');
}

export default function Dashboard() {
  const { t, lang } = useT();
  const { user } = useApp();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [list, setList] = useState(null);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api('/presentations').then((r) => setList(r.presentations));
  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => (list || []).filter((p) => p.title.toLowerCase().includes(query.toLowerCase())), [list, query]);

  async function create(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api('/presentations', { method: 'POST', body: { title: title.trim() } });
      navigate(`/admin/p/${r.id}`);
    } catch { toast(t('errors.generic'), 'error'); setBusy(false); }
  }
  async function duplicate(p) {
    await api(`/presentations/${p.id}/duplicate`, { method: 'POST' });
    toast(t('dashboard.duplicated'));
    load();
  }
  async function remove(p) {
    const ok = await confirm({ title: t('dashboard.deleteTitle'), message: t('dashboard.deleteText', { title: p.title }), danger: true, confirmLabel: t('common.delete') });
    if (!ok) return;
    await api(`/presentations/${p.id}`, { method: 'DELETE' });
    toast(t('dashboard.deleted'));
    load();
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t('dashboard.title')}</h1>
          <p className="muted">{t('dashboard.greeting', { name: user.name.split(' ')[0] })}</p>
        </div>
        <div className="page-actions">
          {list?.length > 0 && (
            <div className="search">
              <Search size={18} />
              <input className="input" placeholder={t('dashboard.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          )}
          <Button variant="primary" icon={Plus} onClick={() => { setTitle(''); setCreating(true); }}>{t('dashboard.new')}</Button>
        </div>
      </div>

      {!list ? <Spinner /> : list.length === 0 ? (
        <EmptyState icon={Presentation} title={t('dashboard.emptyTitle')} text={t('dashboard.emptyText')}
          action={<Button variant="primary" icon={Plus} onClick={() => { setTitle(''); setCreating(true); }}>{t('dashboard.new')}</Button>} />
      ) : (
        <div className="pres-grid">
          {filtered.map((p) => (
            <article key={p.id} className="pres-card">
              <Link to={`/admin/p/${p.id}`} className="pres-thumb" aria-label={t('common.edit')}>
                <Thumb id={p.id} />
              </Link>
              <div className="pres-info">
                <div className="pres-title-row">
                  <Link to={`/admin/p/${p.id}`} className="pres-title">{p.title}</Link>
                  <Menu trigger={({ toggle }) => <Button variant="ghost" size="sm" icon={MoreHorizontal} onClick={toggle} aria-label={t('common.more')} />}>
                    <MenuItem icon={Pencil} onClick={() => navigate(`/admin/p/${p.id}`)}>{t('common.edit')}</MenuItem>
                    <MenuItem icon={Play} onClick={() => window.open(`/present/${p.id}`, '_blank')}>{t('editor.present')}</MenuItem>
                    <MenuItem icon={BarChart3} onClick={() => navigate(`/admin/results/${p.id}`)}>{t('sessions.results')}</MenuItem>
                    <MenuItem icon={Copy} onClick={() => duplicate(p)}>{t('common.duplicate')}</MenuItem>
                    <MenuItem icon={Trash2} danger onClick={() => remove(p)}>{t('common.delete')}</MenuItem>
                  </Menu>
                </div>
                <div className="pres-meta">
                  <span><Layers size={14} /> {t('dashboard.slides', { n: p.slideCount })}</span>
                  <span title={t('sessions.participants')}><Users size={14} /> {p.participantCount}</span>
                  <Link to={`/admin/results/${p.id}`} className="meta-link" title={t('sessions.results')}><MessageSquare size={14} /> {p.responseCount}</Link>
                  {p.pastSessions > 0 && (
                    <Link to={`/admin/results/${p.id}`} className="meta-link sessions-chip"><History size={14} /> {t('sessions.count', { n: p.pastSessions + (p.responseCount ? 1 : 0) })}</Link>
                  )}
                  <span className="code-chip">{formatCode(p.joinCode)}</span>
                </div>
                <div className="pres-foot">
                  <span className="muted small">{t('dashboard.updated', { time: relTime(p.updatedAt, lang) })}{user.role === 'admin' && p.ownerId !== user.id ? ` · ${p.ownerName}` : ''}</span>
                  <Button variant="soft" size="sm" icon={Play} onClick={() => window.open(`/present/${p.id}`, '_blank')}>{t('editor.present')}</Button>
                </div>
              </div>
            </article>
          ))}
          {filtered.length === 0 && <p className="muted">{t('dashboard.noResults')}</p>}
        </div>
      )}

      <Modal open={creating} onClose={() => setCreating(false)} title={t('dashboard.newTitle')}>
        <form onSubmit={create} className="stack">
          <Field label={t('dashboard.nameLabel')}>
            <input className="input" autoFocus value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder={t('dashboard.namePlaceholder')} required />
          </Field>
          <div className="modal-actions">
            <Button variant="ghost" onClick={() => setCreating(false)}>{t('common.cancel')}</Button>
            <Button type="submit" variant="primary" loading={busy} disabled={!title.trim()}>{t('dashboard.create')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
