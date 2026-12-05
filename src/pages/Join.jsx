import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowRight, Loader2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/app.jsx';
import { useT } from '../lib/i18n.jsx';
import { Logo } from '../components/ui.jsx';

export default function Join() {
  const { t } = useT();
  const { settings } = useApp();
  const { code: urlCode } = useParams();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const tried = useRef(false);

  async function join(raw) {
    const clean = String(raw).replace(/\D/g, '');
    if (clean.length !== 6) { setError(t('join.invalid')); return; }
    setBusy(true); setError('');
    try {
      const r = await api('/join', { method: 'POST', body: { code: clean } });
      navigate(`/live/${r.presentationId}`, { replace: true });
    } catch (e) {
      setError(e.code === 'rate_limited' ? t('errors.rate_limited') : t('join.notFound'));
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  useEffect(() => {
    if (urlCode && !tried.current) { tried.current = true; setCode(urlCode); join(urlCode); }
  }, [urlCode]); // eslint-disable-line

  const display = code.replace(/\D/g, '').slice(0, 6).replace(/^(\d{3})(\d)/, '$1 $2');

  return (
    <div className="join-page">
      <div className="join-blob a" /><div className="join-blob b" />
      <header className="join-header"><Logo name={settings?.appName} logo={settings?.appLogo} /></header>
      <main className="join-main">
        <form className="join-box" onSubmit={(e) => { e.preventDefault(); join(code); }}>
          <h1>{t('join.title')}</h1>
          <p>{t('join.subtitle')}</p>
          <input
            ref={inputRef}
            className={`join-input ${error ? 'has-error' : ''}`}
            inputMode="numeric" autoComplete="one-time-code" placeholder="123 456" aria-label={t('join.codeLabel')}
            value={display} autoFocus={!urlCode}
            onChange={(e) => { setError(''); const v = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(v); if (v.length === 6) join(v); }}
          />
          <div className="join-error" role="alert">{error}</div>
          <button className="join-submit" type="submit" disabled={busy || code.replace(/\D/g, '').length !== 6}>
            {busy ? <Loader2 className="spin" size={22} /> : <>{t('join.submit')} <ArrowRight size={22} /></>}
          </button>
        </form>
        <p className="join-privacy">{t('join.privacy')}</p>
      </main>
      <footer className="join-footer"><Link to="/login">{t('join.presenterLogin')}</Link></footer>
    </div>
  );
}
