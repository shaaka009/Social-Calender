import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useRef, useState, useMemo } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { theme, useTheme } from "../constants/theme";

const SHIMMER_MS = 1200;

/**
 * One gray placeholder. A light band slides across it.
 * `width` may be a number or a percent string.
 */
const SkeletonBlock = ({
  width,
  height,
  radius = theme.radius.sm,
  style,
}) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const travel = useRef(new Animated.Value(0)).current;
  const [trackWidth, setTrackWidth] = useState(0);

  useEffect(() => {
    if (!trackWidth) return undefined;
    const loop = Animated.loop(
      Animated.timing(travel, {
        toValue: 1,
        duration: SHIMMER_MS,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [trackWidth, travel]);

  const translateX = travel.interpolate({
    inputRange: [0, 1],
    outputRange: [-trackWidth, trackWidth],
  });

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width;
        if (next !== trackWidth) setTrackWidth(next);
      }}
      style={[
        styles.block,
        { height, borderRadius: radius },
        width != null && { width },
        style,
      ]}
    >
      {trackWidth > 0 ? (
        <Animated.View style={[styles.shimmer, { width: trackWidth, transform: [{ translateX }] }]}>
          <LinearGradient
            colors={["rgba(255,255,255,0)", "rgba(255,255,255,0.7)", "rgba(255,255,255,0)"]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
    </View>
  );
};

const createStyles = (theme) => StyleSheet.create({
  block: {
    overflow: "hidden",
    backgroundColor: theme.colors.gray,
  },
  shimmer: {
    ...StyleSheet.absoluteFillObject,
  },
});

export default SkeletonBlock;
