import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import IconButton from "../../../components/IconButton";
import { textInputKeyboardProps } from "../../../components/KeyboardDoneAccessory";
import ScreenHeader from "../../../components/ScreenHeader";
import ScreenWrapper from "../../../components/ScreenWrapper";
import { screenPadding, spacing, theme } from "../../../constants/theme";
import { useTags } from "../../../helpers/useTags";

const TagsListScreen = () => {
  const router = useRouter();
  const { data: tags = [], isLoading } = useTags();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tags;
    return tags.filter((t) => (t.name || "").toLowerCase().includes(q));
  }, [tags, query]);

  return (
    <ScreenWrapper>
      <ScreenHeader
        variant="large"
        title="Tags"
        onBack={() => router.back()}
        right={
          <IconButton
            name="add"
            size={28}
            color={theme.colors.primaryDark}
            onPress={() => router.push("/profile/tags/new")}
            accessibilityLabel="New tag"
          />
        }
      />

      <TextInput
        style={styles.search}
        placeholder="Search tags..."
        placeholderTextColor={theme.colors.placeholder}
        accessibilityLabel="Search tags"
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        value={query}
        onChangeText={setQuery}
        {...textInputKeyboardProps({ returnKeyType: "search" })}
      />

      {isLoading ? (
        <Text style={styles.hint}>Loading...</Text>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <Text style={styles.empty}>{tags.length === 0 ? "No tags yet. Create one with +." : "No matches."}</Text>
          }
          renderItem={({ item }) => (
            <Pressable
              style={styles.row}
              onPress={() => router.push(`/profile/tags/${item.id}`)}
              accessibilityRole="button"
              accessibilityLabel={`Edit tag ${item.name}`}
            >
              <View style={styles.rowChipWrap}>
                <View
                  style={[styles.tagChip, { borderColor: item.color || theme.colors.primary }]}
                  pointerEvents="none"
                >
                  <Text style={styles.tagChipText} numberOfLines={1}>
                    {item.name}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={theme.colors.textLight} />
            </Pressable>
          )}
        />
      )}
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  search: {
    marginHorizontal: screenPadding,
    marginBottom: spacing.md,
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.xs,
    minHeight: theme.hitTarget,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
  },
  list: {
    paddingHorizontal: screenPadding,
    paddingBottom: spacing.huge,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: theme.hitTarget + spacing.sm,
    paddingVertical: spacing.sm,
    gap: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  rowChipWrap: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  tagChip: {
    alignSelf: "flex-start",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    minHeight: 32,
    justifyContent: "center",
    maxWidth: "100%",
  },
  tagChipText: {
    color: theme.colors.textLight,
    fontSize: theme.fontSize.sm,
  },
  hint: {
    paddingHorizontal: screenPadding,
    fontSize: theme.fontSize.md,
    color: theme.colors.textLight,
  },
  empty: {
    paddingVertical: spacing.lg,
    color: theme.colors.textLight,
    fontSize: theme.fontSize.md,
  },
});

export default TagsListScreen;
