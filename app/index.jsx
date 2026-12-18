import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useTheme } from "../constants/theme";
import { hasLikelySession } from "../helpers/api";

// Mirrors the native splash (white background, splash-icon.png at 200pt wide)
// so the hand-off from native splash to JS is seamless.
const Index = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let loggedIn = false;
      try {
        loggedIn = await hasLikelySession();
      } catch {
        loggedIn = false;
      }
      if (!cancelled) router.replace(loggedIn ? "/home" : "/welcome");
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <View style={styles.container} accessibilityLabel="Loading">
      <Image
        source={require("../assets/images/splash-icon.png")}
        style={styles.logo}
        contentFit="contain"
      />
    </View>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    width: 200,
    height: 200,
  },
});

export default Index;
