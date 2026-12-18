import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spacing, useTheme } from '../../constants/theme';

const HeaderGreeting = ({ user }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  return (
    <View style={styles.container}>
      <Text style={styles.greeting} accessibilityRole="header">
        {getGreeting()}, {user?.first_name || 'there'}!
      </Text>
      <Text style={styles.subtitle}>Here&apos;s what&apos;s happening in your social circle</Text>
    </View>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    marginBottom: spacing.xl,
  },
  greeting: {
    ...theme.typography.title,
    color: theme.colors.text,
    marginBottom: spacing.xs,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textLight,
  },
});

export default HeaderGreeting;
