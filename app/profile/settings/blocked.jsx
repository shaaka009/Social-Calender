import React, { useMemo } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import CustomButton from "../../../components/CustomButton";
import EmptyState from "../../../components/EmptyState";
import ScreenState from "../../../components/ScreenState";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { screenPadding, spacing, useTheme } from "../../../constants/theme";
import { useBlocks, useUnblock } from "../../../helpers/useBlocks";
import useRefresh from "../../../helpers/useRefresh";

const BlockedPeopleScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { data: blocks = [], isLoading, isError, error, refetch } = useBlocks();
  const { unblock, isUnblocking } = useUnblock();
  const { refreshing, onRefresh } = useRefresh(refetch);

  if (isLoading) return <ScreenState loading showBack={false} />;
  if (isError && !blocks.length) {
    return <ScreenState error={error} onRetry={refetch} showBack={false} />;
  }

  return (
    <ScreenWrapper>
      <FlatList
        data={blocks}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        renderItem={({ item }) => {
          const name = `${item.person.first_name || ""} ${item.person.last_name || ""}`.trim() || "Someone";
          return (
            <View style={styles.row}>
              <Text style={styles.name} numberOfLines={2}>{name}</Text>
              <CustomButton
                title="Unblock"
                variant="outline"
                size="sm"
                onPress={() => unblock(item.id)}
                disabled={isUnblocking}
                accessibilityLabel={`Unblock ${name}`}
              />
            </View>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            icon="ban-outline"
            title="No blocked people"
            message="People you block show up here."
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
  name: {
    flex: 1,
    ...theme.typography.body,
    color: theme.colors.text,
  },
});

export default BlockedPeopleScreen;
