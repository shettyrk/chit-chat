/**
 * Design tokens.
 *
 * The previous app kept a single 957-line `styles.js` where every screen's
 * styles and every colour literal lived together. Screens now own their own
 * StyleSheet and pull shared values from here.
 */

export const palette = {
  brand: '#25d366',
  brandDark: '#128c7e',
  accent: '#34b7f1',
  danger: '#ea4335',

  background: '#f0f2f5',
  surface: '#ffffff',
  surfaceMuted: '#f7f8fa',
  bubbleOwn: '#d9fdd3',
  bubbleOther: '#ffffff',

  text: '#111b21',
  textMuted: '#667781',
  textInverse: '#ffffff',
  border: '#e4e6eb',

  callBackground: '#0b141a',
  overlay: 'rgba(11, 20, 26, 0.72)',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 18,
  pill: 999,
} as const;

export const typography = {
  title: { fontSize: 20, fontWeight: '700' },
  heading: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 15, fontWeight: '400' },
  caption: { fontSize: 12, fontWeight: '400' },
} as const;
