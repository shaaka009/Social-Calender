import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import React, { useMemo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../../constants/theme";

const APP_NAME = Constants.expoConfig?.name ?? "Social Calendar";
const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";

const LINKS = [
  { label: "Privacy Policy", url: "https://join-social.com/privacy" },
  { label: "Terms of Service", url: "https://join-social.com/terms" },
  { label: "Support", url: "https://join-social.com/support" },
];

const AboutSettingsScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const openLink = async (url) => {
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch {
      // no-op: opening an external link should never crash the screen
    }
  };

  return (
    <ScreenWrapper>
      <View style={styles.container}>

        <View style={styles.appInfo}>
          <Text style={styles.appName}>{APP_NAME}</Text>
          <Text style={styles.version}>Version {APP_VERSION}</Text>
        </View>

        <View style={styles.linkGroup}>
          {LINKS.map((link) => (
            <TouchableOpacity
              key={link.label}
              style={styles.linkRow}
              onPress={() => openLink(link.url)}
              accessibilityRole="link"
              accessibilityLabel={link.label}
            >
              <Text style={styles.linkText}>{link.label}</Text>
              <Ionicons
                name="open-outline"
                size={20}
                color={theme.colors.textLight}
              />
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.credit}>
          City names and coordinates from{" "}
          <Text
            style={styles.creditLink}
            onPress={() => openLink("https://www.geonames.org/")}
            accessibilityRole="link"
          >
            GeoNames
          </Text>
          , licensed under{" "}
          <Text
            style={styles.creditLink}
            onPress={() => openLink("https://creativecommons.org/licenses/by/4.0/")}
            accessibilityRole="link"
          >
            CC BY 4.0
          </Text>
          . Filtered and simplified for this app.
        </Text>

        <Text style={styles.copyright}>
          © {new Date().getFullYear()} {APP_NAME}
        </Text>
      </View>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: screenPadding,
    paddingTop: spacing.lg,
  },
  appInfo: {
    marginBottom: spacing.xxl,
  },
  appName: {
    ...theme.typography.heading,
    color: theme.colors.text,
    marginBottom: spacing.xs,
  },
  version: {
    fontSize: theme.fontSize.md,
    color: theme.colors.textLight,
  },
  linkGroup: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: theme.hitTarget,
    paddingVertical: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  linkText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
  },
  credit: {
    marginTop: spacing.xxl,
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
  creditLink: {
    color: theme.colors.primaryDark,
    textDecorationLine: "underline",
  },
  copyright: {
    marginTop: spacing.xxxl,
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
});

export default AboutSettingsScreen;
