import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { screenPadding, spacing, useTheme } from '../../constants/theme';
import { groupContactsByCity, regionForPins } from '../../helpers/contactPins';
import { getMapComponents } from '../../helpers/maps';
import EmptyState from '../EmptyState';
import IconButton from '../IconButton';
import ContactCard from './ContactCard';

const contactName = ({ nickname, target }) => (
  nickname || `${target.first_name || ''} ${target.last_name || ''}`.trim()
);

const ContactsMap = ({ contacts, onContactPress }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { MapView, Marker } = getMapComponents();
  const mapRef = useRef(null);
  const [selectedCity, setSelectedCity] = useState(null);

  const pins = useMemo(() => groupContactsByCity(contacts), [contacts]);
  const region = useMemo(() => (pins.length ? regionForPins(pins) : null), [pins]);
  const pinsKey = pins.map((pin) => pin.city).sort().join('|');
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

  const handlePinPress = (pin) => {
    if (pin.contacts.length === 1) {
      setSelectedCity(null);
      onContactPress(pin.contacts[0]);
    } else {
      setSelectedCity(pin.city);
    }
  };

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={styles.map}
        initialRegion={region}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        moveOnMarkerPress={false}
      >
        {pins.map((pin) => (
          <Marker
            key={pin.city}
            coordinate={pin.coordinate}
            title={pin.contacts.length === 1 ? contactName(pin.contacts[0]) : `${pin.contacts.length} contacts`}
            pinColor={theme.colors.primary}
            onPress={() => handlePinPress(pin)}
          />
        ))}
      </MapView>

      {selected ? (
        <View style={styles.panel}>
          <View style={styles.panelHeader}>
            <Text style={styles.panelTitle} numberOfLines={1} accessibilityRole="header">
              {selected.city}
            </Text>
            <IconButton
              name="close"
              onPress={() => setSelectedCity(null)}
              accessibilityLabel="Close list"
              color={theme.colors.textLight}
            />
          </View>
          <FlatList
            data={selected.contacts}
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
  panel: {
    maxHeight: '50%',
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.background,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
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
