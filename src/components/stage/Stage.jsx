import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Users, Smartphone, CheckCircle2 } from 'lucide-react';
import { themeVars, formatCode } from '../../lib/theme.js';
import { makeT } from '../../lib/i18n.jsx';
import { useCountdown } from '../../lib/hooks.js';
import { isQuestion } from '../../../shared/slides.js';
import QRCode from './QRCode.jsx';
import PresenterCard from './PresenterCard.jsx';
import WordCloud from './WordCloud.jsx';
import OpenWall from './OpenWall.jsx';
import { BarChart, ColumnChart, DonutChart, ScaleChart, Waiting } from './Charts.jsx';

export const STAGE_W = 1600;
export const STAGE_H = 900;

/** Schaalt een vast 1600×900 canvas naar de beschikbare ruimte. */
export function Stage({ theme, children, className = '', rounded = false }) {
  const ref = useRef(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => setScale(Math.min(el.clientWidth / STAGE_W, el.clientHeight / STAGE_H));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className={`stage-wrap ${rounded ? 'rounded' : ''} ${className}`} style={themeVars(theme)}>
      <div className="stage" style={{ transform: `translate(-50%, -50%) scale(${scale})`, visibility: scale ? 'visible' : 'hidden' }}>
        {children}
      </div>
    </div>
  );
}

export function joinUrl(publicUrl, code) {
  const base = (publicUrl || window.location.origin).replace(/\/+$/, '');
  return `${base}/j/${code || ''}`;
}
const hostOf = (publicUrl) => (publicUrl || window.location.origin).replace(/^https?:\/\//, '').replace(/\/+$/, '');

function titleSize(text = '', base = 64) {
  const l = text.length;
  return l < 40 ? base : l < 80 ? base * 0.84 : l < 140 ? base * 0.7 : base * 0.58;
}

function JoinCard({ code, publicUrl, t, big = false }) {
  return (
    <div className={`join-card ${big ? 'big' : ''}`}>
      <QRCode className="join-qr" value={joinUrl(publicUrl, code)} />
      <div className="join-text">
        <div className="join-step"><span>1</span>{t('stage.goTo')}</div>
        <div className="join-host">{hostOf(publicUrl)}</div>
        <div className="join-step"><span>2</span>{t('stage.useCode')}</div>
        <div className="join-code">{formatCode(code)}</div>
      </div>
    </div>
  );
}

/** Live teller van het aantal deelnemers; telt zichtbaar op bij nieuwe deelnemers. */
function JoinedChip({ n, t }) {
  const prev = useRef(n);
  const [bump, setBump] = useState(0);
  useEffect(() => { if (n > prev.current) setBump((b) => b + 1); prev.current = n; }, [n]);
  return (
    <div className="joined-chip" aria-live="polite">
      <Users size={30} />
      <strong key={bump} className={bump ? 'bump' : ''}>{n}</strong>
      <span>{t('stage.joined', { n })}</span>
    </div>
  );
}

export function TimerBadge({ endsAt, offset = 0, total }) {
  const left = useCountdown(endsAt, offset);
  if (left == null) return null;
  const secs = Math.ceil(left / 1000);
  const frac = total ? Math.min(1, left / (total * 1000)) : 1;
  const C = 2 * Math.PI * 44;
  return (
    <div className={`timer-badge ${secs <= 5 ? 'urgent' : ''}`}>
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="44" className="tb-track" />
        <circle cx="50" cy="50" r="44" className="tb-prog" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 50 50)" />
      </svg>
      <span>{secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : secs}</span>
    </div>
  );
}

/**
 * Rendert één slide op het 1600×900 canvas.
 * state: { resultsVisible, timerEndsAt, qrVisible, spotlightId, openDisplay, votingOpen }
 */
export function SlideView({
  slide, theme, results, state = {}, presentation, publicUrl, offset = 0, slideIndex = 0, slideCount = 1, preview = false,
  participants = null,
}) {
  if (!slide) return null;
  const lang = presentation?.language || 'nl';
  const t = makeT(lang);
  const d = slide.data;
  const settings = presentation?.settings || {};
  const code = presentation?.joinCode;
  const question = isQuestion(slide.type);
  const visible = state.resultsVisible || preview;
  const img = d.image?.url ? d.image : null;
  const total = results?.total || 0;
  // Aantal deelnemers alleen live tonen (niet in previews) en als het niet is uitgezet.
  const showCount = participants != null && settings.showParticipantCount !== false;

  let body = null;
  switch (slide.type) {
    case 'welcome':
      body = d.showQr ? (
        <div className="welcome-join">
          <JoinCard code={code} publicUrl={publicUrl} t={t} big />
          {showCount && <JoinedChip n={participants} t={t} />}
        </div>
      ) : null;
      break;
    case 'multiple_choice': {
      const reveal = state.resultsVisible && !state.votingOpen;
      if (!visible) body = <Waiting count={total} t={t} />;
      else if (d.chart === 'columns') body = <ColumnChart slide={slide} results={results} theme={theme} revealCorrect={reveal} />;
      else if (d.chart === 'donut' || d.chart === 'pie') body = <DonutChart slide={slide} results={results} theme={theme} pie={d.chart === 'pie'} revealCorrect={reveal} />;
      else body = <BarChart slide={slide} results={results} theme={theme} revealCorrect={reveal} />;
      break;
    }
    case 'wordcloud':
      body = visible
        ? (results?.words?.length ? <WordCloud words={results.words} theme={theme} width={img && img.layout !== 'background' && img.layout !== 'top' ? 860 : 1480} height={img?.layout === 'top' ? 360 : 560} /> : <div className="ow-empty">{t('stage.noWords')}</div>)
        : <Waiting count={total} t={t} />;
      break;
    case 'open': {
      const items = (results?.items || []).filter((i) => i.status === 'approved');
      body = visible
        ? <OpenWall items={items} mode={state.openDisplay || d.display} spotlightId={state.spotlightId} t={t}
          showNames={d.askName !== 'off' && (state.showNames ?? d.showNames) !== false} />
        : <Waiting count={total} t={t} />;
      break;
    }
    case 'scale':
      body = visible ? <ScaleChart slide={slide} results={results} theme={theme} /> : <Waiting count={total} t={t} />;
      break;
    default:
      body = null;
  }

  const layoutClass = img ? `img-${img.layout}` : 'no-img';
  const contentLayout = slide.type === 'content' ? `cl-${d.layout}` : '';
  const titleBase = slide.type === 'welcome' ? 104 : slide.type === 'content' ? (d.layout === 'bignumber' ? 240 : 88) : 60;
  let titleFont = titleSize(d.title, titleBase);
  if (slide.type === 'welcome' && d.showQr && (!img || img.layout === 'background') && d.title) {
    // Next to the join card the title column is ~420px wide: never let a single word break mid-word.
    const longest = Math.max(...d.title.split(/\s+/).map((w) => w.length));
    titleFont = Math.min(titleFont, Math.floor(420 / (0.62 * longest)));
  }
  const showFooter = settings.showJoinBar !== false && slide.type !== 'welcome';

  return (
    <div className={`sv sv-${slide.type} ${layoutClass} ${contentLayout} ${theme?.logo ? 'has-logo' : ''} ${slide.type === 'welcome' && !d.showQr ? 'no-qr' : ''}`}>
      {img?.layout === 'background' && <div className="sv-bgimg" style={{ backgroundImage: `url("${img.url}")` }} />}
      {theme?.logo && <img className="sv-logo" src={theme.logo} alt="" />}
      <div className="sv-main">
        {img && img.layout !== 'background' && <div className="sv-img"><img src={img.url} alt="" /></div>}
        <div className="sv-content">
          <header className="sv-head">
            {slide.type === 'content' && d.layout === 'quote' && <span className="sv-quote-mark">“</span>}
            <h1 className={`sv-title ${!d.title ? 'placeholder' : ''}`} style={{ fontSize: titleFont }}>
              {d.title || (question ? t('stage.placeholderQuestion') : t('stage.placeholderTitle'))}
            </h1>
            {d.description && <p className="sv-desc">{d.description}</p>}
            {slide.type === 'welcome' && !d.showQr && showCount && <JoinedChip n={participants} t={t} />}
            {slide.type === 'welcome' && presentation?.presenter && <PresenterCard presenter={presentation.presenter} />}
          </header>
          {body && <div className="sv-body">{body}</div>}
        </div>
      </div>
      {state.timerEndsAt && <TimerBadge endsAt={state.timerEndsAt} offset={offset} total={d.timer} />}
      {showFooter && (
        <footer className="sv-footer">
          <span className="sv-join">
            <Smartphone size={22} />
            {t('stage.joinBar', { host: hostOf(publicUrl) })} <strong>{formatCode(code)}</strong>
          </span>
          <span className="sv-counts">
            {question && <span className="sv-count" title={t('stage.responses', { n: total })}><CheckCircle2 size={22} /> {total}</span>}
            {showCount && <span className="sv-count muted"><Users size={22} /> {participants}</span>}
          </span>
        </footer>
      )}
      {settings.progressBar !== false && slideCount > 1 && (
        <div className="sv-progress" style={{ width: `${((slideIndex + 1) / slideCount) * 100}%` }} />
      )}
      {state.qrVisible && (
        <div className="sv-qr-overlay"><JoinCard code={code} publicUrl={publicUrl} t={t} big /></div>
      )}
    </div>
  );
}

export function ReactionsLayer({ reactions }) {
  return (
    <div className="reactions-layer" aria-hidden>
      {reactions.map((r) => (
        <span key={r.id} className="reaction" style={{ left: `${r.x}%`, '--drift': `${r.drift}px` }}>{r.emoji}</span>
      ))}
    </div>
  );
}

export function useFontsLoaded() {
  const [ok, setOk] = useState(false);
  useEffect(() => { document.fonts?.ready.then(() => setOk(true)); }, []);
  return ok;
}
