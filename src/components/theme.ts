import { Platform, type TextStyle } from 'react-native';

// WTW design tokens. Use these (and the components in this folder) instead of raw values,
// Brand headings and kit controls use the named Poppins faces below (not synthetic
// fontWeight overrides). Opt-in social/conversation body styles use native system
// text and numeric weights; keep those separate from the Poppins type presets.

export const colors = {
  bg: '#0C0C0E',
  card: '#1B1B1E',
  cardHi: '#262629',
  text: '#F6F5F2',
  muted: '#AAA8AE',
  border: '#303034',
  primary: '#FF4F6D',
  secondaryAccent: '#9FA8FF',
  primaryText: '#FFFFFF',
  yes: '#2BD98B',
  maybe: '#4DA3FF',
  no: '#FF4D6D',
  danger: '#FF9A9A',
  dangerBg: '#30181E',
  infoBg: '#19191C',
  scrim: 'rgba(0,0,0,0.6)',
  photoShade: 'rgba(0,0,0,0.88)',
  photoText: '#FFFFFF',
  photoMuted: '#E0DDDA',
  transparent: 'transparent',
} as const;

/** Compatibility tuples for existing callers; primary actions now use solid coral. */
export const flame = [colors.primary, colors.primary] as const;
export const flameSoft = ['#FF4F6D20', '#FF4F6D20'] as const;

/** Loaded in app/_layout.tsx via @expo-google-fonts/poppins. */
export const fonts = {
  regular: 'Poppins_400Regular',
  medium: 'Poppins_500Medium',
  semibold: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
  black: 'Poppins_800ExtraBold',
} as const;

/** Poppins assets lack tabular alternates; use native tabular digits only for live counters. */
export const numeric: TextStyle = {
  fontFamily: Platform.select({ ios: 'System', android: 'sans-serif', default: 'system-ui' }),
  fontVariant: ['tabular-nums'],
};

/** Type scale (font size, line height). */
export const type = {
  title: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 40 },
  heading: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 28 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22 },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 22, pill: 999 } as const;

/** Minimum touch target: Apple HIG 44 pt (Material 48 dp). Every tappable kit element meets it. */
export const MIN_TARGET = Platform.OS === 'android' ? 48 : 44;

/** Demo group: seeded bot participants (see supabase/seed.sql) plus you. */
export const FRIENDS = [
  { name: 'Ava', color: '#FF7A45' },
  { name: 'Ben', color: '#4DA3FF' },
  { name: 'Cam', color: '#B57BFF' },
] as const;

/** Shared tab geometry: neutral rows, controls and photo treatments. */
export const surfaces = {
  line: { borderBottomWidth: 1, borderBottomColor: colors.border },
  control: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
} as const;

/** Opt-in Picks presentation. Existing kit defaults and other screens stay unchanged. */
export const picksTheme = {
  colors: {
    paper: colors.text,
    ink: colors.bg,
    speechBacking: '#742C3C',
    invitation: '#211B20',
    invitationControl: '#30252C',
    coralQuiet: '#34202A',
    monogram: '#32252D',
  },
  ui: { fontSize: 17, lineHeight: 24 },
  secondary: { fontSize: 14, lineHeight: 20 },
  section: { fontSize: 20, lineHeight: 27, fontWeight: '700' as const },
} as const;

/** Friends-only social list surfaces; kit and other screen defaults stay unchanged. */
export const friendsTheme = {
  surface: '#141416',
  message: '#2D1D25',
  identities: ['#63424B', '#414D63', '#574763', '#3E5852', '#665044'],
} as const;

/** Opt-in own Profile presentation. */
export const profileTheme = {
  avatarBacking: '#49303B',
  surface: '#18181B',
  memory: '#211B20',
} as const;

/** Conversation-only bubble surfaces. */
export const messageTheme = { incoming: colors.cardHi, outgoing: '#4C2835' } as const;
