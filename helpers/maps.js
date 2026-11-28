import Constants from "expo-constants";
import { Platform } from "react-native";

// Google Maps on Android needs an API key baked into the native build; without
// it MapView crashes or renders blank. Expo strips android.config from the
// runtime config, so app.config.js exposes a boolean in `extra` instead.
// iOS uses Apple Maps and needs no key.
export const canShowMap =
  Platform.OS !== "android" || Boolean(Constants.expoConfig?.extra?.hasAndroidGoogleMapsKey);
