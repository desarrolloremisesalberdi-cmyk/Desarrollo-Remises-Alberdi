import React, { useEffect, useState } from 'react';
import { AppState, Image, Linking, Pressable, Text, View } from 'react-native';
import { API_URL } from './config';
import { apiFetch } from './session';

export default function AdvertisementBanner({ visible }) {
  const [advertisement, setAdvertisement] = useState(null);
  useEffect(() => {
    setAdvertisement(null);
    if (!visible) return;
    const controller = new AbortController();
    async function refresh() {
      if (AppState.currentState !== 'active') return;
      try {
        const response = await apiFetch(API_URL + '/api/publicidad/actual', { signal: controller.signal });
        const data = response.ok ? await response.json() : null;
        if (!controller.signal.aborted) setAdvertisement(data?.advertisement || null);
      } catch {
        if (!controller.signal.aborted) setAdvertisement(null);
      }
    }
    refresh();
    const timer = setInterval(refresh, 15000);
    const lifecycle = AppState.addEventListener('change', refresh);
    return () => { controller.abort(); clearInterval(timer); lifecycle.remove(); };
  }, [visible]);
  if (!visible || !advertisement) return null;
  return (
    <View style={{ flexDirection: 'row', flexShrink: 0, alignItems: 'center', gap: 8, paddingVertical: 5 }}>
      {advertisement.image && <Image source={{ uri: advertisement.image }} style={{ width: 28, height: 28, borderRadius: 4 }} />}
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: '#94a3b8', fontSize: 10 }}>Publicidad · {advertisement.name}</Text>
        <Text numberOfLines={1} style={{ color: '#f8fafc', fontSize: 12 }}>{advertisement.text}</Text>
        {advertisement.website && (
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(advertisement.website).catch(() => {})}>
            <Text style={{ color: '#38bdf8', fontSize: 11 }}>Visitar sitio</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
