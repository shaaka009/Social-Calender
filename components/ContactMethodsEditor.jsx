import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { spacing, useTheme } from "../constants/theme";
import IconButton from "./IconButton";
import { textInputKeyboardProps } from "./KeyboardDoneAccessory";
import { formatPhone, isPhoneContactType } from "../helpers/common";
import {
  canonicalContactType,
  handleFieldValue,
  keyboardForContactType,
  matchContactTypes,
  placeholderForContactType,
  resolveContactType,
  showsHandlePrefix,
} from "../helpers/contactMethods";

let nextRowKey = 0;
const newRowKey = () => `row-${nextRowKey++}`;

/** Rows for the editor from a person's `phone` + `extra_contacts`. */
export function contactRowsFrom(phone, extraContacts) {
  return [
    { _key: newRowKey(), type: "Phone", value: formatPhone(phone) },
    ...(Array.isArray(extraContacts) ? extraContacts : []).map((c) => ({
      _key: newRowKey(),
      type: c?.type || "",
      value: isPhoneContactType(c?.type) ? formatPhone(c?.value) : handleFieldValue(c?.type, c?.value || ""),
    })),
  ];
}

/**
 * Payload fields from editor rows. Always returns both keys so removing or
 * emptying a row clears it on the server. The first "Phone" row with a value
 * becomes `phone`; everything else goes to `extra_contacts`.
 */
export function contactPayloadFrom(rows) {
  let phone = "";
  const extra = [];
  rows.forEach(({ type, value }) => {
    const t = canonicalContactType(type);
    const v = handleFieldValue(t, value || "").trim();
    if (!v) return;
    if (!phone && t.toLowerCase() === "phone") phone = formatPhone(v);
    else extra.push({ type: t || "Other", value: isPhoneContactType(t) ? formatPhone(v) : v });
  });
  return { phone, extra_contacts: extra };
}

/**
 * Editable list of {type, value} contact methods with add / remove.
 *
 * `fixedRows` render first and can't be removed or retyped, e.g. the profile's
 * contact email: [{ key, type, value, onChangeValue, keyboardType, onInfo, infoLabel }].
 */
const ContactMethodsEditor = ({ rows, onChange, fixedRows = [], addLabel = "Add contact method" }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [focusedIndex, setFocusedIndex] = useState(null);
  const blurTimer = useRef(null);
  const update = (index, patch) => onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const remove = (index) => onChange(rows.filter((_, i) => i !== index));
  const add = () => onChange([...rows, { _key: newRowKey(), type: "", value: "" }]);

  useEffect(() => () => clearTimeout(blurTimer.current), []);

  const openSuggestions = (index) => {
    clearTimeout(blurTimer.current);
    setFocusedIndex(index);
  };

  const closeSuggestionsSoon = () => {
    clearTimeout(blurTimer.current);
    blurTimer.current = setTimeout(() => setFocusedIndex(null), 200);
  };

  return (
    <View style={styles.container}>
      {fixedRows.map((row) => (
        <View key={row.key} style={styles.row}>
          <View style={[styles.typeInput, styles.fixedType]}>
            <Text style={styles.fixedTypeText} numberOfLines={1}>
              {row.type}
            </Text>
            {row.onInfo ? (
              <Pressable
                onPress={row.onInfo}
                hitSlop={13}
                accessibilityRole="button"
                accessibilityLabel={row.infoLabel || `About ${row.type}`}
              >
                <Ionicons name="information-circle-outline" size={18} color={theme.colors.textLight} />
              </Pressable>
            ) : null}
          </View>
          <TextInput
            style={styles.valueInput}
            value={row.value}
            onChangeText={row.onChangeValue}
            placeholder="Enter info"
            placeholderTextColor={theme.colors.placeholder}
            autoCapitalize="none"
            accessibilityLabel={row.type}
            {...textInputKeyboardProps({
              keyboardType: row.keyboardType || keyboardForContactType(row.type),
            })}
          />
          <View style={styles.removeSpacer} />
        </View>
      ))}

      {rows.map((row, index) => {
        const suggestions = focusedIndex === index ? matchContactTypes(row.type) : [];
        const keyboardType = keyboardForContactType(row.type);
        const handleType = showsHandlePrefix(row.type, "");
        const prefix = showsHandlePrefix(row.type, row.value);
        const fieldValue = handleType ? handleFieldValue(row.type, row.value) : row.value;
        const valueLabel = row.type || `Contact method ${index + 1}`;
        return (
          <View key={row._key ?? index} style={styles.rowBlock}>
            <View style={styles.row}>
              <TextInput
                style={styles.typeInput}
                value={row.type}
                onChangeText={(text) => update(index, { type: text })}
                onFocus={() => openSuggestions(index)}
                onBlur={closeSuggestionsSoon}
                placeholder="Type"
                placeholderTextColor={theme.colors.placeholder}
                autoCapitalize="words"
                autoCorrect={false}
                accessibilityLabel={`Contact method ${index + 1} type`}
                {...textInputKeyboardProps()}
              />
              {handleType ? (
                <View style={styles.handleField}>
                  {prefix ? (
                    <Text style={styles.atPrefix} accessibilityElementsHidden importantForAccessibility="no">
                      @
                    </Text>
                  ) : null}
                  <TextInput
                    style={styles.handleInput}
                    value={fieldValue}
                    onChangeText={(text) => update(index, { value: handleFieldValue(row.type, text) })}
                    onFocus={() => setFocusedIndex(null)}
                    placeholder={placeholderForContactType(row.type)}
                    placeholderTextColor={theme.colors.placeholder}
                    autoCapitalize="none"
                    accessibilityLabel={prefix ? `${valueLabel}, @` : valueLabel}
                    {...textInputKeyboardProps({ keyboardType })}
                  />
                </View>
              ) : (
                <TextInput
                  style={styles.valueInput}
                  value={row.value}
                  onChangeText={(text) => update(index, { value: text })}
                  onFocus={() => setFocusedIndex(null)}
                  placeholder={placeholderForContactType(row.type)}
                  placeholderTextColor={theme.colors.placeholder}
                  autoCapitalize={keyboardType === "default" && !resolveContactType(row.type) ? "sentences" : "none"}
                  accessibilityLabel={valueLabel}
                  {...textInputKeyboardProps({ keyboardType })}
                />
              )}
              <IconButton
                name="remove-circle-outline"
                color={theme.colors.dangerText}
                size={22}
                onPress={() => remove(index)}
                accessibilityLabel={`Remove ${row.type || "contact method"}`}
              />
            </View>
            {suggestions.length > 0 ? (
              <View style={styles.suggestions}>
                {suggestions.map((label) => (
                  <Pressable
                    key={label}
                    style={styles.suggestion}
                    onPressIn={() => {
                      clearTimeout(blurTimer.current);
                      update(index, { type: label, value: handleFieldValue(label, row.value) });
                      setFocusedIndex(null);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                  >
                    <Text style={styles.suggestionText}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}

      <Pressable onPress={add} style={styles.addButton} accessibilityRole="button" hitSlop={4}>
        <Ionicons name="add-circle-outline" size={20} color={theme.colors.primaryDark} />
        <Text style={styles.addText}>{addLabel}</Text>
      </Pressable>
    </View>
  );
};

const createStyles = (theme) => {
  const inputBase = {
    minHeight: theme.hitTarget,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
    backgroundColor: theme.colors.background,
  };
  return StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  rowBlock: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  typeInput: {
    ...inputBase,
    width: 132,
  },
  fixedType: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: theme.colors.backgroundSecondary,
  },
  fixedTypeText: {
    flexShrink: 1,
    fontSize: theme.fontSize.sm,
    fontWeight: "600",
    color: theme.colors.text,
  },
  valueInput: {
    ...inputBase,
    flex: 1,
  },
  handleField: {
    ...inputBase,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
  atPrefix: {
    paddingLeft: spacing.md,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
  },
  handleInput: {
    flex: 1,
    minHeight: theme.hitTarget,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
  },
  removeSpacer: {
    width: theme.hitTarget,
  },
  suggestions: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    overflow: "hidden",
    backgroundColor: theme.colors.elevated,
  },
  suggestion: {
    minHeight: theme.hitTarget,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  suggestionText: {
    ...theme.typography.body,
    color: theme.colors.text,
  },
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: spacing.xs,
    minHeight: theme.hitTarget,
  },
  addText: {
    fontSize: theme.fontSize.callout,
    fontWeight: "600",
    color: theme.colors.primaryDark,
  },
  });
};

export default ContactMethodsEditor;
