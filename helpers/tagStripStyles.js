import { spacing, tagPill } from '../constants/theme';

/** Visible + control. plusButton stays a 44pt hit target around it. */
const PLUS_CIRCLE = 32;

/**
 * Tag filter strip (Contacts / Events).
 * plusButton is the hit target; plusCircle is the visible control.
 */
export function tagStripStyles(theme) {
  return {
  tagStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
    paddingLeft: spacing.sm,
  },
  tagScroll: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    paddingLeft: spacing.xs,
    paddingRight: spacing.xxxl,
  },
  tagFade: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: spacing.huge,
  },
  plusButton: {
    width: theme.hitTarget,
    height: theme.hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusCircle: {
    width: PLUS_CIRCLE,
    height: PLUS_CIRCLE,
    borderRadius: PLUS_CIRCLE / 2,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  ghostTag: {
    ...tagPill,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderStyle: 'dashed',
  },
  ghostTagText: {
    ...theme.typography.footnote,
    color: theme.colors.textLight,
    fontStyle: 'italic',
  },
  };
}
