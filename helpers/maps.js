import Constants from "expo-constants";
import { Platform } from "react-native";

// Google Maps on Android needs an API key baked into the native build; without
// it MapView crashes or renders blank. Expo strips android.config from the
// runtime config, so app.config.js exposes a boolean in `extra` instead.
// iOS uses Apple Maps and needs no key. Never load the package on web — its
// Fabric specs call codegenNativeComponent, which web doesn't provide.
export const canShowMap =
  Platform.OS !== "web" &&
  (Platform.OS !== "android" || Boolean(Constants.expoConfig?.extra?.hasAndroidGoogleMapsKey));

/** Lazily load react-native-maps only when maps can actually render. */
export function getMapComponents() {
  if (!canShowMap) return { MapView: null, Marker: null };
  const maps = require("react-native-maps");
  return { MapView: maps.default, Marker: maps.Marker };
}
