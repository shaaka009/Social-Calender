// Fixed point sizes (not screen-width scaled) so text respects the OS
// text-size setting and looks the same on every phone.
const fontSize = {
  xs: 11,
  caption: 12,
  footnote: 13,
  sm: 14,
  callout: 15,
  md: 16,
  lg: 18,
  xl: 20,
  xxl: 24,
  title: 28,
  largeTitle: 32,
  display: 48,
};

export const theme = {
  colors: {
    // Brand accent for icons, borders, highlights, and large text.
    primary: '#ca60ca',
    // Use behind white text and for small primary-colored text on white
    // (~5.3:1 contrast; `primary` is only ~3.5:1).
    primaryDark: '#a8439f',
    primaryLight: '#f8d8f8',
    onPrimary: '#FFFFFF',
    dark: '#3E3E3E',
    darkLight: '#E1E1E1',
    gray: '#e3e3e3',
    text: '#494949',
    textLight: '#6B6B6B',
    textSecondary: '#6B6B6B',
    textDark: '#1D1D1D',
    placeholder: '#8A8A8A',
    border: '#E1E1E1',
    danger: '#d92d20',
    error: '#d92d20',
    rose: '#d92d20',
    roseLight: '#f87171',
    dangerLight: '#fee4e2',
    success: '#1f8a3e',
    warning: '#b54708',
    background: '#FFFFFF',
    backgroundSecondary: '#F8F9FA',
    card: '#FFFFFF',
    overlay: 'rgba(0,0,0,0.4)',
  },
  fontSize,
  // Minimum touch target (Apple HIG / Material).
  hitTarget: 44,
  fonts: {
    medium: '500',
    semibold: '600',
    bold: '700',
    extraBold: '800',
  },
  radius: {
    xs: 10,
    sm: 12,
    md: 14,
    lg: 16,
    xl: 18,
    xxl: 22,
  },
  input: {
    height: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    borderWidth: 1,
    borderRadius: 12,
    default: {
      borderColor: '#E1E1E1',
      backgroundColor: '#FFFFFF',
      color: '#494949',
    },
    focused: {
      borderColor: '#ca60ca',
      backgroundColor: '#FFFFFF',
      color: '#494949',
    },
    error: {
      borderColor: '#d92d20',
      backgroundColor: '#FFFFFF',
      color: '#494949',
    },
    disabled: {
      borderColor: '#E1E1E1',
      backgroundColor: '#F8F9FA',
      color: '#7C7C7C',
    },
    placeholder: '#8A8A8A',
  },
  // Text style presets. Spread into StyleSheet entries:
  //   title: { ...theme.typography.title, color: theme.colors.text }
  typography: {
    largeTitle: { fontSize: fontSize.title, fontWeight: '700', lineHeight: 34 },
    title: { fontSize: fontSize.xxl, fontWeight: '700', lineHeight: 30 },
    heading: { fontSize: fontSize.xl, fontWeight: '600', lineHeight: 26 },
    subheading: { fontSize: fontSize.lg, fontWeight: '600', lineHeight: 24 },
    body: { fontSize: fontSize.md, fontWeight: '400', lineHeight: 22 },
    bodyStrong: { fontSize: fontSize.md, fontWeight: '600', lineHeight: 22 },
    callout: { fontSize: fontSize.callout, fontWeight: '400', lineHeight: 20 },
    label: { fontSize: fontSize.sm, fontWeight: '600', lineHeight: 18 },
    bodySmall: { fontSize: fontSize.sm, fontWeight: '400', lineHeight: 20 },
    footnote: { fontSize: fontSize.footnote, fontWeight: '400', lineHeight: 18 },
    caption: { fontSize: fontSize.caption, fontWeight: '400', lineHeight: 16 },
  },
  shadows: {
    small: {
      shadowColor: '#000',
      shadowOffset: {
        width: 0,
        height: 1,
      },
      shadowOpacity: 0.05,
      shadowRadius: 2,
      elevation: 1,
    },
    medium: {
      shadowColor: '#000',
      shadowOffset: {
        width: 0,
        height: 2,
      },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    large: {
      shadowColor: '#000',
      shadowOffset: {
        width: 0,
        height: 4,
      },
      shadowOpacity: 0.15,
      shadowRadius: 8,
      elevation: 6,
    },
  },
};

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
};

// Screen edge padding used by headers and scroll content.
export const screenPadding = spacing.xl;

export default {
  theme,
  spacing,
  screenPadding,
};