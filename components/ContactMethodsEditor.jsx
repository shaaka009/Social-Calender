import { Ionicons } from "@expo/vector-icons";
import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { spacing, useTheme } from "../constants/theme";
import IconButton from "./IconButton";
import { textInputKeyboardProps } from "./KeyboardDoneAccessory";

let nextRowKey = 0;
const newRowKey = () => `row-${nextRowKey++}`;

const keyboardFor = (type) => {
  const t = (type || "").trim().toLowerCase();
  if (t === "phone" || t === "mobile" || t === "work phone") return "phone-pad";
  if (t.includes("email")) return "email-address";
  if (t === "website" || t === "url") return "url";
  return "default";
};

/** Rows for the editor from a person's `phone` + `extra_contacts`. */
export function contactRowsFrom(phone, extraContacts) {
  return [
    { _key: newRowKey(), type: "Phone", value: phone || "" },
    ...(Array.isArray(extraContacts) ? extraContacts : []).map((c) => ({
      _key: newRowKey(),
      type: c?.type || "",
      value: c?.value || "",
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
    const t = (type || "").trim();
    const v = (value || "").trim();
    if (!v) return;
    if (!phone && t.toLowerCase() === "phone") phone = v;
    else extra.push({ type: t || "Other", value: v });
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
  const update = (index, patch) => onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const remove = (index) => onChange(rows.filter((_, i) => i !== index));
  const add = () => onChange([...rows, { _key: newRowKey(), type: "", value: "" }]);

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
              keyboardType: row.keyboardType || keyboardFor(row.type),
            })}
          />
          <View style={styles.removeSpacer} />
        </View>
      ))}

      {rows.map((row, index) => (
        <View key={row._key ?? index} style={styles.row}>
          <TextInput
            style={styles.typeInput}
            value={row.type}
            onChangeText={(text) => update(index, { type: text })}
            placeholder="Type"
            placeholderTextColor={theme.colors.placeholder}
            autoCapitalize="words"
            accessibilityLabel={`Contact method ${index + 1} type`}
            {...textInputKeyboardProps()}
          />
          <TextInput
            style={styles.valueInput}
            value={row.value}
            onChangeText={(text) => update(index, { value: text })}
            placeholder={row.type ? `Enter ${row.type.toLowerCase()}` : "Enter info"}
            placeholderTextColor={theme.colors.placeholder}
            autoCapitalize={keyboardFor(row.type) === "default" ? "sentences" : "none"}
            accessibilityLabel={row.type || `Contact method ${index + 1}`}
            {...textInputKeyboardProps({ keyboardType: keyboardFor(row.type) })}
          />
          <IconButton
            name="remove-circle-outline"
            color={theme.colors.dangerText}
            size={22}
            onPress={() => remove(index)}
            accessibilityLabel={`Remove ${row.type || "contact method"}`}
          />
        </View>
      ))}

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
  removeSpacer: {
    width: theme.hitTarget,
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
