/**
 * PersonalOS – Design Tokens
 * Quelle: Design-Canvas „PersonalOS Design" (hell & dunkel).
 *  - Weißer Grund, fast schwarzer Text, eine Akzentfarbe (#1F4BFF hell, #7D97FF dunkel)
 *  - Große schmale Zahlen: Barlow Condensed, Fließtext: Inter
 *  - Kacheln: #F4F5F7, Radius 16, dünne Linien #E6E8EC statt Schatten
 */
export const colors = {
  // Basis
  bg: '#FFFFFF',
  card: '#F4F5F7',
  surface: '#F4F5F7',
  surfaceAlt: '#F4F5F7',
  tile: '#F4F5F7',
  border: '#E6E8EC',
  borderStrong: '#D5D9E0',

  // Text
  text: '#101216',
  textDim: '#5E6570',
  textFaint: '#8A9099',
  ink: '#101216',
  onAccent: '#FFFFFF',

  // Akzent – einzige Aktions-/Fortschrittsfarbe
  accent: '#1F4BFF',
  accentSoft: 'rgba(31,75,255,0.10)',
  accentMuted: '#C9D3FF',
  accentDark: '#7D97FF',
  infoBlue: '#1F4BFF',

  // Status
  success: '#0F5A2A',
  successSoft: '#E5F4EA',
  warning: '#8A5A00',
  danger: '#B42318',
  dangerSoft: '#FDECEA',

  // Kategorien – zurückhaltend, blau/neutral statt Regenbogen
  school: '#1F4BFF',
  sport: '#1F4BFF',
  strength: '#3E5FD8',
  run: '#2F6BE0',
  rowing: '#4C6FE6',
  sprint: '#6D86E8',
  nutrition: '#4B64C8',
  sleep: '#7D97FF',
  project: '#334E9E',
  leisure: '#7B8494',
  other: '#8A9099',

  // Widget (dunkle Kachel wie im Canvas)
  widgetBg: '#17191E',
  widgetText: '#F4F5F7',
  widgetMuted: '#9BA1AC',
  widgetAccent: '#7D97FF',
  widgetOnAccent: '#0C0D10',
} as const;

export type CategoryColor = typeof colors;

/** Schriftfamilien (expo-font, geladen in app/_layout.tsx) */
export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  num: 'BarlowCondensed_700Bold',
  numSemi: 'BarlowCondensed_600SemiBold',
} as const;

export const typography = {
  display: { fontFamily: fonts.bold, fontSize: 28, letterSpacing: -0.2 },
  title: { fontFamily: fonts.bold, fontSize: 22, letterSpacing: -0.1 },
  heading: { fontFamily: fonts.semibold, fontSize: 16 },
  body: { fontFamily: fonts.regular, fontSize: 15 },
  caption: { fontFamily: fonts.regular, fontSize: 13 },
  micro: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.4 },
} as const;

/** Abstände nur aus dieser Skala. */
export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

/** Bestehender Helfer (Legacy-Screens): 4er-Raster. */
export const spacing = (n: number) => n * 4;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  tile: 16,
  sheet: 24,
  full: 99,
} as const;
