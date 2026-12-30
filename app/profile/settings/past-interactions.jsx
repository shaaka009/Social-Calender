import { useQuery } from "@tanstack/react-query";
import React, { useMemo } from "react";
import { Alert, FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import CustomButton from "../../../components/CustomButton";
import EmptyState from "../../../components/EmptyState";
import ScreenState from "../../../components/ScreenState";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../../constants/theme";
import { ENDPOINTS, apiFetch } from "../../../helpers/api";
import { formatDate } from "../../../helpers/common";
import { confirmDestructive } from "../../../helpers/confirm";
import { useDeleteInteraction } from "../../../helpers/useInteractions";
import useRefresh from "../../../helpers/useRefresh";
import { useSubmitGuard } from "../../../helpers/useSubmitGuard";

/** Interactions kept after a connection was removed or blocked. */
const PastInteractionsScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { data: interactions = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["interactions", "profile-stats"],
    queryFn: () => apiFetch(ENDPOINTS.INTERACTIONS),
    // Removing or accepting a connection changes this list without touching the cache.
    staleTime: 0,
  });
  const deleteInteraction = useDeleteInteraction();
  const { isSubmitting, run } = useSubmitGuard();
  const { refreshing, onRefresh } = useRefresh(refetch);

  if (isLoading) return <ScreenState loading showBack={false} />;
  if (isError && !interactions.length) {
    return <ScreenState error={error} onRetry={refetch} showBack={false} />;
  }

  // The server hides a person's details once you are no longer connected.
  const past = interactions.filter((item) => !item.shared && item.target?.details_visible === false);

  const handleDelete = async (id) => {
    const confirmed = await confirmDestructive({
      title: "Delete interaction?",
      message: "This interaction will be permanently removed. This cannot be undone.",
    });
    if (!confirmed) return;
    await run(async () => {
      try {
        await deleteInteraction.mutateAsync(id);
      } catch (err) {
        Alert.alert("Error", err.message || "Failed to delete interaction");
      }
    });
  };

  return (
    <ScreenWrapper>
      <FlatList
        data={past}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListHeaderComponent={past.length ? (
          <Text style={styles.meta}>
            Your interactions with people who are no longer in your contacts. Only you can see them.
          </Text>
        ) : null}
        renderItem={({ item }) => {
          const name = `${item.target.first_name || ""} ${item.target.last_name || ""}`.trim() || "Someone";
          const when = `${item.type_display || "Interaction"}, ${formatDate(item.date, "medium")}`;
          return (
            <View style={styles.row}>
              <View style={styles.copy}>
                <Text style={styles.name}>{name}</Text>
                <Text style={styles.meta}>{when}</Text>
                {item.private_note ? <Text style={styles.note} selectable>{item.private_note}</Text> : null}
              </View>
              <CustomButton
                title="Delete"
                variant="outline"
                size="sm"
                onPress={() => handleDelete(item.id)}
                disabled={isSubmitting}
                accessibilityLabel={`Delete interaction with ${name}, ${when}`}
              />
            </View>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            icon="chatbubbles-outline"
            title="No past interactions"
            message="Interactions with people you remove or block, or who remove you, show up here."
          />
        }
      />
    </ScreenWrapper>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    padding: screenPadding,
    paddingBottom: spacing.xxxl,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  copy: {
    flex: 1,
    gap: spacing.xxs,
  },
  name: {
    ...theme.typography.bodyStrong,
    color: theme.colors.text,
  },
  meta: {
    ...theme.typography.footnote,
    color: theme.colors.textLight,
  },
  note: {
    ...theme.typography.bodySmall,
    color: theme.colors.text,
  },
});

export default PastInteractionsScreen;
