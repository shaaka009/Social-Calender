import React, { useEffect, useRef, useState, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { spacing, useTheme } from "../constants/theme";
import { canonicalCity, searchCities } from "../helpers/cities";
import CustomInput from "./CustomInput";

const CityLocationField = ({ value = "", onChange, optional = false, error = "", hint }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [text, setText] = useState(value || "");
  const [open, setOpen] = useState(false);
  const lastEmitted = useRef(value || "");
  const blurTimer = useRef(null);

  useEffect(() => {
    if ((value || "") === lastEmitted.current) return;
    setText(value || "");
    lastEmitted.current = value || "";
  }, [value]);

  useEffect(() => () => clearTimeout(blurTimer.current), []);

  const exact = canonicalCity(text);
  const suggestions = open && !(exact && exact.toLowerCase() === text.trim().toLowerCase())
    ? searchCities(text)
    : [];
  const showEmpty = open && text.trim().length >= 2 && suggestions.length === 0 && !exact;

  const commit = (next) => {
    clearTimeout(blurTimer.current);
    lastEmitted.current = next;
    setText(next);
    setOpen(false);
    onChange?.(next);
  };

  return (
    <View style={styles.container}>
      <CustomInput
        label={optional ? "Location (Optional)" : "Location"}
        placeholder="City"
        value={text}
        onChangeText={(next) => {
          setText(next);
          setOpen(true);
          const canonical = canonicalCity(next);
          const stored = canonical || next;
          lastEmitted.current = stored;
          onChange?.(stored);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 200);
        }}
        autoCapitalize="words"
        autoCorrect={false}
      />
      {suggestions.length > 0 ? (
        <View style={styles.suggestions}>
          {suggestions.map((label) => (
            <Pressable
              key={label}
              style={styles.suggestion}
              onPressIn={() => commit(label)}
              accessibilityRole="button"
              accessibilityLabel={label}
            >
              <Text style={styles.suggestionText} numberOfLines={2}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {showEmpty ? <Text style={styles.hint}>No matching city. Try a nearby one.</Text> : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <Text style={styles.hint}>
        {hint || "Your connections can see this city on your profile and on their map. Clear it to hide it."}
      </Text>
      <Text style={styles.credit}>City list from GeoNames</Text>
    </View>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    gap: spacing.sm,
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
  hint: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
  errorText: {
    ...theme.typography.footnote,
    color: theme.colors.dangerText,
  },
  credit: {
    ...theme.typography.caption,
    color: theme.colors.textLight,
  },
});

export default CityLocationField;
