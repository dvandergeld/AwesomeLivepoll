import { FONTS, onColor, isDark } from '../../shared/themes.js';

/** Zet een thema om naar CSS custom properties voor de presentatie/deelnemersweergave. */
export function themeVars(theme) {
  if (!theme) return {};
  const vars = {
    '--t-bg': theme.bg,
    '--t-bg2': theme.bg2 || theme.bg,
    '--t-text': theme.text,
    '--t-accent': theme.accent,
    '--t-on-accent': onColor(theme.accent),
    '--t-font': FONTS[theme.font]?.css || FONTS.inter.css,
    '--t-surface': isDark(theme.bg) ? 'rgba(255,255,255,0.08)' : 'rgba(17,24,39,0.05)',
    '--t-line': isDark(theme.bg) ? 'rgba(255,255,255,0.16)' : 'rgba(17,24,39,0.12)',
    '--t-muted': isDark(theme.bg) ? 'rgba(255,255,255,0.68)' : 'rgba(17,24,39,0.62)',
    '--t-bg-image': theme.bgImage ? `url("${theme.bgImage}")` : 'none',
    colorScheme: isDark(theme.bg) ? 'dark' : 'light',
  };
  (theme.chart || []).forEach((c, i) => { vars[`--c${i}`] = c; });
  return vars;
}

export const chartColor = (theme, i) => {
  const list = theme?.chart?.length ? theme.chart : ['#4F46E5'];
  return list[i % list.length];
};

export const formatCode = (code) => (code ? `${code.slice(0, 3)} ${code.slice(3)}` : '');
