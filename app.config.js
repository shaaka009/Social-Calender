// app.json is the source of truth; this only layers in secrets from the environment.
//
// GOOGLE_MAPS_ANDROID_API_KEY: Google Maps SDK for Android key (set as an EAS
// environment variable / secret). Without it the Android build omits the key and
// map views fall back to a placeholder.
//
// android.config is stripped from the public config that Constants.expoConfig
// embeds, so runtime code must read extra.hasAndroidGoogleMapsKey instead.
module.exports = ({ config }) => {
  const googleMapsApiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  if (!googleMapsApiKey) return config;

  return {
    ...config,
    extra: {
      ...config.extra,
      hasAndroidGoogleMapsKey: true,
    },
    android: {
      ...config.android,
      config: {
        ...config.android?.config,
        googleMaps: {
          ...config.android?.config?.googleMaps,
          apiKey: googleMapsApiKey,
        },
      },
    },
  };
};
