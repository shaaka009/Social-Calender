import { Ionicons } from '@expo/vector-icons';
import React, { useState, useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { spacing, tagPill, useTheme } from '../../constants/theme';
import { readableTextOn } from '../../helpers/color';
import { useTags } from '../../helpers/useTags';
import CreateTagModal from '../tags/CreateTagModal';

/** Horizontal tag picker with a "create tag" button. `selected` is a list of tag names. */
const ContactTagsField = ({ selected, onToggle, onCreated, label = 'Tags' }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { data: tags = [] } = useTags();
  const [modalVisible, setModalVisible] = useState(false);

  return (
    <View style={styles.container}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={styles.row}>
        <Pressable
          style={({ pressed }) => [styles.plusButton, pressed && styles.pressed]}
          onPress={() => setModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Create tag"
        >
          <View style={styles.plusCircle}>
            <Ionicons name="add" size={20} color={theme.colors.onPrimary} />
          </View>
        </Pressable>

        {tags.length === 0 ? (
          <Text style={styles.emptyText}>Create tags to organize contacts</Text>
        ) : (
          <FlatList
            data={tags}
            horizontal
            keyExtractor={(item) => item.name}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item: tag }) => {
              const isSelected = selected.includes(tag.name);
              const color = tag.color || theme.colors.textLight;
              return (
                <Pressable
                  onPress={() => onToggle(tag.name)}
                  hitSlop={{ top: 4, bottom: 4 }}
                  style={[styles.chip, { borderColor: color, backgroundColor: isSelected ? color : 'transparent' }]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isSelected }}
                >
                  <Text style={[styles.chipText, { color: isSelected ? readableTextOn(color) : theme.colors.textLight }]}>
                    {tag.name}
                  </Text>
                </Pressable>
              );
            }}
          />
        )}
      </View>

      <CreateTagModal visible={modalVisible} onClose={() => setModalVisible(false)} onCreated={onCreated} />
    </View>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  label: {
    ...theme.typography.label,
    color: theme.colors.text,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  plusButton: {
    width: theme.hitTarget,
    height: theme.hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  chips: {
    gap: spacing.sm,
    alignItems: 'center',
    paddingRight: spacing.lg,
  },
  chip: {
    ...tagPill,
    borderWidth: 1,
  },
  chipText: {
    ...theme.typography.bodySmall,
  },
  emptyText: {
    flex: 1,
    ...theme.typography.footnote,
    color: theme.colors.textLight,
    fontStyle: 'italic',
  },
});

export default ContactTagsField;
