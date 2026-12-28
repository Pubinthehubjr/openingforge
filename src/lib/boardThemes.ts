/**
 * Board colours to choose from. All are our own: never copy the palettes or names of another chess site or
 * app (see src/theme.ts).
 */
export const BOARD_THEMES = [
  { id: 'slate', name: 'Slate', light: '#DCE3EA', dark: '#7F96AB' },
  { id: 'plum', name: 'Plum', light: '#E9E1F0', dark: '#8E7AAE' },
  { id: 'clay', name: 'Clay', light: '#F3DFD6', dark: '#BC7B68' },
  { id: 'lagoon', name: 'Lagoon', light: '#DCEDEC', dark: '#6BA3A6' },
  { id: 'graphite', name: 'Graphite', light: '#CDD1D6', dark: '#767D86' },
] as const;

export type BoardTheme = (typeof BOARD_THEMES)[number];

export const findTheme = (id: string): BoardTheme => BOARD_THEMES.find((t) => t.id === id) ?? BOARD_THEMES[0];
