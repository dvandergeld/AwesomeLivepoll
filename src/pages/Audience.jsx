import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Check, Clock, WifiOff, Eye, Lock, Pencil, Send } from 'lucide-react';
import { themeVars, chartColor } from '../lib/theme.js';
import { makeT } from '../lib/i18n.jsx';
import { useCountdown } from '../lib/hooks.js';
import { isQuestion, REACTIONS, LIMITS } from '../../shared/slides.js';
import PresenterCard from '../components/stage/PresenterCard.jsx';

const NAME_KEY = 'awesomelivepoll:name';
const savedName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };

function TimerPill({ endsAt, offset }) {
  const left = useCountdown(endsAt, offset);
  if (left == null) return null;
  const s = Math.ceil(left / 1000);
  return <span className={`aud-timer ${s <= 5 ? 'urgent' : ''}`}><Clock size={16} />{s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`}</span>;
}

/* ---------- Invoer per vraagtype ---------- */
function MultipleChoice({ slide, draft, setDraft, t }) {
  const { options, multiple, maxChoices } = slide.data;
  const chosen = draft?.choices || [];
  const toggle = (id) => {
    if (!multiple) return setDraft({ choices: [id] });
    if (chosen.includes(id)) return setDraft({ choices: chosen.filter((c) => c !== id) });
    if (chosen.length >= maxChoices) return;
    setDraft({ choices: [...chosen, id] });
  };
  return (
    <div className="aud-options" role={multiple ? 'group' : 'radiogroup'}>
      {multiple && <p className="aud-hint">{t('audience.chooseMax', { n: maxChoices })}</p>}
      {options.map((o, i) => {
        const on = chosen.includes(o.id);
        return (
          <button key={o.id} type="button" role={multiple ? 'checkbox' : 'radio'} aria-checked={on}
            className={`aud-option ${on ? 'on' : ''}`} onClick={() => toggle(o.id)} style={{ '--oc': `var(--c${i % 8})` }}>
            <span className={`aud-check ${multiple ? 'square' : ''}`}>{on && <Check size={16} strokeWidth={3} />}</span>
            <span>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function WordInput({ slide, draft, setDraft, t }) {
  const { maxWords, maxLength } = slide.data;
  const words = draft?.words || Array(maxWords).fill('');
  const set = (i, v) => { const next = [...words]; next[i] = v.slice(0, maxLength); setDraft({ words: next }); };
  return (
    <div className="aud-words">
      {Array.from({ length: maxWords }, (_, i) => (
        <div className="aud-field" key={i}>
          <input className="aud-input" value={words[i] || ''} maxLength={maxLength} autoFocus={i === 0}
            placeholder={maxWords > 1 ? t('audience.wordN', { n: i + 1 }) : t('audience.word')} onChange={(e) => set(i, e.target.value)}
            enterKeyHint={i === maxWords - 1 ? 'send' : 'next'} autoCapitalize="off" />
          <span className="aud-counter">{maxLength - (words[i] || '').length}</span>
        </div>
      ))}
    </div>
  );
}

function OpenInput({ slide, draft, setDraft, t }) {
  const max = slide.data.maxLength;
  const askName = slide.data.askName || 'off';
  const text = draft?.text || '';
  const name = draft?.name ?? (askName !== 'off' ? savedName() : '');
  const set = (patch) => setDraft({ text, name, ...patch });
  return (
    <>
      <div className="aud-field">
        <textarea className="aud-input aud-textarea" rows={5} value={text} maxLength={max} placeholder={t('audience.typeAnswer')}
          onChange={(e) => set({ text: e.target.value })} />
        <span className="aud-counter">{max - text.length}</span>
      </div>
      {askName !== 'off' && (
        <label className="aud-name">
          <span>{askName === 'required' ? t('audience.yourName') : t('audience.yourNameOptional')}</span>
          <input className="aud-input" value={name} maxLength={LIMITS.participantName} autoComplete="name" autoCapitalize="words"
            placeholder={t('audience.namePlaceholder')} onChange={(e) => set({ name: e.target.value })} />
        </label>
      )}
    </>
  );
}

function ScaleInput({ slide, draft, setDraft }) {
  const { statements, min, max, minLabel, maxLabel } = slide.data;
  const ratings = draft?.ratings || {};
  return (
    <div className="aud-scale">
      {statements.map((s) => (
        <fieldset key={s.id} className="aud-scale-item">
          <legend>{s.label}</legend>
          <div className="aud-scale-steps" style={{ '--steps': max - min + 1 }}>
            {Array.from({ length: max - min + 1 }, (_, k) => min + k).map((v) => (
              <button key={v} type="button" aria-pressed={ratings[s.id] === v} className={ratings[s.id] === v ? 'on' : ''}
                onClick={() => setDraft({ ratings: { ...ratings, [s.id]: v } })}>{v}</button>
            ))}
          </div>
          <div className="aud-scale-labels"><span>{minLabel}</span><span>{maxLabel}</span></div>
        </fieldset>
      ))}
    </div>
  );
}

function isComplete(slide, draft) {
  if (!draft) return false;
  switch (slide.type) {
    case 'multiple_choice': return draft.choices?.length > 0;
    case 'wordcloud': return draft.words?.some((w) => w.trim());
    case 'open': return draft.text?.trim().length > 0 && (slide.data.askName !== 'required' || (draft.name ?? savedName()).trim().length > 0);
    case 'scale': return Object.keys(draft.ratings || {}).length === slide.data.statements.length;
    default: return false;
  }
}

function cleanDraft(slide, draft) {
  if (slide.type === 'wordcloud') return { words: draft.words.map((w) => w.trim()).filter(Boolean) };
  if (slide.type === 'open') {
    if ((slide.data.askName || 'off') === 'off') return { text: draft.text };
    const name = (draft.name ?? savedName()).trim();
    try { localStorage.setItem(NAME_KEY, name); } catch { /* privémodus */ }
    return name ? { text: draft.text, name } : { text: draft.text };
  }
  return draft;
}

/* ---------- Resultaten op telefoon ---------- */
function PhoneResults({ slide, results, correct, theme }) {
  if (!results) return null;
  if (slide.type === 'multiple_choice') {
    const total = results.total || 0;
    return (
      <div className="aud-results">
        {slide.data.options.map((o, i) => {
          const n = results.counts?.[o.id] || 0;
          const p = total ? Math.round((n / total) * 100) : 0;
          return (
            <div key={o.id} className={`aud-res-row ${correct?.length && !correct.includes(o.id) ? 'dim' : ''}`}>
              <div className="aud-res-top"><span>{correct?.includes(o.id) && <Check size={14} strokeWidth={3} />} {o.label}</span><strong>{p}%</strong></div>
              <div className="aud-res-track"><div style={{ width: `${p}%`, background: chartColor(theme, i) }} /></div>
            </div>
          );
        })}
      </div>
    );
  }
  if (slide.type === 'wordcloud') {
    return <div className="aud-chips">{results.words.slice(0, 15).map((w, i) => <span key={w.word} style={{ color: chartColor(theme, i) }}>{w.word} <small>{w.count}</small></span>)}</div>;
  }
  if (slide.type === 'open') {
    return <ul className="aud-open-list">{results.items.slice(-10).reverse().map((i) => <li key={i.id}>{i.text}{i.name && <small> — {i.name}</small>}</li>)}</ul>;
  }
  if (slide.type === 'scale') {
    return (
      <div className="aud-results">
        {slide.data.statements.map((s, i) => {
          const st = results.stats?.[s.id];
          const p = st?.avg != null ? ((st.avg - slide.data.min) / (slide.data.max - slide.data.min)) * 100 : 0;
          return (
            <div key={s.id} className="aud-res-row">
              <div className="aud-res-top"><span>{s.label}</span><strong>{st?.avg != null ? st.avg.toFixed(1) : '–'}</strong></div>
              <div className="aud-res-track"><div style={{ width: `${p}%`, background: chartColor(theme, i) }} /></div>
            </div>
          );
        })}
      </div>
    );
  }
  return null;
}

/* ---------- Pagina ---------- */
export default function Audience() {
  const { pid } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [connected, setConnected] = useState(true);
  const [draft, setDraft] = useState(null);
  const [editing, setEditing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [justSent, setJustSent] = useState(false);
  const [cooldown, setCooldown] = useState(false);
  const socketRef = useRef(null);
  const offset = useRef(0);

  useEffect(() => {
    const socket = io({ auth: { role: 'audience', presentationId: pid }, transports: ['websocket', 'polling'] });
    socketRef.current = socket;
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (e) => {
      setConnected(false);
      if (e.message === 'unauthorized' || e.message === 'not_found') navigate('/', { replace: true });
    });
    socket.on('state', (s) => { offset.current = s.serverNow - Date.now(); setData(s); });
    socket.on('results', ({ slideId, results }) => setData((d) => (d && d.slide?.id === slideId ? { ...d, results } : d)));
    return () => socket.disconnect();
  }, [pid, navigate]);

  const slideId = data?.slide?.id;
  useEffect(() => { setDraft(null); setEditing(false); setError(''); setJustSent(false); }, [slideId]);

  const lang = data?.presentation?.language || 'nl';
  const t = useMemo(() => makeT(lang), [lang]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const theme = data?.theme;
  useEffect(() => {
    if (!theme) return undefined;
    const meta = document.querySelector('meta[name="theme-color"]');
    const prev = meta?.content;
    if (meta) meta.content = theme.bg;
    return () => { if (meta && prev) meta.content = prev; };
  }, [theme]);

  function submit(e) {
    e?.preventDefault();
    if (!isComplete(data.slide, draft) || sending) return;
    setSending(true); setError('');
    socketRef.current.timeout(8000).emit('answer', { slideId, value: cleanDraft(data.slide, draft) }, (err, res) => {
      setSending(false);
      if (err) return setError(t('audience.errorNetwork'));
      if (res?.error) return setError(t(`audience.err_${res.error}`));
      navigator.vibrate?.(30);
      setData((d) => ({ ...d, myResponse: res.myResponse }));
      setEditing(false);
      setJustSent(true);
    });
  }

  function react(emoji) {
    if (cooldown) return;
    socketRef.current.emit('react', { emoji });
    navigator.vibrate?.(10);
    setCooldown(true);
    setTimeout(() => setCooldown(false), 700);
  }

  if (!data) {
    return <div className="aud aud-loading"><div className="aud-pulse" /></div>;
  }

  const { slide, state, myResponse, results } = data;
  const question = slide && isQuestion(slide.type);
  const answered = Boolean(myResponse) && !editing;
  let content;

  if (!state.presenting) {
    content = (
      <div className="aud-center">
        <div className="aud-dots"><span /><span /><span /></div>
        <h2>{t('audience.waitingTitle')}</h2>
        <p>{t('audience.waitingText')}</p>
      </div>
    );
  } else if (!slide || !question) {
    content = (
      <div className="aud-center">
        <div className="aud-eye"><Eye size={34} /></div>
        {slide?.data?.title && <h2>{slide.data.title}</h2>}
        <p>{t('audience.lookAtScreen')}</p>
        {slide?.type === 'welcome' && data.presentation.presenter && <PresenterCard presenter={data.presentation.presenter} compact />}
      </div>
    );
  } else if (answered) {
    content = (
      <div className="aud-done">
        <div className={`aud-done-badge ${justSent ? 'pop' : ''}`}><Check size={40} strokeWidth={3} /></div>
        <h2>{t('audience.thanks')}</h2>
        <p>{results ? t('audience.resultsBelow') : t('audience.answerReceived')}</p>
        {slide.data.allowChange && state.votingOpen && (
          <button className="aud-link" type="button" onClick={() => { setDraft(myResponse); setEditing(true); setJustSent(false); }}>
            <Pencil size={16} /> {t('audience.change')}
          </button>
        )}
        {results && <PhoneResults slide={slide} results={results} correct={data.correct} theme={theme} />}
      </div>
    );
  } else if (!state.votingOpen) {
    content = (
      <div className="aud-center">
        <div className="aud-eye"><Lock size={30} /></div>
        <h2>{slide.data.title}</h2>
        <p>{t('audience.closed')}</p>
        {results && <PhoneResults slide={slide} results={results} correct={data.correct} theme={theme} />}
      </div>
    );
  } else {
    const Input = { multiple_choice: MultipleChoice, wordcloud: WordInput, open: OpenInput, scale: ScaleInput }[slide.type];
    content = (
      <form className="aud-form" onSubmit={submit}>
        {slide.data.image?.url && <img className="aud-img" src={slide.data.image.url} alt="" />}
        <h1 className="aud-question">{slide.data.title}</h1>
        {slide.data.description && <p className="aud-desc">{slide.data.description}</p>}
        <Input slide={slide} draft={draft} setDraft={setDraft} t={t} />
        {error && <div className="aud-error" role="alert">{error}</div>}
        <button className="aud-submit" type="submit" disabled={!isComplete(slide, draft) || sending}>
          {sending ? t('audience.sending') : <><Send size={18} /> {t('audience.submit')}</>}
        </button>
      </form>
    );
  }

  return (
    <div className={`aud ${data.presentation.reactions && state.presenting ? 'has-reactions' : ''}`} style={themeVars(theme)}>
      <header className="aud-header">
        {theme?.logo ? <img className="aud-logo" src={theme.logo} alt="" /> : <span className="aud-title">{data.presentation.title}</span>}
        <div className="aud-header-right">
          {state.presenting && <TimerPill endsAt={state.timerEndsAt} offset={offset.current} />}
          {state.presenting && data.slideCount > 1 && <span className="aud-step">{data.slideIndex + 1}/{data.slideCount}</span>}
        </div>
      </header>
      {!connected && <div className="aud-offline"><WifiOff size={16} /> {t('audience.offline')}</div>}
      <main className="aud-main" key={slideId || 'none'}>{content}</main>
      {data.presentation.reactions && state.presenting && (
        <nav className="aud-reactions" aria-label={t('audience.reactions')}>
          {REACTIONS.map((e) => <button key={e} type="button" onClick={() => react(e)} disabled={cooldown} aria-label={e}>{e}</button>)}
        </nav>
      )}
    </div>
  );
}
