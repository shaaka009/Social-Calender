import { BlurView } from "expo-blur";
import React, { useMemo } from "react";
import { ActivityIndicator, Animated, StyleSheet, Text } from "react-native";
import { spacing, useTheme } from "../constants/theme";

const LoadingState = ({
  isLoading,
  text = "Loading...",
  children,
  blur = true,
  subtle = false,
  delay = 500, // only show loader if loading exceeds this duration (ms)
}) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const fadeAnim = React.useState(() => new Animated.Value(0))[0];
  const [show, setShow] = React.useState(false);

  // The cleanup cancels the timer as soon as loading ends, so it never fires stale.
  React.useEffect(() => {
    if (!isLoading) return undefined;
    const timer = setTimeout(() => {
      setShow(true);
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }, delay);
    return () => clearTimeout(timer);
  }, [isLoading, delay, fadeAnim]);

  React.useEffect(() => {
    if (isLoading || !show) return;
    Animated.timing(fadeAnim, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setShow(false);
    });
  }, [isLoading, show, fadeAnim]);

  const overlay = (
    <Animated.View
      style={[
        styles.loadingOverlay,
        subtle && styles.subtleOverlay,
        { opacity: fadeAnim },
      ]}
    >
      <ActivityIndicator
        size={subtle ? "small" : "large"}
        color={theme.colors.primaryDark}
        accessibilityLabel="Loading"
      />
      {text && !subtle && <Text style={styles.loadingText}>{text}</Text>}
    </Animated.View>
  );

  return (
    <>
      {children}
      {show && (
        blur && !subtle ? (
          <BlurView intensity={30} style={StyleSheet.absoluteFill}>
            {overlay}
          </BlurView>
        ) : (
          overlay
        )
      )}
    </>
  );
};

const createStyles = (theme) => StyleSheet.create({
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 0, 0.25)",
  },
  subtleOverlay: {
    backgroundColor: "rgba(0, 0, 0, 0.15)",
  },
  loadingText: {
    ...theme.typography.body,
    marginTop: spacing.sm,
    color: theme.colors.text,
  },
});

export default LoadingState;
