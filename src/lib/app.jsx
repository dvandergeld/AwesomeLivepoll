import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { I18nContext, makeT } from './i18n.jsx';

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);


export function AppProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = laden
  const [settings, setSettings] = useState(null);

  const refresh = useCallback(async () => {
    const [me, s] = await Promise.all([api('/auth/me').catch(() => ({ user: null })), api('/settings').catch(() => ({}))]);
    setUser(me.user);
    setSettings(s);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => { if (settings?.appName) document.title = settings.appName; }, [settings?.appName]);
  useEffect(() => {
    const link = document.querySelector('link[rel="icon"]');
    if (link) link.href = settings?.appLogo || '/favicon.svg';
  }, [settings?.appLogo]);

  const lang = user?.locale || settings?.defaultLanguage || 'en';
  const i18n = useMemo(() => ({ lang, t: makeT(lang) }), [lang]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const value = useMemo(() => ({ user, setUser, settings, setSettings, refresh }), [user, settings, refresh]);
  return (
    <AppContext.Provider value={value}>
      <I18nContext.Provider value={i18n}>{children}</I18nContext.Provider>
    </AppContext.Provider>
  );
}
