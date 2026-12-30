import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { spacing, useTheme } from '../constants/theme';
import IconButton from './IconButton';

/** Three-dot button that opens a small menu of destructive actions: [{ label, icon, onPress }]. */
const MoreMenu = ({ actions, disabled, accessibilityLabel = 'More options' }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const window = useWindowDimensions();
  const anchor = useRef(null);
  const pending = useRef(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);

  const show = () => anchor.current?.measureInWindow((x, y, width, height) => {
    const menuHeight = actions.length * theme.hitTarget + spacing.sm * 2;
    const below = y + height;
    setPosition({
      right: window.width - (x + width),
      top: below + menuHeight > window.height - spacing.xxxl ? y - menuHeight : below,
    });
    setOpen(true);
  });
  const close = () => setOpen(false);
  const runPending = () => {
    const action = pending.current;
    pending.current = null;
    action?.();
  };
  const choose = (action) => {
    pending.current = action;
    close();
    // iOS drops an alert or modal presented while this one is still closing.
    if (Platform.OS !== 'ios') runPending();
  };

  return (
    <View ref={anchor} collapsable={false}>
      <IconButton
        name="ellipsis-horizontal-circle-outline"
        onPress={show}
        disabled={disabled}
        accessibilityLabel={accessibilityLabel}
      />
      <Modal visible={open} transparent animationType="fade" onRequestClose={close} onDismiss={runPending}>
        <View style={styles.fill} accessibilityViewIsModal>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
          />
          <View style={[styles.menu, position]}>
            {actions.map((action) => (
              <Pressable
                key={action.label}
                style={({ pressed }) => [styles.option, pressed && styles.pressed]}
                onPress={() => choose(action.onPress)}
                accessibilityRole="button"
                accessibilityLabel={action.label}
              >
                <Ionicons name={action.icon} size={20} color={theme.colors.dangerText} />
                <Text style={styles.optionText}>{action.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (theme) => StyleSheet.create({
  fill: {
    flex: 1,
  },
  menu: {
    position: 'absolute',
    minWidth: 200,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    backgroundColor: theme.colors.elevated,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadows.medium,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: theme.hitTarget,
  },
  optionText: {
    ...theme.typography.body,
    color: theme.colors.dangerText,
  },
  pressed: {
    opacity: 0.6,
  },
});

export default MoreMenu;
