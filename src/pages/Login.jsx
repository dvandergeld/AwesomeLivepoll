import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { LogIn, KeyRound } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/app.jsx';
import { useT } from '../lib/i18n.jsx';
import { Button, Field, Logo } from '../components/ui.jsx';

export function Showcase() {
  const bars = [62, 88, 41, 74];
  return (
    <div className="auth-showcase" aria-hidden>
      <div className="auth-showcase-card">
        <div className="sc-title" />
        <div className="sc-bars">
          {bars.map((h, i) => <div key={i} style={{ '--h': `${h}%`, '--d': `${i * 120}ms` }} />)}
        </div>
      </div>
      <div className="auth-bubbles">
        <span>👍</span><span>🎉</span><span>❤️</span>
      </div>
    </div>
  );
}

export default function Login({ setup = false }) {
  const { t } = useT();
  const { user, setUser, refresh, settings } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '', name: '', token: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(null);
  const next = params.get('next')?.startsWith('/') && !params.get('next').startsWith('//') ? params.get('next') : '/admin';

  useEffect(() => { api('/setup').then((r) => setNeedsSetup(r.needsSetup)).catch(() => setNeedsSetup(false)); }, []);
  useEffect(() => { if (user) navigate(next, { replace: true }); }, [user, navigate, next]);
  useEffect(() => {
    if (needsSetup === true && !setup) navigate('/setup', { replace: true });
    if (needsSetup === false && setup) navigate('/login', { replace: true });
  }, [needsSetup, setup, navigate]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (setup) {
        await api('/setup', { method: 'POST', body: { token: form.token, name: form.name, email: form.email, password: form.password } });
        await refresh();
      } else {
        const r = await api('/auth/login', { method: 'POST', body: { email: form.email, password: form.password } });
        setUser(r.user);
      }
    } catch (err) {
      setError(t(`errors.${err.code}`) !== `errors.${err.code}` ? t(`errors.${err.code}`) : t('errors.generic'));
    } finally { setBusy(false); }
  }

  return (
    <main className="auth">
      <div className="auth-panel">
        <Logo name={settings?.appName} logo={settings?.appLogo} />
        <form className="auth-form" onSubmit={submit}>
          <h1>{setup ? t('auth.setupTitle') : t('auth.title')}</h1>
          <p className="muted">{setup ? t('auth.setupIntro') : t('auth.intro')}</p>
          {setup && (
            <>
              <Field label={t('auth.setupToken')} hint={t('auth.setupTokenHint')}>
                <input className="input" value={form.token} onChange={set('token')} required autoComplete="off" spellCheck={false} />
              </Field>
              <Field label={t('common.name')}>
                <input className="input" value={form.name} onChange={set('name')} required autoComplete="name" />
              </Field>
            </>
          )}
          <Field label={t('common.email')}>
            <input className="input" type="email" value={form.email} onChange={set('email')} required autoComplete="username" autoFocus={!setup} />
          </Field>
          <Field label={t('common.password')} hint={setup ? t('auth.passwordHint') : undefined}>
            <input className="input" type="password" value={form.password} onChange={set('password')} required minLength={setup ? 10 : undefined}
              autoComplete={setup ? 'new-password' : 'current-password'} />
          </Field>
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          <Button type="submit" variant="primary" size="lg" icon={setup ? KeyRound : LogIn} loading={busy}>
            {setup ? t('auth.createAdmin') : t('auth.login')}
          </Button>
        </form>
        <Link to="/" className="auth-foot">{t('auth.participantLink')}</Link>
      </div>
      <div className="auth-art">
        <Showcase />
        <div className="auth-art-text">
          <h2>{t('auth.artTitle')}</h2>
          <p>{t('auth.artText')}</p>
        </div>
      </div>
    </main>
  );
}
