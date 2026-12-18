import { router } from "expo-router";
import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { screenPadding, spacing, useTheme } from "../constants/theme";
import IconButton from "./IconButton";

const defaultBack = () => {
  if (router.canGoBack()) router.back();
  else router.replace("/home");
};

/**
 * One header for every custom screen.
 *
 * Stacked screens:  <ScreenHeader title="Edit Contact" right={<Save button/>} />
 * Tab screens:      <ScreenHeader variant="large" title="Contacts" showBack={false} right={...} />
 *
 * `right` takes any node (IconButton, text button). `onBack` overrides the default
 * back behaviour (e.g. to confirm discarding changes).
 */
const ScreenHeader = ({ title, variant = "default", showBack = true, onBack, backLabel = "Go back", right }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  if (variant === "large") {
    return (
      <View style={styles.largeContainer}>
        {showBack ? (
          <IconButton name="chevron-back" onPress={onBack || defaultBack} accessibilityLabel={backLabel} />
        ) : null}
        <Text style={styles.largeTitle} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        <View style={styles.largeRight}>{right}</View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.side}>
        {showBack ? (
          <IconButton name="chevron-back" onPress={onBack || defaultBack} accessibilityLabel={backLabel} />
        ) : null}
      </View>
      <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
        {title}
      </Text>
      <View style={[styles.side, styles.sideRight]}>{right}</View>
    </View>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.sm,
    minHeight: 52,
  },
  side: {
    minWidth: 88,
    flexDirection: "row",
    alignItems: "center",
  },
  sideRight: {
    justifyContent: "flex-end",
  },
  title: {
    flex: 1,
    textAlign: "center",
    ...theme.typography.subheading,
    color: theme.colors.textDark,
  },
  largeContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: screenPadding,
    paddingRight: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: spacing.xs,
  },
  largeTitle: {
    flex: 1,
    ...theme.typography.largeTitle,
    color: theme.colors.textDark,
  },
  largeRight: {
    flexDirection: "row",
    alignItems: "center",
  },
});

export default ScreenHeader;
