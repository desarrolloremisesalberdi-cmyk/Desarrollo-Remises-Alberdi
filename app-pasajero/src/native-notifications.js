import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { API_URL } from './config';
import { apiFetch, sessionToken } from './session';
import appConfig from '../app.json';

const channel = 'alberdi-viajes-v1';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  }),
});

async function prepareChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(channel, {
      name: 'Estado del viaje',
      importance: Notifications.AndroidImportance.DEFAULT,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }
}

export function useNativeNotifications(refreshTrip) {
  useEffect(() => {
    let mounted = true;
    async function enable() {
      await prepareChannel();
      if (!mounted) return;
      const current = await Notifications.getPermissionsAsync();
      const permission = !current.granted && current.canAskAgain
        ? await Notifications.requestPermissionsAsync() : current;
      const session = sessionToken();
      if (!mounted || !session || !permission.granted || Platform.OS !== 'android' ||
          process.env.EXPO_PUBLIC_ALBERDI_ENV !== 'production') return;
      const { data: token } = await Notifications.getExpoPushTokenAsync({
        projectId: appConfig.expo.extra.eas.projectId,
      });
      if (!mounted || session !== sessionToken()) return;
      await apiFetch(API_URL + '/api/push/expo/vincular', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
    }
    enable().catch(() => {});
    function resume() {
      if (!mounted) return;
      Notifications.clearLastNotificationResponse();
      // Recovery reads the authenticated snapshot and never trusts the notification payload.
      refreshTrip();
    }
    const subscription = Notifications.addNotificationResponseReceivedListener(resume);
    if (Notifications.getLastNotificationResponse()) resume();
    return () => { mounted = false; subscription.remove(); };
  }, [refreshTrip]);
}
