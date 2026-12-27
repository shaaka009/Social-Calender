import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

// Apple Large (default) text styles. Sizes are points.
const fontSize = {
  xs: 11,
  caption: 12,
  footnote: 13,
  sm: 15,
  callout: 16,
  md: 17,
  lg: 20,
  xl: 20,
  xxl: 22,
  title: 28,
  largeTitle: 34,
  // Monogram inside an avatar circle, not a reading style.
  display: 48,
};

// primary is the button fill. primaryDark is brand text and icons on a
// surface: the same orchid in light, a lighter one in dark, where the fill
// is too dim to read as type.
const lightColors = {
  primary: '#a43ba5',
  primaryDark: '#a43ba5',
  primaryLight: '#f9def8',
  selectedDay: '#d5cdd3',
  onPrimary: '#FFFFFF',
  dark: '#181517',
  darkLight: '#dcd5dc',
  gray: '#e6dfe5',
  text: '#353135',
  textLight: '#585358',
  textSecondary: '#585358',
  textDark: '#181517',
  placeholder: '#585358',
  border: '#dcd5dc',
  danger: '#b33736',
  error: '#b33736',
  rose: '#b33736',
  roseLight: '#eb827b',
  dangerLight: '#ffe2de',
  dangerText: '#b33736',
  success: '#1e7729',
  successText: '#1e7729',
  warning: '#a34d00',
  warningText: '#a34d00',
  background: '#fefafe',
  backgroundSecondary: '#f6f2f6',
  card: '#f6f2f6',
  elevated: '#fefafe',
  overlay: 'rgba(24,21,23,0.4)',
};

const darkColors = {
  primary: '#a43ba5',
  primaryDark: '#dd9edc',
  primaryLight: '#3d2440',
  selectedDay: '#3c353c',
  onPrimary: '#FFFFFF',
  dark: '#ebe6eb',
  darkLight: '#5a4e58',
  gray: '#3a3039',
  text: '#ebe6eb',
  textLight: '#bcb5bb',
  textSecondary: '#bcb5bb',
  textDark: '#ebe6eb',
  placeholder: '#9d959d',
  border: '#5a4e58',
  danger: '#b33736',
  error: '#b33736',
  rose: '#b33736',
  roseLight: '#eb827b',
  dangerLight: '#3d2426',
  dangerText: '#eb827b',
  success: '#1e7729',
  successText: '#6dba70',
  warning: '#a34d00',
  warningText: '#e28d4f',
  background: '#100b10',
  backgroundSecondary: '#1e181e',
  card: '#1e181e',
  elevated: '#2b242b',
  overlay: 'rgba(0,0,0,0.6)',
};

const fonts = {
  medium: '500',
  semibold: '600',
  bold: '700',
};

const radius = {
  xs: 8,
  sm: 8,
  md: 12,
  lg: 12,
  xl: 12,
  xxl: 12,
};

const typography = {
  largeTitle: { fontSize: fontSize.largeTitle, fontWeight: '700', lineHeight: 41 },
  title: { fontSize: fontSize.title, fontWeight: '700', lineHeight: 34 },
  heading: { fontSize: fontSize.xl, fontWeight: '600', lineHeight: 25 },
  subheading: { fontSize: fontSize.lg, fontWeight: '600', lineHeight: 25 },
  body: { fontSize: fontSize.md, fontWeight: '400', lineHeight: 22 },
  bodyStrong: { fontSize: fontSize.md, fontWeight: '600', lineHeight: 22 },
  callout: { fontSize: fontSize.callout, fontWeight: '400', lineHeight: 21 },
  label: { fontSize: fontSize.sm, fontWeight: '600', lineHeight: 20 },
  bodySmall: { fontSize: fontSize.sm, fontWeight: '400', lineHeight: 20 },
  footnote: { fontSize: fontSize.footnote, fontWeight: '400', lineHeight: 18 },
  caption: { fontSize: fontSize.caption, fontWeight: '400', lineHeight: 16 },
};

const shadows = {
  small: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  medium: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  large: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 6,
  },
};

export function createTheme(colors, dark) {
  return {
    dark,
    colors,
    fontSize,
    hitTarget: 44,
    fonts,
    radius,
    input: {
      height: 48,
      paddingHorizontal: 16,
      paddingVertical: 12,
      fontSize: fontSize.md,
      borderWidth: 1,
      borderRadius: radius.sm,
      default: {
        borderColor: colors.border,
        backgroundColor: colors.background,
        color: colors.text,
      },
      focused: {
        borderColor: colors.primary,
        backgroundColor: colors.background,
        color: colors.text,
      },
      error: {
        borderColor: colors.danger,
        backgroundColor: colors.background,
        color: colors.text,
      },
      disabled: {
        borderColor: colors.border,
        backgroundColor: colors.backgroundSecondary,
        color: colors.placeholder,
      },
      placeholder: colors.placeholder,
    },
    typography,
    shadows,
  };
}

export const theme = createTheme(lightColors, false);

export function useTheme() {
  const scheme = useColorScheme();
  const dark = scheme === 'dark';
  return useMemo(
    () => createTheme(dark ? darkColors : lightColors, dark),
    [dark],
  );
}

export const spacing = {
  xxs: 4,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
};

export const screenPadding = spacing.xl;

export const TAG_PILL_HEIGHT = 32;

export const tagPill = {
  paddingHorizontal: spacing.md,
  paddingVertical: spacing.xs,
  borderRadius: TAG_PILL_HEIGHT / 2,
  minHeight: TAG_PILL_HEIGHT,
  justifyContent: 'center',
};

export default {
  theme,
  spacing,
  screenPadding,
};
