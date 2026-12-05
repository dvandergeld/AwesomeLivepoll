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

/** Leesbare tekstkleur (bijna zwart of wit) op een gegeven achtergrondkleur (#rrggbb). */
export function readableOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#fff';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Contrast met wit vs. met #111827 (L≈0.012): kies de hoogste.
  return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.062) ? '#fff' : '#111827';
}

export const formatCode = (code) => (code ? `${code.slice(0, 3)} ${code.slice(3)}` : '');

/** Weergavenaam van een thema: ingebouwde thema's worden vertaald. */
export const themeName = (theme, t) => (theme?.builtin ? t(`themeNames.${theme.id}`) : theme?.name || '');
