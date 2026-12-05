import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Users, CheckCircle2, StickyNote, WifiOff, ExternalLink } from 'lucide-react';
import { usePresenterSocket, useKey } from '../lib/hooks.js';
import { useT } from '../lib/i18n.jsx';
import { useApp } from '../lib/app.jsx';
import { formatCode } from '../lib/theme.js';
import { Stage, SlideView } from '../components/stage/Stage.jsx';
import { NavControls, TimerControl, QuestionToggles } from '../components/present/Controls.jsx';
import Moderation from '../components/present/Moderation.jsx';
import { Spinner } from '../components/ui.jsx';
import { isQuestion } from '../../shared/slides.js';
import { SLIDE_META } from '../lib/slideMeta.js';

export default function Control() {
  const { id } = useParams();
  const { t } = useT();
  const { settings } = useApp();
  const navigate = useNavigate();
  const { data, connected, error, emit, offset } = usePresenterSocket(id);
  useEffect(() => { if (error === 'unauthorized' || error === 'not_found') navigate('/admin', { replace: true }); }, [error, navigate]);

  useKey((e) => {
    if (e.key === 'ArrowRight' || e.key === 'PageDown') emit('next');
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') emit('prev');
  }, [emit]);

  if (!data) return <div className="control"><Spinner label={t('present.connecting')} /></div>;
  const { slides, state, presentation, theme } = data;
  const index = slides.findIndex((s) => s.id === state.slideId);
  const slide = slides[index];
  const next = slides[index + 1];
  const results = slide ? data.results[slide.id] : null;

  return (
    <div className="control">
      <header className="control-bar">
        <Link to={`/admin/p/${id}`} className="btn btn-ghost btn-icon" aria-label={t('common.back')}><ArrowLeft size={18} /></Link>
        <div className="control-title">
          <strong>{presentation.title}</strong>
          <span className="muted small">{t('present.controlTitle')} · {t('editor.code')} {formatCode(presentation.joinCode)}</span>
        </div>
        <div className="control-stats">
          {!connected && <span className="stat warn"><WifiOff size={16} /> {t('present.reconnecting')}</span>}
          <span className="stat" title={t('present.joinedOnline', { joined: data.joined ?? 0, online: data.participants })}><Users size={16} /> {data.joined ?? data.participants} <small>{t('present.participants')}</small></span>
          <span className="stat"><span className="online-dot" /> {data.participants} <small>{t('present.online')}</small></span>
          {slide && isQuestion(slide.type) && <span className="stat"><CheckCircle2 size={16} /> {results?.total || 0} <small>{t('present.responsesLabel')}</small></span>}
          <a className="btn btn-soft btn-sm" href={`/present/${id}`} target="_blank" rel="noreferrer"><ExternalLink size={16} />{t('present.openDisplay')}</a>
        </div>
      </header>

      <main className="control-grid">
        <section className="control-main">
          <div className="control-live">
            <span className="live-dot">LIVE</span>
            <Stage theme={theme} rounded>
              <SlideView slide={slide} theme={theme} results={results} state={state} presentation={presentation}
                publicUrl={settings?.publicUrl} offset={offset.current} slideIndex={index} slideCount={slides.length} participants={data.joined ?? 0} />
            </Stage>
          </div>
          <div className="control-buttons">
            <NavControls index={index} count={slides.length} emit={emit} />
            <TimerControl slide={slide} state={state} emit={emit} offset={offset.current} big />
            <div className="toggle-row"><QuestionToggles slide={slide} state={state} emit={emit} labels /></div>
          </div>
        </section>

        <aside className="control-side">
          {slide?.type === 'open' && (
            <div className="control-card grow">
              <h2>{t('present.moderate')}</h2>
              <Moderation slide={slide} results={results} state={state} emit={emit} />
            </div>
          )}
          <div className="control-card">
            <h2><StickyNote size={16} /> {t('editor.notes')}</h2>
            <p className={slide?.data.notes ? 'notes' : 'muted small'}>{slide?.data.notes || t('present.noNotes')}</p>
          </div>
          <div className="control-card">
            <h2>{t('present.upNext')}</h2>
            {next ? (
              <div className="control-next" onClick={() => emit('next')}>
                <Stage theme={theme} rounded><SlideView slide={next} theme={theme} presentation={presentation} publicUrl={settings?.publicUrl} preview /></Stage>
              </div>
            ) : <p className="muted small">{t('present.lastSlide')}</p>}
          </div>
        </aside>
      </main>

      <nav className="control-strip" aria-label={t('editor.slides')}>
        {slides.map((s, i) => {
          const M = SLIDE_META[s.type];
          return (
            <button key={s.id} type="button" className={`strip-item ${s.id === state.slideId ? 'active' : ''}`} onClick={() => emit('goto', { slideId: s.id })}>
              <span className="strip-num">{i + 1}</span>
              <M.icon size={14} />
              <span className="strip-title">{s.data.title || t(`types.${s.type}`)}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
