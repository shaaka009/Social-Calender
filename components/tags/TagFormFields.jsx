import { Ionicons } from "@expo/vector-icons";
import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { TAG_COLOR_OPTIONS } from "../../constants/tagColors";
import { spacing, useTheme } from "../../constants/theme";
import { readableTextOn } from "../../helpers/color";
import { textInputKeyboardProps } from "../KeyboardDoneAccessory";

const COLOR_NAMES = {
  "#a03f3c": "Red",
  "#9d4616": "Rust",
  "#855b00": "Gold",
  "#27762f": "Green",
  "#007974": "Teal",
  "#1666aa": "Blue",
  "#5d55a9": "Purple",
  "#9a3d62": "Rose",
  "#3d4f96": "Indigo",
  "#556820": "Olive",
  "#6d4a30": "Brown",
  "#0d6e82": "Cyan",
};

const TagFormFields = ({
  name,
  color,
  onChangeName,
  onSelectColor,
  colorOptions = TAG_COLOR_OPTIONS,
}) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View accessible={false}>
      <Text style={styles.label} accessible={false}>
        Name
      </Text>
      <TextInput
        style={styles.input}
        placeholder="Tag name"
        placeholderTextColor={theme.colors.placeholder}
        value={name}
        onChangeText={onChangeName}
        autoCapitalize="sentences"
        accessible
        accessibilityLabel="Tag name"
        accessibilityHint="Enter a name for this tag"
        {...textInputKeyboardProps()}
      />
      <Text style={[styles.label, styles.labelSpacing]} accessible={false}>
        Color
      </Text>
      <View
        style={styles.colorsRow}
        accessible={false}
        accessibilityRole="radiogroup"
        accessibilityLabel="Tag color"
      >
        {colorOptions.map((c) => {
          const selected = color === c;
          return (
            <Pressable
              key={c}
              style={[styles.colorDot, { backgroundColor: c }, selected && styles.colorDotSelected]}
              onPress={() => onSelectColor(c)}
              hitSlop={6}
              accessible
              accessibilityRole="radio"
              accessibilityLabel={COLOR_NAMES[c] || c}
              accessibilityState={{ selected, checked: selected }}
            >
              {selected ? <Ionicons name="checkmark" size={16} color={readableTextOn(c)} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

const DOT_SIZE = 32;

const createStyles = (theme) => StyleSheet.create({
  label: {
    ...theme.typography.label,
    color: theme.colors.textLight,
    marginBottom: spacing.sm,
  },
  labelSpacing: {
    marginTop: spacing.md,
  },
  input: {
    backgroundColor: theme.colors.backgroundSecondary,
    borderRadius: theme.radius.xs,
    padding: spacing.md,
    minHeight: theme.hitTarget,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  colorsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  colorDot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    borderWidth: 2,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  colorDotSelected: {
    borderColor: theme.colors.text,
  },
});

export default TagFormFields;
