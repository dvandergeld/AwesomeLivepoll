import { createContext, useContext } from 'react';
import nl from './locales/nl.js';
import en from './locales/en.js';

export const LANGUAGES = [{ id: 'nl', label: 'Nederlands' }, { id: 'en', label: 'English' }];
const dicts = { nl, en };

const lookup = (dict, key) => key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), dict);

export function translate(lang, key, vars) {
  let s = lookup(dicts[lang] || nl, key);
  if (s === undefined) s = lookup(nl, key);
  if (s === undefined) return key;
  if (typeof s === 'object' && vars && 'n' in vars) s = vars.n === 1 ? s.one : s.other;
  if (vars) s = String(s).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}
export const makeT = (lang) => (key, vars) => translate(lang, key, vars);

export const I18nContext = createContext({ lang: 'nl', t: makeT('nl') });
export const useT = () => useContext(I18nContext);
