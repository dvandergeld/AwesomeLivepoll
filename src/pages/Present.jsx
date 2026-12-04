import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Maximize, Minimize, MessageSquareText, MonitorSmartphone, X, Users, Keyboard, WifiOff } from 'lucide-react';
import { usePresenterSocket, useKey } from '../lib/hooks.js';
import { useT } from '../lib/i18n.jsx';
import { useApp } from '../lib/app.jsx';
import { Stage, SlideView, ReactionsLayer } from '../components/stage/Stage.jsx';
import { NavControls, TimerControl, QuestionToggles } from '../components/present/Controls.jsx';
import Moderation from '../components/present/Moderation.jsx';
import { Spinner, Modal } from '../components/ui.jsx';
import { isQuestion } from '../../shared/slides.js';

const SHORTCUTS = [['→ / Space', 'next'], ['←', 'prev'], ['Home / End', 'firstLast'], ['R', 'results'], ['L', 'voting'], ['T', 'timer'], ['Q', 'qr'], ['M', 'moderation'], ['B', 'blackout'], ['F', 'fullscreen'], ['?', 'help']];

export default function Present() {
  const { id } = useParams();
  const { t } = useT();
  const { settings } = useApp();
  const navigate = useNavigate();
  const { data, connected, error, emit, reactions, offset } = usePresenterSocket(id);
  const [idle, setIdle] = useState(false);
  const [panel, setPanel] = useState(false);
  const [help, setHelp] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [fs, setFs] = useState(Boolean(document.fullscreenElement));
  const idleTimer = useRef(null);

  useEffect(() => {
    const wake = () => {
      setIdle(false);
      clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(() => setIdle(true), 2600);
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('touchstart', wake);
    const onFs = () => setFs(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => { window.removeEventListener('mousemove', wake); window.removeEventListener('touchstart', wake); document.removeEventListener('fullscreenchange', onFs); clearTimeout(idleTimer.current); };
  }, []);

  useEffect(() => { if (error === 'unauthorized' || error === 'not_found') navigate('/admin', { replace: true }); }, [error, navigate]);

  const slides = data?.slides || [];
  const state = data?.state || {};
  const index = slides.findIndex((s) => s.id === state.slideId);
  const slide = slides[index];
  const results = slide ? data.results[slide.id] : null;
  const toggleFs = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());

  useKey((e) => {
    if (!data) return;
    const k = e.key;
    if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(k)) { e.preventDefault(); emit('next'); }
    else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(k)) { e.preventDefault(); emit('prev'); }
    else if (k === 'Home') { e.preventDefault(); emit('goto', { slideId: slides[0]?.id }); }
    else if (k === 'End') { e.preventDefault(); emit('goto', { slideId: slides[slides.length - 1]?.id }); }
    else if (k === 'r' || k === 'R') emit('results:set', { visible: !state.resultsVisible });
    else if (k === 'l' || k === 'L') emit('voting:set', { open: !state.votingOpen });
    else if (k === 't' || k === 'T') emit(state.timerEndsAt ? 'timer:pause' : 'timer:start');
    else if (k === 'q' || k === 'Q') emit('qr:set', { visible: !state.qrVisible });
    else if (k === 'm' || k === 'M') setPanel((p) => !p);
    else if (k === 'b' || k === 'B' || k === '.') setBlackout((b) => !b);
    else if (k === 'f' || k === 'F') toggleFs();
    else if (k === '?' || k === 'h' || k === 'H') setHelp((h) => !h);
    else if (k === 'Escape') { setPanel(false); setHelp(false); }
  }, [data, state]);

  if (!data) return <div className="present present-loading"><Spinner label={t('present.connecting')} /></div>;

  const isOpen = slide?.type === 'open';
  const pending = isOpen ? results?.pending || 0 : 0;
  const showBar = !idle || panel || help;

  return (
    <div className={`present ${showBar ? '' : 'idle'}`}>
      <Stage theme={data.theme} className="present-stage">
        <SlideView slide={slide} theme={data.theme} results={results} state={state} presentation={data.presentation}
          publicUrl={settings?.publicUrl} offset={offset.current} slideIndex={index} slideCount={slides.length} />
      </Stage>
      <ReactionsLayer reactions={reactions} />
      {blackout && <div className="blackout" onClick={() => setBlackout(false)} />}
      {!connected && <div className="present-offline"><WifiOff size={16} /> {t('present.reconnecting')}</div>}

      <div className={`present-bar ${showBar ? 'show' : ''}`} role="toolbar" aria-label={t('present.controls')}>
        <NavControls index={index} count={slides.length} emit={emit} />
        <span className="bar-sep" />
        <TimerControl slide={slide} state={state} emit={emit} offset={offset.current} />
        <QuestionToggles slide={slide} state={state} emit={emit} />
        {isOpen && (
          <button type="button" className={`ctl-btn ${panel ? 'active' : ''}`} onClick={() => setPanel((p) => !p)} title={`${t('present.moderate')} (M)`}>
            <MessageSquareText size={18} />{pending > 0 && <span className="ctl-badge">{pending}</span>}
          </button>
        )}
        <span className="bar-sep" />
        <span className="bar-stat" title={t('present.participants')}><Users size={16} />{data.participants}</span>
        {slide && isQuestion(slide.type) && <span className="bar-stat" title={t('present.responsesLabel')}>✓ {results?.total || 0}</span>}
        <span className="bar-sep" />
        <button type="button" className="ctl-btn" onClick={() => window.open(`/present/${id}/control`, 'livepoll-control', 'width=1200,height=800')} title={t('present.openControl')}><MonitorSmartphone size={18} /></button>
        <button type="button" className="ctl-btn" onClick={() => setHelp(true)} title={`${t('present.shortcuts')} (?)`}><Keyboard size={18} /></button>
        <button type="button" className="ctl-btn" onClick={toggleFs} title={`${t('present.fullscreen')} (F)`}>{fs ? <Minimize size={18} /> : <Maximize size={18} />}</button>
        <button type="button" className="ctl-btn" onClick={() => navigate(`/admin/p/${id}`)} title={t('present.exit')}><X size={18} /></button>
      </div>

      {panel && isOpen && (
        <aside className="present-panel">
          <div className="present-panel-head">
            <h3>{t('present.moderate')}</h3>
            <button type="button" className="ctl-btn" onClick={() => setPanel(false)} aria-label={t('common.close')}><X size={18} /></button>
          </div>
          <p className="panel-warning">{t('present.panelWarning')}</p>
          <Moderation slide={slide} results={results} state={state} emit={emit} />
        </aside>
      )}

      <Modal open={help} onClose={() => setHelp(false)} title={t('present.shortcuts')} width={460}>
        <dl className="shortcuts">
          {SHORTCUTS.map(([k, label]) => <div key={label}><dt><kbd>{k}</kbd></dt><dd>{t(`present.sc_${label}`)}</dd></div>)}
        </dl>
      </Modal>
    </div>
  );
}
