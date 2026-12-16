import React, { useRef } from "react";
import { View } from "react-native";
import { getMapComponents } from "../helpers/maps";

// MapKit's first event is it fitting the frame. The event after animateToRegion is the return.
function shifted(next, rest) {
  return (
    Math.abs(next.latitude - rest.latitude) > 0.002 ||
    Math.abs(next.longitude - rest.longitude) > 0.002 ||
    Math.abs(next.latitudeDelta - rest.latitudeDelta) / rest.latitudeDelta > 0.08
  );
}

const LocationMap = ({ region, style, onInteractionChange }) => {
  const { MapView, Marker } = getMapComponents();
  const mapRef = useRef(null);
  const rest = useRef(null);
  const settling = useRef(false);
  if (!MapView) return null;

  const release = () => onInteractionChange?.(false);

  return (
    <View
      style={style}
      onTouchStart={() => onInteractionChange?.(true)}
      onTouchEnd={release}
      onTouchCancel={release}
    >
      <MapView
        ref={mapRef}
        style={{ flex: 1 }}
        initialRegion={region}
        rotateEnabled={false}
        pitchEnabled={false}
        onRegionChangeComplete={(next) => {
          if (settling.current) {
            settling.current = false;
            rest.current = next;
            return;
          }
          if (!rest.current) {
            rest.current = next;
            return;
          }
          if (!shifted(next, rest.current)) return;
          settling.current = true;
          mapRef.current?.animateToRegion({ ...rest.current }, 280);
        }}
      >
        <Marker coordinate={region} />
      </MapView>
    </View>
  );
};

export default LocationMap;
