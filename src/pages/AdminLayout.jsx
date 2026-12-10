import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LayoutGrid, Settings as SettingsIcon, LogOut, ChevronDown, Palette, Users, Activity } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/app.jsx';
import { useT } from '../lib/i18n.jsx';
import { Logo, Menu, MenuItem } from '../components/ui.jsx';

export default function AdminLayout() {
  const { t } = useT();
  const { user, setUser, settings } = useApp();
  const navigate = useNavigate();
  const logout = async () => { await api('/auth/logout', { method: 'POST' }); setUser(null); navigate('/login'); };
  const initials = user.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="admin">
      <header className="topbar">
        <NavLink to="/admin" className="topbar-brand"><Logo name={settings?.appName} logo={settings?.appLogo} small /></NavLink>
        <nav className="topbar-nav" aria-label={t('nav.main')}>
          <NavLink to="/admin" end><LayoutGrid size={18} /><span>{t('nav.presentations')}</span></NavLink>
          <NavLink to="/admin/settings/themes"><Palette size={18} /><span>{t('nav.themes')}</span></NavLink>
          {user.role === 'admin' && <NavLink to="/admin/settings/users"><Users size={18} /><span>{t('nav.users')}</span></NavLink>}
          {user.role === 'admin' && <NavLink to="/admin/status"><Activity size={18} /><span>{t('nav.status')}</span></NavLink>}
          <NavLink to="/admin/settings" end><SettingsIcon size={18} /><span>{t('nav.settings')}</span></NavLink>
        </nav>
        <Menu trigger={({ toggle }) => (
          <button type="button" className="user-chip" onClick={toggle}>
            {user.avatar ? <img className="avatar" src={user.avatar} alt="" /> : <span className="avatar">{initials}</span>}
            <span className="user-chip-name">{user.name}</span>
            <ChevronDown size={16} />
          </button>
        )}>
          <div className="menu-head"><strong>{user.name}</strong><small>{user.email}</small></div>
          <MenuItem icon={SettingsIcon} onClick={() => navigate('/admin/settings')}>{t('nav.account')}</MenuItem>
          {user.role === 'admin' && <MenuItem icon={Users} onClick={() => navigate('/admin/settings/users')}>{t('nav.users')}</MenuItem>}
          <MenuItem icon={LogOut} onClick={logout}>{t('nav.logout')}</MenuItem>
        </Menu>
      </header>
      <main className="admin-main"><Outlet /></main>
    </div>
  );
}
