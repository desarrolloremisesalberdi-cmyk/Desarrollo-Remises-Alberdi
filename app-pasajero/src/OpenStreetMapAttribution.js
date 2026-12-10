import React from 'react';
import { Linking, Text } from 'react-native';

export default function OpenStreetMapAttribution() {
  return (
    <Text
      accessibilityRole="link"
      style={{ backgroundColor: '#fff', color: '#475569', fontSize: 12, padding: 8 }}
      onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')}
    >
      Datos de OpenStreetMap
    </Text>
  );
}
