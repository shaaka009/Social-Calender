import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spacing, useTheme } from '../../constants/theme';
import { answerPushOffer, shouldOfferPush } from '../../helpers/push';
import CustomButton from '../CustomButton';

/** Asks once per device before iOS shows its own permission prompt. */
const PushPrompt = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    shouldOfferPush().then(setVisible).catch(() => {});
  }, []);

  if (!visible) return null;

  const answer = (accept) => {
    setVisible(false);
    answerPushOffer(accept).catch(() => {});
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">Get reminders and invites on your phone?</Text>
      <Text style={styles.body}>
        You can change this anytime in Settings. See our{' '}
        <Text
          style={styles.link}
          accessibilityRole="link"
          onPress={() => WebBrowser.openBrowserAsync('https://join-social.com/privacy').catch(() => {})}
        >
          Privacy Policy
        </Text>
        .
      </Text>
      <View style={styles.actions}>
        <CustomButton title="Turn on" size="sm" onPress={() => answer(true)} />
        <CustomButton title="Not now" size="sm" variant="text" onPress={() => answer(false)} />
      </View>
    </View>
  );
};

const createStyles = (theme) => StyleSheet.create({
  card: {
    padding: spacing.lg,
    marginBottom: spacing.xl,
    gap: spacing.sm,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
  },
  title: {
    ...theme.typography.bodyStrong,
    color: theme.colors.text,
  },
  body: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
  link: {
    color: theme.colors.primaryDark,
    textDecorationLine: 'underline',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});

export default PushPrompt;
