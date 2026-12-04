import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { I18nContext, makeT } from './i18n.jsx';

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

const browserLang = () => (navigator.language?.toLowerCase().startsWith('nl') ? 'nl' : 'en');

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

  const lang = user?.locale || settings?.defaultLanguage || browserLang();
  const i18n = useMemo(() => ({ lang, t: makeT(lang) }), [lang]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const value = useMemo(() => ({ user, setUser, settings, setSettings, refresh }), [user, settings, refresh]);
  return (
    <AppContext.Provider value={value}>
      <I18nContext.Provider value={i18n}>{children}</I18nContext.Provider>
    </AppContext.Provider>
  );
}
