import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Play, Palette, Settings2, Share2, Download, RotateCcw, MoreHorizontal, Check, Loader2, AlertCircle,
  Copy, RefreshCw, Eye, EyeOff, MonitorSmartphone, Link as LinkIcon, BarChart3, History,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useT, LANGUAGES } from '../lib/i18n.jsx';
import { useApp } from '../lib/app.jsx';
import { formatCode, themeName } from '../lib/theme.js';
import { sampleResults } from '../lib/sample.js';
import { defaultSlideData, isQuestion } from '../../shared/slides.js';
import { Button, Modal, Toggle, Field, Menu, MenuItem, Spinner, useConfirm, useToast } from '../components/ui.jsx';
import { Stage, SlideView, joinUrl } from '../components/stage/Stage.jsx';
import QRCode from '../components/stage/QRCode.jsx';
import SlideList, { AddSlideMenu } from '../components/editor/SlideList.jsx';
import Inspector from '../components/editor/Inspector.jsx';

function ThemeSwatch({ theme, active, onClick }) {
  const { t } = useT();
  return (
    <button type="button" className={`theme-swatch ${active ? 'active' : ''}`} onClick={onClick} aria-pressed={active}>
      <span className="theme-swatch-art" style={{ background: `linear-gradient(135deg, ${theme.bg}, ${theme.bg2 || theme.bg})`, color: theme.text }}>
        <span className="tsa-title">Aa</span>
        <span className="tsa-bars">{theme.chart.slice(0, 4).map((c, i) => <i key={i} style={{ background: c, height: `${[70, 100, 45, 80][i]}%` }} />)}</span>
      </span>
      <span className="theme-swatch-name">{themeName(theme, t)}{active && <Check size={14} />}</span>
    </button>
  );
}

export default function Editor() {
  const { id } = useParams();
  const { t } = useT();
  const { settings } = useApp();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [pres, setPres] = useState(null);
  const [slides, setSlides] = useState([]);
  const [theme, setTheme] = useState(null);
  const [themes, setThemes] = useState([]);
  const [presenters, setPresenters] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [saveState, setSaveState] = useState('saved');
  const [showSample, setShowSample] = useState(true);
  const [modal, setModal] = useState(null); // 'theme' | 'settings' | 'share'
  const pending = useRef(new Map());
  const timer = useRef(null);

  useEffect(() => {
    api(`/presentations/${id}`).then((r) => {
      setPres(r.presentation); setSlides(r.slides); setTheme(r.theme); setSelectedId(r.slides[0]?.id);
    }).catch(() => navigate('/admin', { replace: true }));
    api('/themes').then((r) => setThemes(r.themes));
    api('/presenters').then((r) => setPresenters(r.presenters)).catch(() => {});
  }, [id, navigate]);

  /* ---------- Autosave ---------- */
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const entries = [...pending.current.entries()];
    pending.current.clear();
    if (!entries.length) return;
    setSaveState('saving');
    try {
      await Promise.all(entries.map(([sid, body]) => api(`/slides/${sid}`, { method: 'PUT', body })));
      if (!pending.current.size) setSaveState('saved');
    } catch (e) {
      setSaveState('error');
      toast(e.data?.details ? `${t('errors.validation')}: ${e.data.details[0]}` : t('errors.saveFailed'), 'error');
    }
  }, [t, toast]);

  useEffect(() => {
    const warn = (e) => { if (pending.current.size) { flush(); e.preventDefault(); } };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); flush(); };
  }, [flush]);

  function queueSave(slide) {
    pending.current.set(slide.id, { type: slide.type, data: slide.data });
    setSaveState('dirty');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  }

  const updateSlide = (sid, patch) => {
    setSlides((list) => list.map((s) => {
      if (s.id !== sid) return s;
      const next = { ...s, ...patch };
      queueSave(next);
      return next;
    }));
  };

  async function changeType(type) {
    const slide = slides.find((s) => s.id === selectedId);
    if (isQuestion(slide.type)) {
      const ok = await confirm({ title: t('editor.changeTypeTitle'), message: t('editor.changeTypeText'), confirmLabel: t('editor.changeType') });
      if (!ok) return;
    }
    const fresh = defaultSlideData(type, pres.language);
    const keep = { title: slide.data.title, description: slide.data.description, image: slide.data.image, notes: slide.data.notes };
    if (slide.data.options && type === 'scale') fresh.statements = slide.data.options;
    if (slide.data.statements && type === 'multiple_choice') fresh.options = slide.data.statements;
    updateSlide(slide.id, { type, data: { ...fresh, ...keep } });
  }

  async function addSlide(type) {
    await flush();
    const r = await api(`/presentations/${id}/slides`, { method: 'POST', body: { type, afterId: selectedId } });
    setSlides(r.slides);
    setSelectedId(r.slide.id);
  }
  async function duplicateSlide(s) {
    await flush();
    const r = await api(`/slides/${s.id}/duplicate`, { method: 'POST' });
    setSlides(r.slides); setSelectedId(r.slide.id);
  }
  async function deleteSlide(s) {
    const ok = await confirm({ title: t('editor.deleteSlideTitle'), message: t('editor.deleteSlideText'), danger: true, confirmLabel: t('common.delete') });
    if (!ok) return;
    pending.current.delete(s.id);
    const idx = slides.findIndex((x) => x.id === s.id);
    const r = await api(`/slides/${s.id}`, { method: 'DELETE' });
    setSlides(r.slides);
    if (selectedId === s.id) setSelectedId(r.slides[Math.max(0, idx - 1)]?.id);
  }
  async function reorder(ids) {
    setSlides((list) => ids.map((sid) => list.find((s) => s.id === sid)));
    await api(`/presentations/${id}/slides/order`, { method: 'PUT', body: { ids } });
  }
  async function patchPres(body) {
    const r = await api(`/presentations/${id}`, { method: 'PATCH', body });
    setPres(r.presentation); setTheme(r.theme);
  }
  async function newCode() {
    const ok = await confirm({ title: t('editor.newCodeTitle'), message: t('editor.newCodeText'), confirmLabel: t('editor.newCode') });
    if (!ok) return;
    const r = await api(`/presentations/${id}/code`, { method: 'POST' });
    setPres((p) => ({ ...p, joinCode: r.joinCode }));
  }
  async function resetResults() {
    const ok = await confirm({ title: t('editor.resetTitle'), message: t('editor.resetText'), danger: true, confirmLabel: t('editor.reset') });
    if (!ok) return;
    await api(`/presentations/${id}/results`, { method: 'DELETE' });
    toast(t('editor.resetDone'));
  }
  async function newSession() {
    const ok = await confirm({ title: t('sessions.newTitle'), message: t('sessions.newText'), confirmLabel: t('sessions.startNew') });
    if (!ok) return;
    await api(`/presentations/${id}/sessions`, { method: 'POST', body: {} });
    toast(t('sessions.started'));
  }
  const present = async () => { await flush(); window.open(`/present/${id}`, '_blank'); };

  const selected = slides.find((s) => s.id === selectedId);
  const previewResults = useMemo(() => (selected && showSample ? sampleResults(selected) : { total: 0 }), [selected, showSample]);

  // Sneltoetsen in de editor
  useEffect(() => {
    const fn = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); flush(); }
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [flush]);

  if (!pres || !theme) return <Spinner />;
  const url = joinUrl(settings?.publicUrl, pres.joinCode);

  return (
    <div className="editor">
      <header className="editor-bar">
        <div className="editor-bar-left">
          <Link to="/admin" className="btn btn-ghost btn-icon" aria-label={t('common.back')}><ArrowLeft size={18} /></Link>
          <input className="title-input" value={pres.title} maxLength={120} aria-label={t('editor.titleLabel')}
            onChange={(e) => setPres((p) => ({ ...p, title: e.target.value }))}
            onBlur={(e) => e.target.value.trim() && patchPres({ title: e.target.value.trim() })}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          <span className={`save-state ${saveState}`} aria-live="polite">
            {saveState === 'saving' || saveState === 'dirty' ? <><Loader2 size={14} className="spin" />{t('editor.saving')}</>
              : saveState === 'error' ? <><AlertCircle size={14} />{t('editor.saveError')}</>
                : <><Check size={14} />{t('editor.saved')}</>}
          </span>
        </div>
        <div className="editor-bar-right">
          <button type="button" className="code-pill" onClick={() => setModal('share')} title={t('editor.share')}>
            <span>{t('editor.code')}</span><strong>{formatCode(pres.joinCode)}</strong>
          </button>
          <Button variant="ghost" icon={Palette} onClick={() => setModal('theme')}>{t('editor.theme')}</Button>
          <Button variant="ghost" icon={Settings2} onClick={() => setModal('settings')}>{t('editor.settings')}</Button>
          <Menu trigger={({ toggle }) => <Button variant="ghost" icon={MoreHorizontal} onClick={toggle} aria-label={t('common.more')} />}>
            <MenuItem icon={Share2} onClick={() => setModal('share')}>{t('editor.share')}</MenuItem>
            <MenuItem icon={MonitorSmartphone} onClick={() => window.open(`/present/${id}/control`, '_blank')}>{t('editor.openControl')}</MenuItem>
            <MenuItem icon={BarChart3} onClick={() => navigate(`/admin/results/${id}`)}>{t('sessions.viewResults')}</MenuItem>
            <MenuItem icon={History} onClick={newSession}>{t('sessions.startNew')}</MenuItem>
            <MenuItem icon={Download} onClick={() => { window.location.href = `/api/presentations/${id}/export.csv`; }}>{t('sessions.exportAll')}</MenuItem>
            <MenuItem icon={RotateCcw} danger onClick={resetResults}>{t('editor.reset')}</MenuItem>
          </Menu>
          <Button variant="ghost" icon={BarChart3} onClick={() => navigate(`/admin/results/${id}`)}>{t('sessions.results')}</Button>
          <Button variant="primary" icon={Play} onClick={present}>{t('editor.present')}</Button>
        </div>
      </header>

      <main className="editor-body">
        <aside className="editor-slides" aria-label={t('editor.slidesLabel')}>
          <AddSlideMenu onAdd={addSlide} />
          <SlideList slides={slides} selectedId={selectedId} onSelect={setSelectedId} onReorder={reorder}
            onDuplicate={duplicateSlide} onDelete={deleteSlide} presentation={pres} theme={theme} />
        </aside>

        <section className="editor-canvas">
          <div className="canvas-toolbar">
            <span className="muted small">{t('editor.slideOf', { n: slides.indexOf(selected) + 1, total: slides.length })}</span>
            {selected && isQuestion(selected.type) && (
              <button type="button" className="chip-btn" onClick={() => setShowSample((v) => !v)} aria-pressed={showSample}>
                {showSample ? <Eye size={14} /> : <EyeOff size={14} />}{t('editor.sampleResults')}
              </button>
            )}
          </div>
          <div className="canvas-stage">
            {selected && (
              <Stage theme={theme} rounded>
                <SlideView slide={selected} theme={theme} presentation={pres} publicUrl={settings?.publicUrl}
                  results={previewResults} preview={showSample} state={{ resultsVisible: showSample }}
                  slideIndex={slides.indexOf(selected)} slideCount={slides.length} />
              </Stage>
            )}
          </div>
          <p className="canvas-hint muted small">{t('editor.canvasHint')}</p>
        </section>

        <aside className="editor-inspector" aria-label={t('editor.inspectorLabel')}>
          {selected && <Inspector key={selected.id} slide={selected} theme={theme}
            onChange={(data) => updateSlide(selected.id, { data })} onChangeType={changeType} />}
        </aside>
      </main>

      <Modal open={modal === 'theme'} onClose={() => setModal(null)} title={t('editor.chooseTheme')} width={760}>
        <div className="theme-grid">
          {themes.map((th) => <ThemeSwatch key={th.id} theme={th} active={th.id === pres.themeId} onClick={() => patchPres({ themeId: th.id })} />)}
        </div>
        <p className="muted small" style={{ marginTop: 16 }}>
          {t('editor.themeHint')} <Link to="/admin/settings/themes">{t('editor.manageThemes')}</Link>
        </p>
      </Modal>

      <Modal open={modal === 'settings'} onClose={() => setModal(null)} title={t('editor.presSettings')}>
        <div className="stack">
          <Field label={t('editor.audienceLanguage')} hint={t('editor.audienceLanguageHint')}>
            <select className="input" value={pres.language} onChange={(e) => patchPres({ language: e.target.value })}>
              {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </Field>
          <Toggle label={t('editor.showPresenter')} hint={t('editor.showPresenterHint')} checked={pres.settings.showPresenter} onChange={(v) => patchPres({ settings: { showPresenter: v } })} />
          {pres.settings.showPresenter && (
            <Field label={t('editor.presenter')} hint={pres.presenter && !pres.presenter.avatar ? t('editor.presenterNoPhoto') : undefined}>
              <select className="input" value={pres.settings.presenterId ?? ''} onChange={(e) => patchPres({ settings: { presenterId: e.target.value ? Number(e.target.value) : null } })}>
                <option value="">{t('editor.presenterOwner')}</option>
                {presenters.filter((p) => p.id !== pres.ownerId).map((p) => <option key={p.id} value={p.id}>{p.name}{p.jobTitle ? ` · ${p.jobTitle}` : ''}</option>)}
              </select>
            </Field>
          )}
          <Toggle label={t('editor.reactions')} hint={t('editor.reactionsHint')} checked={pres.settings.reactions} onChange={(v) => patchPres({ settings: { reactions: v } })} />
          <Toggle label={t('editor.audienceResults')} hint={t('editor.audienceResultsHint')} checked={pres.settings.audienceSeesResults} onChange={(v) => patchPres({ settings: { audienceSeesResults: v } })} />
          <Toggle label={t('editor.joinBar')} hint={t('editor.joinBarHint')} checked={pres.settings.showJoinBar} onChange={(v) => patchPres({ settings: { showJoinBar: v } })} />
          <Toggle label={t('editor.progressBar')} checked={pres.settings.progressBar} onChange={(v) => patchPres({ settings: { progressBar: v } })} />
          <Toggle label={t('editor.participantCount')} hint={t('editor.participantCountHint')} checked={pres.settings.showParticipantCount !== false} onChange={(v) => patchPres({ settings: { showParticipantCount: v } })} />
        </div>
      </Modal>

      <Modal open={modal === 'share'} onClose={() => setModal(null)} title={t('editor.share')} width={560}>
        <div className="share">
          <div className="share-qr"><QRCode value={url} /></div>
          <div className="share-info">
            <span className="muted small">{t('editor.joinCode')}</span>
            <div className="share-code">{formatCode(pres.joinCode)}</div>
            <span className="muted small">{t('editor.joinLink')}</span>
            <div className="share-link">
              <LinkIcon size={16} /><span>{url}</span>
            </div>
            <div className="share-actions">
              <Button icon={Copy} onClick={() => { navigator.clipboard?.writeText(url); toast(t('editor.copied')); }}>{t('editor.copyLink')}</Button>
              <Button variant="ghost" icon={RefreshCw} onClick={newCode}>{t('editor.newCode')}</Button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
