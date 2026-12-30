import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, StyleSheet, Text, View } from 'react-native';
import { screenPadding, spacing, useTheme } from '../../constants/theme';
import { groupContactsByCity, regionForPins } from '../../helpers/contactPins';
import { getMapComponents } from '../../helpers/maps';
import EmptyState from '../EmptyState';
import IconButton from '../IconButton';
import ContactAvatar from './ContactAvatar';
import ContactCard from './ContactCard';

const MARKER_CENTER = { x: 0.5, y: 0.5 };

const contactName = ({ nickname, target }) => (
  nickname || `${target.first_name || ''} ${target.last_name || ''}`.trim()
);

/** The view and empty state follow `contacts`. `filteredContacts` decides which pins show, and `filtered` lists them below the map. */
const ContactsMap = ({ contacts, filteredContacts, filtered, onContactPress }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { MapView, Marker } = getMapComponents();
  const mapRef = useRef(null);
  const [selectedCity, setSelectedCity] = useState(null);

  const allPins = useMemo(() => groupContactsByCity(contacts), [contacts]);
  const pins = useMemo(() => groupContactsByCity(filteredContacts), [filteredContacts]);
  const region = useMemo(() => (allPins.length ? regionForPins(allPins) : null), [allPins]);
  const pinsKey = allPins.map((pin) => pin.city).sort().join('|');
  const shownKey = useRef(pinsKey);

  // Refit only when the set of cities changes, so a background refresh keeps the user's view.
  useEffect(() => {
    if (shownKey.current === pinsKey) return;
    shownKey.current = pinsKey;
    if (region) mapRef.current?.animateToRegion(region, 300);
  }, [pinsKey, region]);

  if (!MapView) return null;
  if (!region) {
    return (
      <EmptyState
        icon="map-outline"
        title="No contacts on the map"
        message="Connections who added a city to their profile appear here."
      />
    );
  }

  const selected = pins.find((pin) => pin.city === selectedCity && pin.contacts.length > 1);
  // Forget a city the filters emptied, so its list doesn't reopen later.
  if (selectedCity && !selected) setSelectedCity(null);
  const listed = selected ? selected.contacts : filtered ? pins.flatMap((pin) => pin.contacts) : null;
  const listTitle = selected?.city
    || (listed?.length ? `${listed.length} ${listed.length === 1 ? 'contact' : 'contacts'} on the map` : 'No matches on the map');

  const handlePinPress = (pin) => {
    if (pin.contacts.length === 1) {
      setSelectedCity(null);
      onContactPress(pin.contacts[0]);
    } else {
      setSelectedCity(pin.city);
    }
  };

  return (
    <View style={styles.container} onTouchStart={Keyboard.dismiss}>
      <MapView
        ref={mapRef}
        style={styles.map}
        initialRegion={region}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        moveOnMarkerPress={false}
      >
        {pins.map((pin) => {
          const count = pin.contacts.length;
          const shown = pin.contacts.find((contact) => contact.target.profile_picture_url) || pin.contacts[0];
          return (
            <Marker
              key={pin.city}
              coordinate={pin.coordinate}
              title={count === 1 ? contactName(shown) : `${count} contacts`}
              anchor={MARKER_CENTER}
              onPress={() => handlePinPress(pin)}
            >
              <View style={styles.marker} collapsable={false}>
                <View style={styles.ring}>
                  <ContactAvatar person={shown.target} />
                </View>
                {count > 1 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText} maxFontSizeMultiplier={1.3}>{count}</Text>
                  </View>
                )}
              </View>
            </Marker>
          );
        })}
      </MapView>

      {listed ? (
        <View style={styles.panel}>
          <View style={styles.panelHeader}>
            <Text style={styles.panelTitle} numberOfLines={1} accessibilityRole="header">
              {listTitle}
            </Text>
            {selected && (
              <IconButton
                name="close"
                onPress={() => setSelectedCity(null)}
                accessibilityLabel="Close list"
                color={theme.colors.textLight}
              />
            )}
          </View>
          <FlatList
            data={listed}
            keyExtractor={(item) => item.id.toString()}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => <ContactCard contact={item} onPress={onContactPress} />}
          />
        </View>
      ) : null}
    </View>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    flex: 1,
  },
  // Padding keeps the badge inside the marker, where Android would clip it.
  marker: {
    padding: spacing.xs,
  },
  ring: {
    borderWidth: 2,
    borderColor: theme.colors.primary,
    borderRadius: 22,
    backgroundColor: theme.colors.background,
  },
  badge: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: spacing.xxs,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: theme.colors.onPrimary,
    fontSize: theme.fontSize.xs,
    fontWeight: '700',
  },
  panel: {
    maxHeight: '50%',
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.background,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: theme.hitTarget,
    paddingLeft: screenPadding,
    paddingRight: spacing.sm,
  },
  panelTitle: {
    flex: 1,
    ...theme.typography.bodyStrong,
    color: theme.colors.text,
  },
});

export default ContactsMap;
