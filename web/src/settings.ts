/** Everything the user can customise. Persisted per user on the server (PUT /api/me/settings) and cached locally. */
export interface ThemeColors { bg: string; surface: string; text: string; muted: string; accent: string; dark: boolean }
export type Density = 'compact' | 'cozy' | 'comfortable';
export type Motion = 'none' | 'subtle' | 'full';
export type BackgroundKind = 'solid' | 'gradient' | 'aurora' | 'mesh' | 'particles' | 'image';
export type CardStyle = 'flat' | 'elevated' | 'outlined' | 'glass';
export type Lang = 'en' | 'bg';

export interface Settings {
  theme: string;
  custom: ThemeColors;
  accent: string | null;
  font: string;
  density: Density;
  radius: number;
  motion: Motion;
  background: BackgroundKind;
  gradient: number;
  image: string | null;
  imageBlur: number;
  imageDim: number;
  glass: boolean;
  cardStyle: CardStyle;
  lang: Lang;
}

export const THEMES: Record<string, ThemeColors & { label: string }> = {
  midnight: { label: 'Midnight', dark: true, bg: '#0b0d17', surface: '#151829', text: '#e8eaf6', muted: '#8b90b0', accent: '#8b5cf6' },
  daylight: { label: 'Daylight', dark: false, bg: '#f4f5fb', surface: '#ffffff', text: '#161a2b', muted: '#5f6580', accent: '#4f46e5' },
  nord: { label: 'Nord', dark: true, bg: '#242933', surface: '#2e3440', text: '#eceff4', muted: '#9aa5b8', accent: '#88c0d0' },
  sakura: { label: 'Sakura', dark: false, bg: '#fdf2f6', surface: '#ffffff', text: '#3b1d2b', muted: '#8a5a70', accent: '#db2777' },
  ember: { label: 'Ember', dark: true, bg: '#160f0c', surface: '#231915', text: '#f8ebe1', muted: '#b39a8a', accent: '#f97316' },
  forest: { label: 'Forest', dark: true, bg: '#0c1512', surface: '#14221d', text: '#e3f1ea', muted: '#8fb0a1', accent: '#34d399' },
  synthwave: { label: 'Synthwave', dark: true, bg: '#13072e', surface: '#1f0f45', text: '#fbe9ff', muted: '#b493d6', accent: '#ff2bd6' },
  paper: { label: 'Paper', dark: false, bg: '#f5f1e8', surface: '#fffdf8', text: '#2a2620', muted: '#77705f', accent: '#b45309' },
};

export const FONTS: Record<string, string> = {
  Inter: "'Inter Variable', system-ui, sans-serif",
  Manrope: "'Manrope Variable', system-ui, sans-serif",
  'Space Grotesk': "'Space Grotesk Variable', system-ui, sans-serif",
  Outfit: "'Outfit Variable', system-ui, sans-serif",
  Fraunces: "'Fraunces Variable', Georgia, serif",
  'JetBrains Mono': "'JetBrains Mono Variable', ui-monospace, monospace",
  System: 'system-ui, -apple-system, Segoe UI, sans-serif',
};

export const ACCENTS = ['#8b5cf6', '#6366f1', '#3b82f6', '#06b6d4', '#10b981', '#84cc16', '#f59e0b', '#f97316', '#ef4444', '#ec4899'];

export const GRADIENTS = [
  'linear-gradient(135deg, #1e1b4b 0%, #4c1d95 50%, #831843 100%)',
  'linear-gradient(135deg, #0f172a 0%, #0e7490 60%, #10b981 100%)',
  'linear-gradient(160deg, #fde68a 0%, #f472b6 50%, #8b5cf6 100%)',
  'linear-gradient(135deg, #e0e7ff 0%, #fce7f3 50%, #fef9c3 100%)',
  'radial-gradient(circle at 20% 20%, #312e81 0%, #0b0d17 60%)',
  'linear-gradient(120deg, #052e16 0%, #134e4a 50%, #1e3a8a 100%)',
];

export const DEFAULT_SETTINGS: Settings = {
  theme: 'midnight',
  custom: { dark: true, bg: '#101322', surface: '#1a1f36', text: '#eef0ff', muted: '#9097c0', accent: '#22d3ee' },
  accent: null,
  font: 'Inter',
  density: 'cozy',
  radius: 14,
  motion: 'full',
  background: 'aurora',
  gradient: 0,
  image: null,
  imageBlur: 6,
  imageDim: 40,
  glass: true,
  cardStyle: 'glass',
  lang: 'en',
};

/** Fills in missing keys (older saved settings) and drops unknown values. */
export function normalizeSettings(raw: unknown): Settings {
  const s = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? (raw as Partial<Settings>) : {}) };
  if (s.theme !== 'custom' && !THEMES[s.theme]) s.theme = DEFAULT_SETTINGS.theme;
  if (!FONTS[s.font]) s.font = DEFAULT_SETTINGS.font;
  s.radius = Math.min(28, Math.max(0, Number(s.radius) || 0));
  s.custom = { ...DEFAULT_SETTINGS.custom, ...s.custom };
  return s;
}

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** Mix two #rrggbb colours; t = 0 gives a, t = 1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const [x, y] = [hex(a), hex(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
/** WCAG relative luminance, used to pick readable text on the accent colour. */
export function luminance(h: string): number {
  const [r, g, b] = hex(h).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (l1 + 0.05) / (l2 + 0.05);
}

export function themeColors(s: Settings): ThemeColors {
  const base = s.theme === 'custom' ? s.custom : THEMES[s.theme];
  return { ...base, accent: s.accent ?? base.accent };
}

/** Pure: settings -> CSS custom properties. Applied to <html> by the app, tested on its own. */
export function cssVariables(s: Settings, reducedMotion = false): Record<string, string> {
  const t = themeColors(s);
  const motion = reducedMotion ? 'none' : s.motion;
  const pad = { compact: 8, cozy: 12, comfortable: 16 }[s.density];
  return {
    '--bg': t.bg,
    '--surface': t.surface,
    '--surface-2': mix(t.surface, t.text, 0.06),
    '--surface-3': mix(t.surface, t.text, 0.12),
    '--border': mix(t.surface, t.text, t.dark ? 0.14 : 0.12),
    '--text': t.text,
    '--muted': t.muted,
    '--accent': t.accent,
    '--accent-soft': `${t.accent}29`,
    '--accent-text': contrast(t.accent, '#ffffff') >= 3 ? '#ffffff' : '#111111',
    '--font': FONTS[s.font],
    '--radius': `${s.radius}px`,
    '--radius-sm': `${Math.round(s.radius * 0.6)}px`,
    '--pad': `${pad}px`,
    '--gap': `${pad * 0.75}px`,
    '--glass-alpha': s.glass ? (t.dark ? '0.55' : '0.6') : '1',
    '--blur': s.glass ? '18px' : '0px',
    '--shadow': t.dark ? '0 10px 30px -12px rgba(0,0,0,.6)' : '0 10px 30px -14px rgba(30,30,80,.25)',
    '--speed': motion === 'none' ? '0ms' : motion === 'subtle' ? '120ms' : '220ms',
    'color-scheme': t.dark ? 'dark' : 'light',
  };
}
