import { Ionicons } from '@expo/vector-icons';
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { FlatList, Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from "react-native";
import CustomButton from "../../components/CustomButton";
import LocationMap from "../../components/LocationMap";
import IconButton from "../../components/IconButton";
import ScreenHeader from "../../components/ScreenHeader";
import SkeletonBlock from "../../components/SkeletonBlock";
import ScreenState from "../../components/ScreenState";
import ScreenWrapper from "../../components/ScreenWrapper";
import { screenPadding, spacing, TAG_PILL_HEIGHT, tagPill, useTheme } from "../../constants/theme";
import { apiFetch, ENDPOINTS } from "../../helpers/api";
import { getPersonAvatarColors, getPersonInitials } from "../../helpers/avatar";
import { LOCATION_MAP_SPAN, locationMapQuery } from "../../helpers/cities";
import { formatDate, formatPhone, isPhoneContactType } from "../../helpers/common";
import { contactHref } from "../../helpers/contactMethods";
import { canShowMap } from "../../helpers/maps";
import useContacts from "../../helpers/useContacts";
import useDashboard from "../../helpers/useDashboard";
import useProfile from "../../helpers/useProfile";
import useRefresh from "../../helpers/useRefresh";
import { useTags } from "../../helpers/useTags";

const TAG_PREVIEW_ROWS = 3;
const EST_CHIP_WIDTH = 86;
const AVATAR_SIZE = 110;

const ProfileSkeleton = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  return (
  <ScreenWrapper>
    <ScrollView
      contentContainerStyle={styles.container}
      accessibilityLabel="Loading profile"
      accessibilityState={{ busy: true }}
    >
      <ScreenHeader
        variant="large"
        title="Profile"
        showBack={false}
        right={
          <IconButton
            name="settings-outline"
            onPress={() => router.push("/profile/settings")}
            accessibilityLabel="Settings"
          />
        }
      />

      <View style={styles.profileHeaderRow}>
        <SkeletonBlock width={AVATAR_SIZE} height={AVATAR_SIZE} radius={AVATAR_SIZE / 2} />
        <View style={styles.nameContainer}>
          <SkeletonBlock height={28} width="72%" />
          <View style={styles.statsSection}>
            {[0, 1, 2].map((key) => (
              <View key={key} style={styles.statCard}>
                <SkeletonBlock height={18} width="55%" />
                <SkeletonBlock height={12} width="80%" />
              </View>
            ))}
          </View>
        </View>
      </View>

      <View style={styles.actionRow}>
        <SkeletonBlock height={theme.hitTarget} style={styles.skeletonFlex} />
        <SkeletonBlock height={theme.hitTarget} style={styles.skeletonFlex} />
      </View>

      <View style={styles.organizeSection}>
        <SkeletonBlock height={18} width={64} />
        <View style={styles.skeletonChipRow}>
          <SkeletonBlock height={TAG_PILL_HEIGHT} width={84} radius={TAG_PILL_HEIGHT / 2} />
          <SkeletonBlock height={TAG_PILL_HEIGHT} width={108} radius={TAG_PILL_HEIGHT / 2} />
          <SkeletonBlock height={TAG_PILL_HEIGHT} width={72} radius={TAG_PILL_HEIGHT / 2} />
        </View>
      </View>

      <View style={styles.infoSection}>
        <SkeletonBlock height={20} width={128} />
        {[0, 1, 2, 3].map((key) => (
          <View key={key} style={styles.flatInfoRow}>
            <SkeletonBlock height={18} width={80} />
            <SkeletonBlock height={22} width={key % 2 === 0 ? "78%" : "52%"} />
          </View>
        ))}
      </View>

      <View style={styles.mapContainer}>
        <SkeletonBlock style={styles.skeletonFill} />
      </View>
    </ScrollView>
  </ScreenWrapper>
  );
};

const ProfileScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  const scrollRef = React.useRef(null);
  const { width: windowWidth } = useWindowDimensions();
  const { data, isLoading, isError, error, refetch } = useProfile();
  const { data: tags = [], isLoading: isTagsLoading, refetch: refetchTags } = useTags();
  const { data: connections = [], isLoading: isConnectionsLoading, refetch: refetchConnections } = useContacts();
  const { data: dashboard, isLoading: isDashboardLoading, refetch: refetchDashboard } = useDashboard();
  const { data: interactions = [], isLoading: isInteractionsLoading, refetch: refetchInteractions } = useQuery({
    queryKey: ["interactions", "profile-stats"],
    queryFn: () => apiFetch(ENDPOINTS.INTERACTIONS),
    staleTime: 30 * 1000,
  });
  const { refreshing, onRefresh } = useRefresh(
    refetch,
    refetchTags,
    refetchConnections,
    refetchDashboard,
    refetchInteractions
  );
  const [region, setRegion] = React.useState(null);
  const [geocodeFailed, setGeocodeFailed] = React.useState(false);
  const [showContactEmailInfo, setShowContactEmailInfo] = React.useState(false);
  const avatarColors = getPersonAvatarColors(data || {});
  const initials = getPersonInitials(data || {});
  const connectionsCount = Array.isArray(connections)
    ? connections.filter((connection) => connection.status === "accepted").length
    : 0;
  const totalInteractionsCount = Array.isArray(interactions) ? interactions.length : 0;
  const allEventsCount = React.useMemo(() => {
    if (!Array.isArray(dashboard?.events)) return 0;
    return dashboard.events.length;
  }, [dashboard?.events]);
  const contactInfoItems = React.useMemo(() => {
    const items = [
      { id: "contact_email", label: "Contact email", value: data?.contact_email || "-", isContactEmail: true },
      { id: "phone", label: "Phone", value: data?.phone ? formatPhone(data.phone) : "-" },
    ];

    if (Array.isArray(data?.extra_contacts)) {
      data.extra_contacts.forEach((c, idx) => {
        items.push({
          id: `extra_${idx}`,
          label: c?.type || "Other Contact",
          value: c?.value ? (isPhoneContactType(c?.type) ? formatPhone(c.value) : c.value) : "-",
        });
      });
    }

    items.push({
      id: "birthday",
      label: "Birthday",
      value: data?.birthday ? formatDate(data.birthday, "long") || "-" : "-",
    });

    return items.map((item) => ({
      ...item,
      url: item.value && item.value !== "-" ? contactHref(item.label, item.value) : null,
    }));
  }, [data]);

  // Geocode the user's location string to coordinates
  React.useEffect(() => {
    let cancelled = false;
    setRegion(null);
    setGeocodeFailed(false);
    (async () => {
      if (data?.location && canShowMap) {
        try {
          const geo = await Location.geocodeAsync(locationMapQuery(data.location));
          if (cancelled) return;
          if (!geo.length) {
            setGeocodeFailed(true);
            return;
          }
          const { latitude, longitude } = geo[0];
          setRegion({
            latitude,
            longitude,
            latitudeDelta: LOCATION_MAP_SPAN,
            longitudeDelta: LOCATION_MAP_SPAN,
          });
        } catch (e) {
          if (!cancelled) {
            console.warn("Failed to geocode location", e);
            setGeocodeFailed(true);
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [data?.location]);

  const { tagsPreview, tagsPreviewOverflow } = React.useMemo(() => {
    const innerW = Math.max(0, windowWidth - screenPadding * 2 - spacing.lg * 2);
    const chipsPerRow = Math.max(2, Math.floor(innerW / EST_CHIP_WIDTH));
    const maxVisible = chipsPerRow * TAG_PREVIEW_ROWS;
    if (!Array.isArray(tags) || tags.length === 0) {
      return { tagsPreview: [], tagsPreviewOverflow: 0 };
    }
    return {
      tagsPreview: tags.slice(0, maxVisible),
      tagsPreviewOverflow: Math.max(0, tags.length - maxVisible),
    };
  }, [tags, windowWidth]);

  if (isLoading) return <ProfileSkeleton />;
  if (!data) {
    return <ScreenState error={isError ? error : null} onRetry={refetch} showBack={false} title="Profile" />;
  }

  const mapStatusTitle = !data.location
    ? "No location added"
    : geocodeFailed || !canShowMap
      ? "Map unavailable"
      : "Finding your location...";

  const stats = [
    { key: "contacts", label: "Contacts", value: isConnectionsLoading ? "..." : connectionsCount },
    { key: "interactions", label: "Interactions", value: isInteractionsLoading ? "..." : totalInteractionsCount },
    { key: "events", label: "Events", value: isDashboardLoading ? "..." : allEventsCount },
  ];

  return (
    <ScreenWrapper>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.primaryDark}
            colors={[theme.colors.primaryDark]}
          />
        }
      >
        <ScreenHeader
          variant="large"
          title="Profile"
          showBack={false}
          right={
            <IconButton
              name="settings-outline"
              onPress={() => router.push("/profile/settings")}
              accessibilityLabel="Settings"
            />
          }
        />

        <View style={styles.profileHeaderRow}>
          {data.profile_picture ? (
            <Image
              source={{ uri: data.profile_picture }}
              style={styles.profileImage}
              contentFit="cover"
              accessibilityIgnoresInvertColors
            />
          ) : (
            <View style={[styles.placeholderImage, { backgroundColor: avatarColors.bg }]}>
              <Text
                style={[styles.placeholderText, { color: avatarColors.fg }]}
                maxFontSizeMultiplier={1.3}
                adjustsFontSizeToFit
                numberOfLines={1}
              >
                {initials}
              </Text>
            </View>
          )}
          <View style={styles.nameContainer}>
            <Text style={styles.nameValue} numberOfLines={2}>
              {data.first_name && data.last_name
                ? `${data.first_name} ${data.last_name}`
                : data.first_name || data.last_name || "-"}
            </Text>

            <View style={styles.statsSection}>
              {stats.map((stat) => (
                <View
                  key={stat.key}
                  style={styles.statCard}
                  accessible
                  accessibilityLabel={`${stat.value} ${stat.label}`}
                >
                  <Text style={styles.statValue} numberOfLines={1}>
                    {stat.value}
                  </Text>
                  <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                    {stat.label}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        <View style={styles.actionRow}>
          <CustomButton
            title="Edit profile"
            variant="secondary"
            onPress={() => router.push("/profile/edit")}
            style={styles.actionButton}
          />
          {/* shortcut: no share action yet, wire onPress when profile sharing ships */}
          <CustomButton
            title="Share profile"
            variant="secondary"
            style={styles.actionButton}
          />
        </View>

        <View style={styles.organizeSection}>
          <TouchableOpacity
            style={styles.tagsSectionHeader}
            onPress={() => router.push("/profile/tags")}
            accessibilityRole="button"
            accessibilityLabel="Open tags"
            hitSlop={8}
          >
            <Text style={styles.subSectionTitle}>Tags</Text>
            <Ionicons name="chevron-forward" size={20} color={theme.colors.textLight} />
          </TouchableOpacity>

          {isTagsLoading ? (
            <Text style={styles.tagsPreviewHint}>Loading tags…</Text>
          ) : tags.length === 0 ? (
            <Text style={styles.tagsPreviewHint}>No tags yet. Tap to create some.</Text>
          ) : (
            <>
              <View
                style={[
                  styles.tagsPreviewGrid,
                  { maxHeight: (TAG_PILL_HEIGHT + spacing.sm) * TAG_PREVIEW_ROWS },
                ]}
              >
                {tagsPreview.map((tag) => (
                  <Pressable
                    key={tag.id}
                    onPress={() => router.push(`/profile/tags/${tag.id}`)}
                    accessibilityRole="button"
                    accessibilityLabel={`Tag ${tag.name}`}
                    hitSlop={6}
                    style={[
                      styles.tagChip,
                      { borderColor: tag.color || theme.colors.textLight },
                    ]}
                  >
                    <Text style={styles.tagChipText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                      {tag.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {tagsPreviewOverflow > 0 ? (
                <TouchableOpacity
                  onPress={() => router.push("/profile/tags")}
                  style={styles.tagsMoreRow}
                  accessibilityRole="button"
                >
                  <Text style={styles.tagsMoreText}>+{tagsPreviewOverflow} more</Text>
                </TouchableOpacity>
              ) : null}
            </>
          )}
        </View>

        <View style={styles.infoSection}>
          <Text style={styles.subSectionTitle}>Contact Info</Text>
          <FlatList
            data={contactInfoItems}
            keyExtractor={(item) => item.id}
            scrollEnabled={false}
            renderItem={({ item }) => (
              <View style={styles.flatInfoRow}>
                {item.isContactEmail ? (
                  <View style={styles.contactEmailHeaderRow}>
                    <Text style={styles.label}>{item.label}</Text>
                    <Pressable
                      onPress={() => setShowContactEmailInfo(true)}
                      hitSlop={14}
                      accessibilityRole="button"
                      accessibilityLabel="About contact email"
                    >
                      <Ionicons name="information-circle-outline" size={16} color={theme.colors.textLight} />
                    </Pressable>
                  </View>
                ) : (
                  <Text style={styles.label}>{item.label}</Text>
                )}
                {item.url ? (
                  <Pressable
                    onPress={() => Linking.openURL(item.url).catch(() => {})}
                    accessibilityRole="link"
                    accessibilityLabel={`${item.label}, ${item.value}`}
                  >
                    <Text style={[styles.flatValue, styles.linkValue]} numberOfLines={3}>
                      {item.value}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={styles.flatValue} numberOfLines={3} selectable>
                    {item.value}
                  </Text>
                )}
              </View>
            )}
          />

          <View style={styles.flatInfoRow}>
            <Text style={styles.label}>Location</Text>
            <Text style={styles.flatValue} numberOfLines={3}>{data.location || "-"}</Text>
          </View>
        </View>

        <View style={styles.mapContainer}>
          {canShowMap && data.location && region ? (
            <LocationMap
              key={`${region.latitude},${region.longitude}`}
              style={styles.map}
              region={region}
              onInteractionChange={(locked) => {
                scrollRef.current?.setNativeProps({ scrollEnabled: !locked });
              }}
            />
          ) : (
            <View style={styles.mapFallback}>
              <Ionicons
                name="map-outline"
                size={40}
                color={theme.colors.primaryDark}
                style={styles.mapFallbackIcon}
              />
              <Text style={styles.mapFallbackTitle}>{mapStatusTitle}</Text>
              <Text style={styles.mapFallbackSubtitle} numberOfLines={3}>
                {data.location
                  ? data.location
                  : "Add your city in Edit Profile to see it here."}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      <Modal
        visible={showContactEmailInfo}
        transparent
        animationType="fade"
        onRequestClose={() => setShowContactEmailInfo(false)}
      >
        <View style={styles.modalOverlay} accessibilityViewIsModal>
          <Pressable
            style={StyleSheet.absoluteFillObject}
            onPress={() => setShowContactEmailInfo(false)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
          />
          <View style={styles.modalCard} accessibilityRole="summary">
            <Text style={styles.modalTitle} accessibilityRole="header">Contact email</Text>
            <Text style={styles.modalBody}>
              This email is visible to your contacts. By default it is your sign-in email. Changing it does not affect how you sign in.
            </Text>
            <Pressable
              style={styles.modalCloseButton}
              onPress={() => setShowContactEmailInfo(false)}
              accessibilityRole="button"
              accessibilityLabel="Got it"
            >
              <Text style={styles.modalCloseText} accessible={false}>Got it</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    paddingBottom: 156,
  },
  profileHeaderRow: {
    marginHorizontal: screenPadding,
    marginBottom: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
  },
  profileImage: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
  },
  placeholderImage: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    backgroundColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  placeholderText: {
    fontSize: 44,
    fontWeight: "700",
  },
  nameContainer: {
    flex: 1,
    gap: spacing.sm,
  },
  nameValue: {
    ...theme.typography.title,
    color: theme.colors.text,
  },
  actionRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginHorizontal: screenPadding,
    marginBottom: spacing.sm,
  },
  actionButton: {
    flex: 1,
    backgroundColor: theme.colors.gray,
  },
  skeletonFlex: {
    flex: 1,
  },
  skeletonFill: {
    flex: 1,
  },
  skeletonChipRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  organizeSection: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.sm,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    marginHorizontal: screenPadding,
    marginBottom: spacing.md,
  },
  tagsSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  tagsPreviewHint: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
  tagsPreviewGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    overflow: "hidden",
  },
  tagChip: {
    ...tagPill,
    borderWidth: 1,
    maxWidth: "100%",
  },
  tagChipText: {
    color: theme.colors.textLight,
    fontSize: theme.fontSize.sm,
  },
  tagsMoreRow: {
    minHeight: theme.hitTarget,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  tagsMoreText: {
    ...theme.typography.label,
    color: theme.colors.primaryDark,
  },
  infoSection: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.sm,
    padding: spacing.lg,
    gap: spacing.sm,
    marginHorizontal: screenPadding,
  },
  subSectionTitle: {
    ...theme.typography.subheading,
    color: theme.colors.text,
  },
  statsSection: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  statCard: {
    flex: 1,
    paddingVertical: spacing.xs,
    gap: spacing.xxs,
  },
  statValue: {
    fontSize: theme.fontSize.lg,
    fontWeight: "700",
    color: theme.colors.textLight,
  },
  statLabel: {
    fontSize: theme.fontSize.caption,
    color: theme.colors.textLight,
    fontWeight: "500",
  },
  flatInfoRow: {
    gap: spacing.xxs,
    paddingVertical: spacing.sm,
  },
  label: {
    fontSize: theme.fontSize.caption,
    lineHeight: 16,
    color: theme.colors.textLight,
    fontWeight: "600",
  },
  flatValue: {
    ...theme.typography.callout,
    color: theme.colors.text,
    fontWeight: "500",
  },
  linkValue: {
    color: theme.colors.primaryDark,
  },
  contactEmailHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: theme.colors.overlay,
    justifyContent: "center",
    padding: spacing.xxl,
  },
  modalCard: {
    backgroundColor: theme.colors.elevated,
    borderRadius: theme.radius.lg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  modalTitle: {
    ...theme.typography.heading,
    color: theme.colors.text,
  },
  modalBody: {
    ...theme.typography.callout,
    color: theme.colors.textLight,
  },
  modalCloseButton: {
    alignSelf: "flex-end",
    minHeight: theme.hitTarget,
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  modalCloseText: {
    color: theme.colors.primaryDark,
    fontSize: theme.fontSize.md,
    fontWeight: "600",
  },
  mapContainer: {
    marginTop: spacing.xs,
    marginHorizontal: screenPadding,
    borderRadius: theme.radius.sm,
    overflow: "hidden",
    height: 236,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.card,
  },
  map: {
    flex: 1,
  },
  mapFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xxl,
  },
  mapFallbackIcon: {
    marginBottom: spacing.sm,
  },
  mapFallbackTitle: {
    ...theme.typography.bodyStrong,
    color: theme.colors.text,
    marginBottom: spacing.xs,
    textAlign: "center",
  },
  mapFallbackSubtitle: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
    textAlign: "center",
  },
});

export default ProfileScreen;
