import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { TAG_COLOR_OPTIONS } from "../../constants/tagColors";
import { spacing, useTheme } from "../../constants/theme";
import { textInputKeyboardProps } from "../KeyboardDoneAccessory";

const COLOR_NAMES = {
  "#ff8c00": "Orange",
  "#ff4d4f": "Red",
  "#40a9ff": "Blue",
  "#52c41a": "Green",
  "#faad14": "Yellow",
  "#722ed1": "Purple",
  "#13c2c2": "Teal",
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
        {colorOptions.map((c) => (
          <Pressable
            key={c}
            style={[styles.colorDot, { backgroundColor: c }, color === c && styles.colorDotSelected]}
            onPress={() => onSelectColor(c)}
            hitSlop={6}
            accessible
            accessibilityRole="radio"
            accessibilityLabel={COLOR_NAMES[c] || c}
            accessibilityState={{ selected: color === c, checked: color === c }}
          />
        ))}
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
  },
  colorDotSelected: {
    borderColor: theme.colors.text,
  },
});

export default TagFormFields;
