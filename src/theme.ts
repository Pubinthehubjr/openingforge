// OpeningForge design tokens. Every screen takes its colours, spacing, corner radii and text styles
// from here, so the app looks like one product. The board colours are our own: Chess.com's API
// guidance names board colour palettes as its IP, so never copy another site's board theme.

export const colors = {
  bg: '#0E1012',
  card: '#171A1E',
  cardAlt: '#20242A',
  border: '#2A2F36',
  text: '#F1F3F5',
  muted: '#8D96A0',
  faint: '#5B636C',
  accent: '#E8A33D',
  accentSoft: 'rgba(232, 163, 61, 0.14)',
  onAccent: '#1B1206',
  good: '#4CAF7A',
  goodSoft: 'rgba(76, 175, 122, 0.16)',
  bad: '#E5534B',
  badSoft: 'rgba(229, 83, 75, 0.16)',
  white: '#FFFFFF',
  black: '#000000',
  // Board. The squares' colours are in src/lib/boardThemes.ts.
  selected: 'rgba(232, 163, 61, 0.55)',
  lastMove: 'rgba(232, 163, 61, 0.38)',
  target: 'rgba(14, 16, 18, 0.35)',
  arrow: '#E8A33D',
  /** Arrows for saved moves: darker than `good`, to show up on both square colours. */
  savedArrow: '#23784A',
  wrong: 'rgba(229, 83, 75, 0.6)',
  right: 'rgba(76, 175, 122, 0.6)',
};

/** Spacing scale in points; `page` is every page's side margin. Use these instead of one-off numbers. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, page: 20, xl: 24, xxl: 32 } as const;

export const radius = { sm: 10, md: 14, lg: 20, xl: 26, pill: 999 } as const;

export const type = {
  largeTitle: { fontSize: 30, fontWeight: '700', letterSpacing: -0.7, color: colors.text },
  title: { fontSize: 22, fontWeight: '700', letterSpacing: -0.3, color: colors.text },
  headline: { fontSize: 17, fontWeight: '600', color: colors.text },
  body: { fontSize: 15, lineHeight: 21, color: colors.text },
  callout: { fontSize: 14, lineHeight: 19, color: colors.muted },
  /** Small labels inside cards. */
  caption: { fontSize: 13, fontWeight: '600', color: colors.muted },
  number: { fontSize: 44, fontWeight: '700', letterSpacing: -1.5, color: colors.text, fontVariant: ['tabular-nums'] },
} as const;
