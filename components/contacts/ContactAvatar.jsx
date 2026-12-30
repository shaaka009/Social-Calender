import { Image } from 'expo-image';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../constants/theme';
import { getPersonAvatarColors, getPersonInitials } from '../../helpers/avatar';

const AVATAR_SIZE = 40;

const ContactAvatar = ({ person }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const avatarColors = getPersonAvatarColors(person);

  return (
    <View style={[styles.avatar, !person.profile_picture_url && { backgroundColor: avatarColors.bg }]}>
      {person.profile_picture_url ? (
        <Image
          source={{ uri: person.profile_picture_url }}
          style={styles.avatarImage}
          contentFit="cover"
        />
      ) : (
        <Text style={[styles.avatarText, { color: avatarColors.fg }]} maxFontSizeMultiplier={1.3}>
          {getPersonInitials(person)}
        </Text>
      )}
    </View>
  );
};

const createStyles = (theme) => StyleSheet.create({
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarText: {
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
});

export default ContactAvatar;
