import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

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
      if (!current.granted && current.canAskAgain) await Notifications.requestPermissionsAsync();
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
