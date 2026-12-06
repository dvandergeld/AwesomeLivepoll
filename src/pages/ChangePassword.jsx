import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { KeyRound, LogOut } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/app.jsx';
import { useT } from '../lib/i18n.jsx';
import { Button, Field, Logo } from '../components/ui.jsx';
import { Showcase } from './Login.jsx';

// Verplichte wachtwoordwijziging na inloggen met een tijdelijk wachtwoord.
export default function ChangePassword() {
  const { t } = useT();
  const { user, setUser, settings } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const raw = params.get('next');
  const next = raw?.startsWith('/') && !raw.startsWith('//') && raw !== '/change-password' ? raw : '/admin';
  const set = (k) => (e) => setPw((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (pw.next !== pw.confirm) return setError(t('settings.pwMismatch'));
    setBusy(true);
    try {
      const r = await api('/me/password', { method: 'POST', body: { current: pw.current, next: pw.next } });
      setUser(r.user);
      navigate(next, { replace: true });
    } catch (err) {
      const k = `errors.${err.code}`;
      setError(t(k) !== k ? t(k) : t('errors.generic'));
      setBusy(false);
    }
  }
  async function logout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
    navigate('/login', { replace: true });
  }

  return (
    <main className="auth">
      <div className="auth-panel">
        <Logo name={settings?.appName} logo={settings?.appLogo} />
        <form className="auth-form" onSubmit={submit}>
          <h1>{t('auth.changeTitle')}</h1>
          <p className="muted">{t('auth.changeIntro', { name: user.name })}</p>
          <input type="email" value={user.email} autoComplete="username" readOnly hidden />
          <Field label={t('auth.tempPassword')}>
            <input className="input" type="password" value={pw.current} onChange={set('current')} required autoComplete="current-password" autoFocus />
          </Field>
          <Field label={t('settings.newPassword')} hint={t('auth.passwordHint')}>
            <input className="input" type="password" value={pw.next} onChange={set('next')} required minLength={10} autoComplete="new-password" />
          </Field>
          <Field label={t('settings.confirmPassword')}>
            <input className="input" type="password" value={pw.confirm} onChange={set('confirm')} required minLength={10} autoComplete="new-password" />
          </Field>
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          <Button type="submit" variant="primary" size="lg" icon={KeyRound} loading={busy}>{t('auth.changeSubmit')}</Button>
        </form>
        <button type="button" className="auth-foot link-button" onClick={logout}><LogOut size={14} aria-hidden /> {t('auth.logoutInstead')}</button>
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
