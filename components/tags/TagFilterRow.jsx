import React, { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { spacing, useTheme } from '../../constants/theme';
import { readableTextOn } from '../../helpers/color';
import { orderFilterTags } from '../../helpers/orderFilterTags';
import AnimatedTagFilterChip from './AnimatedTagFilterChip';

const SLIDE = LinearTransition.duration(280);

/**
 * Horizontal tag filters. A tag slides to the front when turned on.
 * The scroll position stays put so more tags can be picked from here.
 */
const TagFilterRow = ({ tags, selectedNames, onToggle, onLongPress }) => {
  const theme = useTheme();
  const ordered = useMemo(
    () => orderFilterTags(tags, selectedNames),
    [tags, selectedNames]
  );

  return (
    <Animated.ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.row}
    >
      {ordered.map((tag, index) => {
        const isSelected = selectedNames.includes(tag.name);
        const color = tag.color || theme.colors.textLight;
        return (
          <Animated.View
            key={String(tag.id)}
            layout={SLIDE}
            collapsable={false}
            style={index < ordered.length - 1 ? styles.gap : null}
          >
            <AnimatedTagFilterChip
              label={tag.name}
              selected={isSelected}
              borderColor={color}
              backgroundColor={isSelected ? color : 'transparent'}
              textColor={isSelected ? readableTextOn(color) : theme.colors.textLight}
              onPress={() => onToggle(tag.name)}
              onLongPress={() => onLongPress(tag)}
              delayLongPress={300}
            />
          </Animated.View>
        );
      })}
    </Animated.ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    minWidth: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.xs,
    paddingLeft: spacing.xs,
    paddingRight: spacing.xxxl,
  },
  gap: {
    marginRight: spacing.sm,
  },
});

export default TagFilterRow;
