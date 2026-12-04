// Ingebouwde thema's. Eigen thema's worden in de database opgeslagen met dezelfde vorm.
export const FONTS = {
  inter: { label: 'Inter', css: "'Inter Variable', system-ui, sans-serif" },
  grotesk: { label: 'Space Grotesk', css: "'Space Grotesk Variable', system-ui, sans-serif" },
  serif: { label: 'Fraunces', css: "'Fraunces Variable', Georgia, serif" },
  rounded: { label: 'Nunito', css: "'Nunito Variable', system-ui, sans-serif" },
};

export const BUILTIN_THEMES = [
  {
    id: 'helder', name: 'Helder', builtin: true, font: 'inter',
    bg: '#FFFFFF', bg2: '#EEF0FF', text: '#141A33', accent: '#4F46E5',
    chart: ['#4F46E5', '#06B6D4', '#F59E0B', '#EF4444', '#10B981', '#8B5CF6', '#EC4899', '#64748B'],
  },
  {
    id: 'nacht', name: 'Nacht', builtin: true, font: 'grotesk',
    bg: '#0B1020', bg2: '#1E2A5E', text: '#F4F6FF', accent: '#8B8DFF',
    chart: ['#8B8DFF', '#3DD6D0', '#FFB84D', '#FF6B8B', '#6EE7A8', '#C084FC', '#F9A8D4', '#94A3B8'],
  },
  {
    id: 'zonsondergang', name: 'Zonsondergang', builtin: true, font: 'grotesk',
    bg: '#2A0E4F', bg2: '#C2366B', text: '#FFF7F2', accent: '#FFD166',
    chart: ['#FFD166', '#FF8FAB', '#7AE7C7', '#9EB8FF', '#FFAA5C', '#E0AAFF', '#FFFFFF', '#F4A261'],
  },
  {
    id: 'oceaan', name: 'Oceaan', builtin: true, font: 'inter',
    bg: '#03273D', bg2: '#0B6E8A', text: '#ECFAFF', accent: '#7FDBFF',
    chart: ['#7FDBFF', '#FFD07F', '#9BF6B4', '#FF9AA2', '#C3B1FF', '#4FD1C5', '#FFFFFF', '#F6AD55'],
  },
  {
    id: 'bos', name: 'Bos', builtin: true, font: 'serif',
    bg: '#F4F1E8', bg2: '#E3EAD7', text: '#1E2B1F', accent: '#2F6B3B',
    chart: ['#2F6B3B', '#C9822B', '#6E9E5B', '#A34A3A', '#3C6E8F', '#B7A04A', '#7A5C99', '#5B6B5C'],
  },
  {
    id: 'pastel', name: 'Pastel', builtin: true, font: 'rounded',
    bg: '#FFF6EE', bg2: '#FDE8F1', text: '#2D2A32', accent: '#FF6B4A',
    chart: ['#FF6B4A', '#7B8CFF', '#3CC9A7', '#FFB627', '#E86FB4', '#5DB7DE', '#A98BFF', '#9AA0A6'],
  },
  {
    id: 'mono', name: 'Mono', builtin: true, font: 'grotesk',
    bg: '#111111', bg2: '#111111', text: '#FFFFFF', accent: '#E8FF59',
    chart: ['#E8FF59', '#FFFFFF', '#BDBDBD', '#8A8A8A', '#5E5E5E', '#D4E84F', '#EDEDED', '#707070'],
  },
];

export const DEFAULT_THEME_ID = 'helder';

const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHex = (v) => typeof v === 'string' && HEX.test(v);

/** Bepaalt of een kleur donker is (voor contrast van tekst op knoppen). */
export function isDark(hex) {
  if (!isHex(hex)) return false;
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55;
}

/** Leesbare tekstkleur op een gegeven achtergrond. */
export const onColor = (hex) => (isDark(hex) ? '#FFFFFF' : '#111111');
