import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Download, Pencil, Play, MoreHorizontal, Trash2, History, Users, MessageSquare, CalendarDays, Clock, Radio, BarChart3,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useT } from '../lib/i18n.jsx';
import { SLIDE_META } from '../lib/slideMeta.js';
import { isQuestion } from '../../shared/slides.js';
import { Button, Menu, MenuItem, Modal, Field, Spinner, EmptyState, useConfirm, useToast } from '../components/ui.jsx';
import { Stage, SlideView } from '../components/stage/Stage.jsx';

const download = (url) => { window.location.href = url; };

function fmtDate(ts, lang, withTime = true) {
  if (!ts) return '–';
  return new Date(ts).toLocaleString(lang, { day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
}
function fmtDuration(ms, t) {
  if (!ms || ms < 60_000) return t('sessions.lessThanMinute');
  const m = Math.round(ms / 60_000);
  return m < 60 ? t('sessions.minutes', { n: m }) : t('sessions.hours', { h: Math.floor(m / 60), m: String(m % 60).padStart(2, '0') });
}
const sessionTitle = (s, t) => (s.current ? t('sessions.current') : s.name || t('sessions.numbered', { n: s.number }));

function SessionItem({ s, active, onSelect, t, lang, actions }) {
  return (
    <div className={`session-item ${active ? 'active' : ''}`}>
      <button type="button" className="session-main" onClick={onSelect} aria-current={active || undefined}>
        <span className="session-title">
          {s.current && <span className={`session-live ${s.responses ? 'on' : ''}`}><Radio size={12} /></span>}
          {sessionTitle(s, t)}
          {!s.current && s.name && <small>#{s.number}</small>}
        </span>
        <span className="session-meta">
          {s.startedAt ? fmtDate(s.startedAt, lang, false) : t('sessions.notStarted')}
          <span><Users size={13} /> {s.participants}</span>
          <span><MessageSquare size={13} /> {s.responses}</span>
        </span>
      </button>
      {actions}
    </div>
  );
}

function OpenAnswers({ results, t, lang }) {
  const [filter, setFilter] = useState('all');
  const items = results?.items || [];
  const shown = filter === 'all' ? items : items.filter((i) => i.status === filter);
  const count = (st) => items.filter((i) => i.status === st).length;
  if (!items.length) return <p className="muted small">{t('sessions.noAnswers')}</p>;
  return (
    <div className="open-answers">
      <div className="chip-filter" role="tablist">
        {['all', 'approved', 'pending', 'hidden'].map((f) => (
          <button key={f} type="button" role="tab" aria-selected={filter === f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>
            {t(`sessions.filter_${f}`)} <span>{f === 'all' ? items.length : count(f)}</span>
          </button>
        ))}
      </div>
      <ul tabIndex={0} aria-label={t('sessions.answersLabel')}>
        {shown.map((i) => (
          <li key={i.id}>
            <p>{i.text}</p>
            <div className="oa-meta">
              {i.name && <strong>{i.name}</strong>}
              <span className={`status-chip ${i.status}`}>{t(`sessions.status_${i.status}`)}</span>
              <time>{new Date(i.at).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}</time>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ResultCard({ slide, index, results, theme, presentation, t, lang }) {
  const M = SLIDE_META[slide.type];
  const total = results?.total || 0;
  return (
    <article className="result-card">
      <header>
        <span className="type-icon" style={{ '--tc': M.color }}><M.icon size={18} /></span>
        <div>
          <small>{t('sessions.slideN', { n: index + 1 })} · {t(`types.${slide.type}`)}</small>
          <h3>{slide.data.title || t('stage.placeholderQuestion')}</h3>
        </div>
        <span className="result-total"><strong>{total}</strong> {t('stage.responses', { n: total })}</span>
      </header>
      {slide.type === 'open' ? <OpenAnswers results={results} t={t} lang={lang} /> : total === 0 ? (
        <p className="muted small">{t('sessions.noAnswers')}</p>
      ) : (
        <div className="result-stage" role="img" aria-label={`${slide.data.title || t('stage.placeholderQuestion')}: ${total} ${t('stage.responses', { n: total })}`}>
          <div aria-hidden="true" className="result-stage-inner">
            <Stage theme={theme} rounded>
              <SlideView slide={slide} theme={theme} results={results} presentation={presentation}
                state={{ resultsVisible: true, votingOpen: false }} />
            </Stage>
          </div>
        </div>
      )}
    </article>
  );
}

export default function Results() {
  const { id } = useParams();
  const { t, lang } = useT();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [pres, setPres] = useState(null);
  const [theme, setTheme] = useState(null);
  const [sessions, setSessions] = useState(null);
  const [selected, setSelected] = useState('current');
  const [detail, setDetail] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [name, setName] = useState('');

  useEffect(() => {
    api(`/presentations/${id}`).then((r) => { setPres(r.presentation); setTheme(r.theme); }).catch(() => navigate('/admin', { replace: true }));
  }, [id, navigate]);

  const loadSessions = useCallback(() => api(`/presentations/${id}/sessions`).then((r) => { setSessions(r); return r; }), [id]);
  useEffect(() => {
    loadSessions().then((r) => {
      // Geen lopende resultaten maar wel een archief? Dan de laatste sessie openen.
      if (!r.current.responses && r.past.length) setSelected(r.past[0].id);
    }).catch(() => {});
  }, [loadSessions]);

  const loadDetail = useCallback(() => api(`/presentations/${id}/sessions/${selected}`).then(setDetail).catch(() => setDetail(null)), [id, selected]);
  useEffect(() => { setDetail(null); loadDetail(); }, [loadDetail]);

  // De lopende sessie ververst zichzelf zolang de pagina open staat.
  useEffect(() => {
    if (selected !== 'current') return undefined;
    const iv = setInterval(() => { if (!document.hidden) { loadDetail(); loadSessions(); } }, 8000);
    return () => clearInterval(iv);
  }, [selected, loadDetail, loadSessions]);

  async function startNew() {
    const ok = await confirm({ title: t('sessions.newTitle'), message: t('sessions.newText'), confirmLabel: t('sessions.startNew') });
    if (!ok) return;
    const r = await api(`/presentations/${id}/sessions`, { method: 'POST', body: {} });
    setSessions(r);
    toast(t('sessions.started'));
    if (r.archivedId) setSelected(r.archivedId); else loadDetail();
  }
  async function rename(e) {
    e.preventDefault();
    const r = await api(`/presentations/${id}/sessions/${renaming.id}`, { method: 'PATCH', body: { name: name.trim() } });
    setSessions(r); setRenaming(null);
    if (selected === renaming.id) loadDetail();
  }
  async function remove(s) {
    const ok = await confirm({ title: t('sessions.deleteTitle'), message: t('sessions.deleteText', { name: sessionTitle(s, t) }), danger: true, confirmLabel: t('common.delete') });
    if (!ok) return;
    const r = await api(`/presentations/${id}/sessions/${s.id}`, { method: 'DELETE' });
    setSessions(r);
    if (selected === s.id) setSelected('current');
    toast(t('sessions.deleted'));
  }

  const questions = useMemo(() => (detail?.slides || []).map((s, i) => ({ s, i })).filter(({ s }) => isQuestion(s.type)), [detail]);
  // Voor de weergave: de taal en instellingen van de presentatie, zonder deelnamebalk en voortgang.
  const viewPres = useMemo(() => pres && { ...pres, settings: { ...pres.settings, showJoinBar: false, progressBar: false } }, [pres]);

  if (!pres || !sessions) return <Spinner />;
  const s = detail?.session;
  const totalSessions = sessions.past.length + (sessions.current.responses ? 1 : 0);

  return (
    <div className="page results-page">
      <div className="page-head">
        <div>
          <Link to="/admin" className="back-link"><ArrowLeft size={16} /> {t('nav.presentations')}</Link>
          <h1>{pres.title}</h1>
          <p className="muted">{t('sessions.subtitle', { n: totalSessions })}</p>
        </div>
        <div className="page-actions">
          <Button variant="ghost" icon={Pencil} onClick={() => navigate(`/admin/p/${id}`)}>{t('common.edit')}</Button>
          <Menu trigger={({ toggle }) => <Button icon={Download} onClick={toggle}>{t('sessions.export')}</Button>}>
            <MenuItem icon={Download} disabled={!s?.responses} onClick={() => download(`/api/presentations/${id}/sessions/${selected}/export.csv`)}>{t('sessions.exportThis')}</MenuItem>
            <MenuItem icon={Download} disabled={!totalSessions} onClick={() => download(`/api/presentations/${id}/export.csv`)}>{t('sessions.exportAll')}</MenuItem>
          </Menu>
          <Button variant="primary" icon={Play} onClick={() => window.open(`/present/${id}`, '_blank')}>{t('editor.present')}</Button>
        </div>
      </div>

      <div className="results-layout">
        <aside className="session-list" aria-label={t('sessions.sessions')}>
          <SessionItem s={sessions.current} active={selected === 'current'} onSelect={() => setSelected('current')} t={t} lang={lang} />
          <Button variant="soft" size="sm" icon={History} onClick={startNew} disabled={!sessions.current.responses} className="session-new">
            {t('sessions.startNew')}
          </Button>
          <h2 className="session-list-head">{t('sessions.previous')}</h2>
          {sessions.past.length === 0 && <p className="muted small session-empty">{t('sessions.noPrevious')}</p>}
          {sessions.past.map((p) => (
            <SessionItem key={p.id} s={p} active={selected === p.id} onSelect={() => setSelected(p.id)} t={t} lang={lang}
              actions={(
                <Menu trigger={({ toggle }) => <Button variant="ghost" size="sm" icon={MoreHorizontal} onClick={toggle} aria-label={t('common.more')} />}>
                  <MenuItem icon={Pencil} onClick={() => { setRenaming(p); setName(p.name); }}>{t('sessions.rename')}</MenuItem>
                  <MenuItem icon={Download} onClick={() => download(`/api/presentations/${id}/sessions/${p.id}/export.csv`)}>{t('sessions.exportThis')}</MenuItem>
                  <MenuItem icon={Trash2} danger onClick={() => remove(p)}>{t('common.delete')}</MenuItem>
                </Menu>
              )} />
          ))}
        </aside>

        <section className="results-main">
          {!detail ? <Spinner /> : (
            <>
              <div className="results-head">
                <h2 id="session-title">{sessionTitle(s, t)}{s.current && s.responses > 0 && <span className="live-pill">{t('sessions.live')}</span>}</h2>
              </div>
              <div className="stat-tiles">
                <div className="stat-tile"><Users size={18} /><strong>{s.participants}</strong><span>{t('sessions.participants')}</span></div>
                <div className="stat-tile"><MessageSquare size={18} /><strong>{s.responses}</strong><span>{t('sessions.responses')}</span></div>
                <div className="stat-tile"><CalendarDays size={18} /><strong>{s.startedAt ? fmtDate(s.startedAt, lang, false) : '–'}</strong><span>{s.startedAt ? new Date(s.startedAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) : t('sessions.notStarted')}</span></div>
                <div className="stat-tile"><Clock size={18} /><strong>{s.startedAt ? fmtDuration((s.endedAt || s.lastActivityAt || Date.now()) - s.startedAt, t) : '–'}</strong><span>{t('sessions.duration')}</span></div>
              </div>
              {s.responses === 0 ? (
                <EmptyState icon={BarChart3} title={t('sessions.emptyTitle')} text={s.current ? t('sessions.emptyCurrent') : t('sessions.noAnswers')} />
              ) : questions.map(({ s: slide, i }) => (
                <ResultCard key={slide.id} slide={slide} index={i} results={detail.results[slide.id]} theme={theme} presentation={viewPres} t={t} lang={lang} />
              ))}
            </>
          )}
        </section>
      </div>

      <Modal open={Boolean(renaming)} onClose={() => setRenaming(null)} title={t('sessions.rename')} width={440}>
        <form onSubmit={rename} className="stack">
          <Field label={t('sessions.nameLabel')} hint={t('sessions.nameHint')}>
            <input className="input" autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={t('sessions.namePlaceholder')} />
          </Field>
          <div className="modal-actions">
            <Button variant="ghost" onClick={() => setRenaming(null)}>{t('common.cancel')}</Button>
            <Button type="submit" variant="primary">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
