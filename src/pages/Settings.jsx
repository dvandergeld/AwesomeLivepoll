import { useEffect, useMemo, useState } from 'react';
import { NavLink, useParams } from 'react-router-dom';
import { User, SlidersHorizontal, Palette, Users, Plus, Trash2, Copy, Pencil, ImagePlus, ShieldCheck, KeyRound, Camera, Lock, Info } from 'lucide-react';
import { api, uploadImage } from '../lib/api.js';
import { useT, LANGUAGES } from '../lib/i18n.jsx';
import { useApp } from '../lib/app.jsx';
import { FONTS } from '../../shared/themes.js';
import { rid, defaultSlideData } from '../../shared/slides.js';
import { sampleResults } from '../lib/sample.js';
import { themeName } from '../lib/theme.js';
import { Button, Field, Modal, Spinner, useConfirm, useToast, Segmented } from '../components/ui.jsx';
import { Stage, SlideView } from '../components/stage/Stage.jsx';

const errorText = (t, e) => {
  const k = `errors.${e.code}`;
  return t(k) !== k ? t(k) : t('errors.generic');
};

/* ---------------- Account ---------------- */
function Account() {
  const { t } = useT();
  const { user, setUser } = useApp();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [jobTitle, setJobTitle] = useState(user.jobTitle || '');
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [busy, setBusy] = useState(false);

  async function saveProfile(patch) {
    try { const r = await api('/me', { method: 'PATCH', body: patch }); setUser(r.user); toast(t('settings.saved')); } catch (e) { toast(errorText(t, e), 'error'); }
  }
  async function changePw(e) {
    e.preventDefault();
    if (pw.next !== pw.confirm) return toast(t('settings.pwMismatch'), 'error');
    setBusy(true);
    try { const r = await api('/me/password', { method: 'POST', body: { current: pw.current, next: pw.next } }); setUser(r.user); setPw({ current: '', next: '', confirm: '' }); toast(t('settings.pwChanged')); } catch (err) { toast(errorText(t, err), 'error'); }
    setBusy(false);
  }
  return (
    <div className="settings-cards">
      <section className="card">
        <h2>{t('settings.profile')}</h2>
        <div className="stack">
          <AvatarField user={user} onChange={(avatar) => saveProfile({ avatar })} />
          <Field label={t('common.name')}>
            <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== user.name && saveProfile({ name: name.trim() })} />
          </Field>
          <Field label={t('settings.jobTitle')} hint={t('settings.jobTitleHint')}>
            <input className="input" value={jobTitle} maxLength={80} placeholder={t('settings.jobTitlePlaceholder')} onChange={(e) => setJobTitle(e.target.value)}
              onBlur={() => jobTitle !== (user.jobTitle || '') && saveProfile({ jobTitle: jobTitle.trim() })} />
          </Field>
          <Field label={t('common.email')}><input className="input" value={user.email} disabled /></Field>
          <Field label={t('settings.interfaceLanguage')}>
            <Segmented value={user.locale} onChange={(locale) => saveProfile({ locale })} options={LANGUAGES.map((l) => ({ value: l.id, label: l.label }))} />
          </Field>
        </div>
      </section>
      <section className="card">
        <h2>{t('settings.changePassword')}</h2>
        <form className="stack" onSubmit={changePw}>
          <Field label={t('settings.currentPassword')}><input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required /></Field>
          <Field label={t('settings.newPassword')} hint={t('auth.passwordHint')}><input className="input" type="password" autoComplete="new-password" minLength={10} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required /></Field>
          <Field label={t('settings.confirmPassword')}><input className="input" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required /></Field>
          <div><Button type="submit" variant="primary" icon={KeyRound} loading={busy}>{t('settings.changePassword')}</Button></div>
        </form>
      </section>
    </div>
  );
}

/* ---------------- Algemeen ---------------- */
function General() {
  const { t } = useT();
  const { settings, setSettings } = useApp();
  const toast = useToast();
  const [form, setForm] = useState(settings);
  const [themes, setThemes] = useState([]);
  useEffect(() => { api('/themes').then((r) => setThemes(r.themes)); }, []);
  async function save(e) {
    e.preventDefault();
    try { const r = await api('/settings', { method: 'PATCH', body: form }); setSettings(r); toast(t('settings.saved')); } catch (err) { toast(errorText(t, err), 'error'); }
  }
  return (
    <form className="card stack" onSubmit={save}>
      <h2>{t('settings.general')}</h2>
      <Field label={t('settings.appName')} hint={t('settings.appNameHint')}>
        <input className="input" value={form.appName} maxLength={40} onChange={(e) => setForm({ ...form, appName: e.target.value })} required />
      </Field>
      <Field label={t('settings.appLogo')} hint={t('settings.appLogoHint')}>
        <ImageSlot value={form.appLogo} onChange={(appLogo) => setForm({ ...form, appLogo })} label={t('common.upload')} />
      </Field>
      <Field label={t('settings.defaultLanguage')} hint={t('settings.defaultLanguageHint')}>
        <select className="input" value={form.defaultLanguage} onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value })}>
          {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
      </Field>
      <Field label={t('settings.defaultTheme')}>
        <select className="input" value={form.defaultThemeId} onChange={(e) => setForm({ ...form, defaultThemeId: e.target.value })}>
          {themes.map((th) => <option key={th.id} value={th.id}>{themeName(th, t)}</option>)}
        </select>
      </Field>
      <Field label={t('settings.publicUrl')} hint={form.publicUrlFromEnv ? t('settings.publicUrlEnv') : t('settings.publicUrlHint')}>
        <div className="input-icon">
          <input className="input" type="url" placeholder="https://poll.example.com" value={form.publicUrl || ''} disabled={form.publicUrlFromEnv}
            onChange={(e) => setForm({ ...form, publicUrl: e.target.value })} />
          {form.publicUrlFromEnv && <Lock size={16} />}
        </div>
      </Field>
      <div><Button type="submit" variant="primary">{t('common.save')}</Button></div>
    </form>
  );
}

function About() {
  const { t, lang } = useT();
  const { settings } = useApp();
  const v = settings?.version;
  if (!v) return null;
  return (
    <section className="card about">
      <h2><Info size={18} /> {t('settings.about')}</h2>
      <dl className="about-list">
        <div><dt>{t('settings.version')}</dt><dd><span className="version-pill">v{v.version}</span></dd></div>
        <div><dt>{t('settings.commit')}</dt><dd className="mono">{v.commit || t('settings.localBuild')}</dd></div>
        {v.buildDate && <div><dt>{t('settings.buildDate')}</dt><dd>{new Date(v.buildDate).toLocaleString(lang)}</dd></div>}
        <div><dt>Node.js</dt><dd className="mono">{v.node}</dd></div>
      </dl>
    </section>
  );
}

function AvatarField({ user, onChange }) {
  const { t } = useT();
  const toast = useToast();
  const initials = user.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const pick = async (file) => {
    if (!file) return;
    try { onChange((await uploadImage(file)).url); } catch (e) { toast(errorText(t, e), 'error'); }
  };
  return (
    <div className="avatar-field">
      <label className="avatar-big" title={t('settings.photoUpload')}>
        {user.avatar ? <img src={user.avatar} alt="" /> : <span>{initials}</span>}
        <span className="avatar-overlay"><Camera size={20} /></span>
        <input type="file" hidden accept="image/png,image/jpeg,image/gif,image/webp" onChange={(e) => pick(e.target.files[0])} />
      </label>
      <div className="avatar-field-text">
        <strong>{t('settings.photo')}</strong>
        <span className="muted small">{t('settings.photoHint')}</span>
        {user.avatar && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>{t('common.remove')}</button>}
      </div>
    </div>
  );
}

/* ---------------- Thema's ---------------- */
function ColorInput({ value, onChange, label }) {
  return (
    <label className="color-input" title={label}>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} aria-label={label} />
      <input className="input mono" value={value} maxLength={7} onChange={(e) => onChange(e.target.value)} aria-label={label} />
    </label>
  );
}

function ImageSlot({ value, onChange, label }) {
  const { t } = useT();
  const toast = useToast();
  const pick = async (file) => {
    if (!file) return;
    try { onChange((await uploadImage(file)).url); } catch (e) { toast(errorText(t, e), 'error'); }
  };
  return (
    <div className="image-slot">
      {value ? <img src={value} alt="" /> : <span className="image-slot-empty"><ImagePlus size={18} /></span>}
      <label className="btn btn-ghost btn-sm">
        {value ? t('common.change') : label}
        <input type="file" hidden accept="image/png,image/jpeg,image/gif,image/webp" onChange={(e) => pick(e.target.files[0])} />
      </label>
      {value && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>{t('common.remove')}</button>}
    </div>
  );
}

function ThemeEditor({ initial, onClose, onSaved }) {
  const { t } = useT();
  const toast = useToast();
  const [th, setTh] = useState(initial);
  const [previewType, setPreviewType] = useState('multiple_choice');
  const [busy, setBusy] = useState(false);
  const set = (patch) => setTh((x) => ({ ...x, ...patch }));
  const valid = /^#[0-9a-f]{6}$/i;
  const ok = th.name.trim() && [th.bg, th.bg2, th.text, th.accent, ...th.chart].every((c) => valid.test(c));

  const preview = useMemo(() => {
    const data = defaultSlideData(previewType);
    if (previewType === 'multiple_choice') {
      data.title = t('settings.previewQuestion');
      data.options = ['A', 'B', 'C', 'D'].map((l) => ({ id: rid(), label: `${t('editor.option')} ${l}` }));
      data.chart = 'columns';
    } else data.title = t('settings.previewWords');
    const slide = { id: 'preview', type: previewType, data };
    return { slide, results: sampleResults(slide) };
  }, [previewType, t]);

  async function save() {
    setBusy(true);
    const body = { name: th.name, font: th.font, bg: th.bg, bg2: th.bg2, text: th.text, accent: th.accent, chart: th.chart, bgImage: th.bgImage || null, logo: th.logo || null };
    try {
      await api(th.id ? `/themes/${th.id}` : '/themes', { method: th.id ? 'PUT' : 'POST', body });
      toast(t('settings.saved'));
      onSaved();
    } catch (e) { toast(errorText(t, e), 'error'); }
    setBusy(false);
  }

  return (
    <Modal open onClose={onClose} title={th.id ? t('settings.editTheme') : t('settings.newTheme')} width={1100}
      footer={<><Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={save} loading={busy} disabled={!ok}>{t('common.save')}</Button></>}>
      <div className="theme-editor">
        <div className="stack">
          <Field label={t('common.name')}><input className="input" value={th.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label={t('settings.font')}>
            <select className="input" value={th.font} onChange={(e) => set({ font: e.target.value })}>
              {Object.entries(FONTS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
            </select>
          </Field>
          <div className="grid-2">
            <Field label={t('settings.background')}><ColorInput value={th.bg} onChange={(bg) => set({ bg })} label={t('settings.background')} /></Field>
            <Field label={t('settings.gradient')}><ColorInput value={th.bg2} onChange={(bg2) => set({ bg2 })} label={t('settings.gradient')} /></Field>
            <Field label={t('settings.textColor')}><ColorInput value={th.text} onChange={(text) => set({ text })} label={t('settings.textColor')} /></Field>
            <Field label={t('settings.accent')}><ColorInput value={th.accent} onChange={(accent) => set({ accent })} label={t('settings.accent')} /></Field>
          </div>
          <Field label={t('settings.chartColors')}>
            <div className="palette">
              {th.chart.map((c, i) => (
                <label key={i} className="palette-swatch" style={{ background: valid.test(c) ? c : '#ccc' }} title={c}>
                  <input type="color" value={valid.test(c) ? c : '#cccccc'} onChange={(e) => set({ chart: th.chart.map((x, k) => (k === i ? e.target.value.toUpperCase() : x)) })} />
                </label>
              ))}
            </div>
          </Field>
          <Field label={t('settings.bgImage')}><ImageSlot value={th.bgImage} onChange={(bgImage) => set({ bgImage })} label={t('common.upload')} /></Field>
          <Field label={t('settings.logo')} hint={t('settings.logoHint')}><ImageSlot value={th.logo} onChange={(logo) => set({ logo })} label={t('common.upload')} /></Field>
        </div>
        <div className="theme-preview">
          <Segmented size="sm" value={previewType} onChange={setPreviewType} options={[
            { value: 'multiple_choice', label: t('types.multiple_choice') }, { value: 'wordcloud', label: t('types.wordcloud') },
          ]} />
          <Stage theme={th} rounded>
            <SlideView slide={preview.slide} theme={th} results={preview.results} preview presentation={{ joinCode: '123456', settings: {} }} />
          </Stage>
        </div>
      </div>
    </Modal>
  );
}

function Themes() {
  const { t } = useT();
  const { user } = useApp();
  const confirm = useConfirm();
  const [themes, setThemes] = useState(null);
  const [editing, setEditing] = useState(null);
  const load = () => api('/themes').then((r) => setThemes(r.themes));
  useEffect(() => { load(); }, []);
  if (!themes) return <Spinner />;

  const copyOf = (th) => ({ ...th, id: undefined, builtin: false, name: `${themeName(th, t)} ${t('settings.copySuffix')}`, bgImage: th.bgImage || null, logo: th.logo || null });
  async function remove(th) {
    if (!(await confirm({ title: t('settings.deleteTheme'), message: t('settings.deleteThemeText', { name: th.name }), danger: true, confirmLabel: t('common.delete') }))) return;
    await api(`/themes/${th.id}`, { method: 'DELETE' });
    load();
  }
  const canEdit = (th) => !th.builtin && (user.role === 'admin' || th.ownerId === user.id);

  return (
    <div className="card">
      <div className="card-head">
        <div><h2>{t('nav.themes')}</h2><p className="muted">{t('settings.themesIntro')}</p></div>
        <Button variant="primary" icon={Plus} onClick={() => setEditing(copyOf(themes[0]))}>{t('settings.newTheme')}</Button>
      </div>
      <div className="theme-list">
        {themes.map((th) => (
          <div key={th.id} className="theme-row">
            <div className="theme-row-art" style={{ background: `linear-gradient(135deg, ${th.bg}, ${th.bg2})`, color: th.text, fontFamily: FONTS[th.font]?.css }}>
              <span>Aa</span>
              <span className="tsa-bars">{th.chart.slice(0, 5).map((c, i) => <i key={i} style={{ background: c, height: `${[60, 100, 40, 80, 55][i]}%` }} />)}</span>
            </div>
            <div className="theme-row-info">
              <strong>{themeName(th, t)}</strong>
              <span className="muted small">{th.builtin ? t('settings.builtin') : t('settings.custom')} · {FONTS[th.font]?.label}</span>
            </div>
            <div className="theme-row-actions">
              {canEdit(th) && <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setEditing({ ...th })}>{t('common.edit')}</Button>}
              <Button variant="ghost" size="sm" icon={Copy} onClick={() => setEditing(copyOf(th))}>{t('common.duplicate')}</Button>
              {canEdit(th) && <Button variant="ghost" size="sm" icon={Trash2} onClick={() => remove(th)} aria-label={t('common.delete')} />}
            </div>
          </div>
        ))}
      </div>
      {editing && <ThemeEditor initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

/* ---------------- Gebruikers ---------------- */
function UsersAdmin() {
  const { t } = useT();
  const { user } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [users, setUsers] = useState(null);
  const [form, setForm] = useState(null);
  const [resetFor, setResetFor] = useState(null);
  const [newPw, setNewPw] = useState('');
  const load = () => api('/users').then((r) => setUsers(r.users));
  useEffect(() => { load(); }, []);

  async function create(e) {
    e.preventDefault();
    try { await api('/users', { method: 'POST', body: form }); setForm(null); toast(t('settings.userCreated')); load(); } catch (err) { toast(errorText(t, err), 'error'); }
  }
  async function setRole(u, role) {
    try { await api(`/users/${u.id}`, { method: 'PATCH', body: { role } }); load(); } catch (err) { toast(errorText(t, err), 'error'); }
  }
  async function remove(u) {
    if (!(await confirm({ title: t('settings.deleteUser'), message: t('settings.deleteUserText', { name: u.name }), danger: true, confirmLabel: t('common.delete') }))) return;
    await api(`/users/${u.id}`, { method: 'DELETE' });
    load();
  }
  async function resetPw(e) {
    e.preventDefault();
    try { await api(`/users/${resetFor.id}`, { method: 'PATCH', body: { password: newPw } }); setResetFor(null); setNewPw(''); toast(t('settings.pwChanged')); load(); } catch (err) { toast(errorText(t, err), 'error'); }
  }
  if (!users) return <Spinner />;
  return (
    <div className="card">
      <div className="card-head">
        <div><h2>{t('nav.users')}</h2><p className="muted">{t('settings.usersIntro')}</p></div>
        <Button variant="primary" icon={Plus} onClick={() => setForm({ name: '', email: '', role: 'presenter', password: '' })}>{t('settings.addUser')}</Button>
      </div>
      <table className="table">
        <thead><tr><th>{t('common.name')}</th><th>{t('common.email')}</th><th>{t('settings.role')}</th><th><span className="sr-only">{t('common.actions')}</span></th></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>
                <span className="user-cell">
                  {u.avatar ? <img className="avatar" src={u.avatar} alt="" /> : <span className="avatar">{u.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase()}</span>}
                  <span><strong>{u.name}</strong>{u.id === user.id && <span className="badge soft">{t('settings.you')}</span>}{!!u.mustChangePassword && <span className="badge warn" title={t('settings.tempPasswordBadgeHint')}>{t('settings.tempPasswordBadge')}</span>}{u.jobTitle && <small className="muted">{u.jobTitle}</small>}</span>
                </span>
              </td>
              <td className="muted">{u.email}</td>
              <td>
                <select className="input input-sm" aria-label={t('settings.roleFor', { name: u.name })} value={u.role} disabled={u.id === user.id} onChange={(e) => setRole(u, e.target.value)}>
                  <option value="presenter">{t('settings.rolePresenter')}</option>
                  <option value="admin">{t('settings.roleAdmin')}</option>
                </select>
              </td>
              <td className="table-actions">
                <Button variant="ghost" size="sm" icon={KeyRound} onClick={() => setResetFor(u)} title={t('settings.resetPassword')} aria-label={t('settings.resetPassword')} />
                {u.id !== user.id && <Button variant="ghost" size="sm" icon={Trash2} onClick={() => remove(u)} aria-label={t('common.delete')} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Modal open={!!form} onClose={() => setForm(null)} title={t('settings.addUser')}>
        {form && (
          <form className="stack" onSubmit={create}>
            <Field label={t('common.name')}><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus /></Field>
            <Field label={t('common.email')}><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></Field>
            <Field label={t('settings.role')}>
              <Segmented value={form.role} onChange={(role) => setForm({ ...form, role })} options={[
                { value: 'presenter', label: t('settings.rolePresenter') }, { value: 'admin', label: t('settings.roleAdmin'), icon: ShieldCheck },
              ]} />
            </Field>
            <Field label={t('settings.tempPassword')} hint={t('settings.tempPasswordHint')}><input className="input" type="text" minLength={10} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required autoComplete="off" /></Field>
            <div className="modal-actions"><Button variant="ghost" onClick={() => setForm(null)}>{t('common.cancel')}</Button><Button type="submit" variant="primary">{t('settings.addUser')}</Button></div>
          </form>
        )}
      </Modal>
      <Modal open={!!resetFor} onClose={() => setResetFor(null)} title={t('settings.resetPasswordFor', { name: resetFor?.name })}>
        <form className="stack" onSubmit={resetPw}>
          <Field label={resetFor?.id === user.id ? t('settings.newPassword') : t('settings.tempPassword')} hint={resetFor?.id === user.id ? t('auth.passwordHint') : t('settings.tempPasswordHint')}><input className="input" type="text" minLength={10} value={newPw} onChange={(e) => setNewPw(e.target.value)} required autoFocus autoComplete="off" /></Field>
          <div className="modal-actions"><Button variant="ghost" onClick={() => setResetFor(null)}>{t('common.cancel')}</Button><Button type="submit" variant="primary">{t('common.save')}</Button></div>
        </form>
      </Modal>
    </div>
  );
}

export default function Settings() {
  const { t } = useT();
  const { user } = useApp();
  const { tab = 'account' } = useParams();
  const tabs = [
    { id: 'account', icon: User, label: t('nav.account') },
    ...(user.role === 'admin' ? [{ id: 'general', icon: SlidersHorizontal, label: t('settings.general') }] : []),
    { id: 'themes', icon: Palette, label: t('nav.themes') },
    ...(user.role === 'admin' ? [{ id: 'users', icon: Users, label: t('nav.users') }] : []),
  ];
  const active = tabs.some((x) => x.id === tab) ? tab : 'account';
  return (
    <div className="page settings">
      <div className="page-head"><h1>{t('nav.settings')}</h1></div>
      <div className="settings-layout">
        <nav className="side-tabs" aria-label={t('nav.settings')}>
          {tabs.map((x) => (
            <NavLink key={x.id} to={x.id === 'account' ? '/admin/settings' : `/admin/settings/${x.id}`} end className={active === x.id ? 'active' : ''}>
              <x.icon size={18} />{x.label}
            </NavLink>
          ))}
        </nav>
        <div className="settings-content">
          {active === 'account' && <div className="settings-cards"><Account />{user.role !== 'admin' && <About />}</div>}
          {active === 'general' && <div className="settings-cards"><General /><About /></div>}
          {active === 'themes' && <Themes />}
          {active === 'users' && <UsersAdmin />}
        </div>
      </div>
    </div>
  );
}
