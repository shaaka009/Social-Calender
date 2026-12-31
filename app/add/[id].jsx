import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import React, { useMemo, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import Toast from "react-native-root-toast";
import CustomButton from "../../components/CustomButton";
import ScreenHeader from "../../components/ScreenHeader";
import ScreenState from "../../components/ScreenState";
import ScreenWrapper from "../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../constants/theme";
import { parseAddPersonId } from "../../helpers/addLink";
import { ENDPOINTS, apiFetch } from "../../helpers/api";
import { getPersonAvatarColors, getPersonInitials } from "../../helpers/avatar";
import { useSubmitGuard } from "../../helpers/useSubmitGuard";

const AVATAR_SIZE = 40;

const AddFromLink = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const queryClient = useQueryClient();
  const personId = parseAddPersonId(useLocalSearchParams().id);
  const [sent, setSent] = useState(false);
  const { isSubmitting, run } = useSubmitGuard();

  const { data: user, isLoading, error, refetch } = useQuery({
    queryKey: ["userSearch", "person", personId],
    queryFn: () => apiFetch(`${ENDPOINTS.USER_SEARCH}${personId}/`),
    enabled: Boolean(personId),
  });

  if (!personId) {
    return <ScreenState message="This link is missing a person." />;
  }
  if (isLoading) return <ScreenState loading />;
  if (error || !user) {
    return (
      <ScreenState
        error={error}
        message={error?.status === 404 ? "This person can't be added." : undefined}
        onRetry={error?.status === 404 ? undefined : refetch}
      />
    );
  }

  const serverStatus = user.connection_status?.status;
  const status = sent && serverStatus !== "accepted" ? "pending" : serverStatus;
  const name = `${user.first_name || ""} ${user.last_name || ""}`.trim() || "Someone";
  const avatarColors = getPersonAvatarColors(user);

  const addContact = () => run(async () => {
    try {
      await apiFetch(ENDPOINTS.CONNECTIONS, {
        method: "POST",
        body: JSON.stringify({ target_person_id: Number(personId) }),
      });
      setSent(true);
      queryClient.invalidateQueries({ queryKey: ["connections"] });
      queryClient.invalidateQueries({ queryKey: ["userSearch"] });
      Toast.show("Request sent", {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.success,
      });
    } catch (err) {
      Alert.alert("Error", err.data?.message || err.message || "Failed to add contact");
    }
  });

  return (
    <ScreenWrapper keyboardAvoiding={false}>
      <ScreenHeader title="Add contact" />
      <View style={styles.body}>
        <View style={styles.userCard}>
          <View style={styles.userIdentity}>
            {user.profile_picture_url ? (
              <Image source={{ uri: user.profile_picture_url }} style={styles.avatar} contentFit="cover" />
            ) : (
              <View style={[styles.avatar, { backgroundColor: avatarColors.bg }]}>
                <Text style={[styles.avatarText, { color: avatarColors.fg }]}>{getPersonInitials(user)}</Text>
              </View>
            )}
            <Text style={styles.userName} numberOfLines={1}>{name}</Text>
          </View>
          {(status === "none" || status === "declined") && (
            <CustomButton title="Add" icon="person-add-outline" onPress={addContact} disabled={isSubmitting} />
          )}
          {status === "pending" && <Text style={styles.statusText}>Request sent</Text>}
          {status === "accepted" && <Text style={styles.statusText}>Already a contact</Text>}
        </View>
      </View>
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  body: {
    padding: screenPadding,
  },
  userCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.sm,
    ...theme.shadows.small,
  },
  userIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    ...theme.typography.label,
  },
  userName: {
    ...theme.typography.body,
    color: theme.colors.text,
    flexShrink: 1,
  },
  statusText: {
    ...theme.typography.label,
    color: theme.colors.textLight,
  },
});

export default AddFromLink;
