import { spacing, theme } from '../constants/theme';

/** Top inset for chip scale animation; + uses the same offset so it stays aligned with chips. */
const TAG_STRIP_TOP_INSET = spacing.xs;
const PLUS_SIZE = theme.hitTarget;
// Chips (36pt, see AnimatedTagFilterChip) are shorter than +; this centers them on it.
const CHIP_HEIGHT = 36;
const CHIP_CENTERING = (PLUS_SIZE - CHIP_HEIGHT) / 2;

/**
 * Tag filter strip (Contacts / Events tabs).
 *
 * - tagStrip: single wrapper — tweak padding/margin here; + and chips move together.
 * - tagScroll: clips horizontal list + edge fade (flexes; minWidth 0 avoids row overflow).
 * - chipRow: FlatList content only (row of chips / ghost), not the strip chrome.
 * - plusButton: hit target only; vertical offset matches chipRow via TAG_STRIP_TOP_INSET.
 */
export const tagStripStyles = {
  tagStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
    // Whole strip: changing these moves + and chip list together.
    paddingLeft: spacing.xl,
    paddingRight: spacing.lg,
  },
  tagScroll: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    overflow: 'hidden'
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    marginBottom: spacing.sm,
    paddingLeft: spacing.xl,
    paddingRight: spacing.xl,
    paddingTop: TAG_STRIP_TOP_INSET + CHIP_CENTERING,
    paddingBottom: CHIP_CENTERING,
  },
  tagFade: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: spacing.huge,
  },
  plusButton: {
    backgroundColor: theme.colors.primary,
    minWidth: PLUS_SIZE,
    minHeight: PLUS_SIZE,
    width: PLUS_SIZE,
    height: PLUS_SIZE,
    borderRadius: PLUS_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: TAG_STRIP_TOP_INSET,
  },
  ghostTag: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: CHIP_HEIGHT / 2,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderStyle: 'dashed',
    minHeight: CHIP_HEIGHT,
    justifyContent: 'center',
  },
  ghostTagText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
    fontStyle: 'italic',
  },
};
