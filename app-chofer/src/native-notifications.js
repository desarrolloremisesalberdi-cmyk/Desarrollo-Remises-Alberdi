import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { API_URL } from './config';
import { apiFetch, sessionToken } from './session';
import appConfig from '../app.json';

const channel = 'alberdi-ofertas-v1';
const sound = 'oferta-alberdi.wav';
const offerAlerts = new Map();

Notifications.setNotificationHandler({
  handleNotification: async notification => {
    const data = notification.request.content.data;
    let show = true;
    if (data?.offerId && data.localOffer !== true) {
      const now = Date.now();
      const expires = Date.parse(data.expiresAt);
      show = Number.isFinite(expires) && expires > now && !(offerAlerts.get(data.offerId) > now);
      if (show) offerAlerts.set(data.offerId, expires);
    }
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
  },
});

async function prepareChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(channel, {
      name: 'Nuevas solicitudes',
      importance: Notifications.AndroidImportance.HIGH,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      sound, vibrationPattern: [0, 250, 150, 250],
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

export async function alertValidOffer(offer) {
  const expires = Date.parse(offer?.oferta_vence_en);
  const now = Date.now();
  if (!offer?.id || !Number.isFinite(expires) || expires <= now) return;
  const id = String(offer.id);
  for (const [id, until] of offerAlerts) if (until <= now) offerAlerts.delete(id);
  if (offerAlerts.has(id)) return;
  offerAlerts.set(id, expires);
  try {
    await prepareChannel();
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted || expires <= Date.now()) { offerAlerts.delete(id); return; }
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Radio Taxis Alberdi',
        body: 'Nueva solicitud. Abrí la app para ver los detalles.',
        sound,
        data: { offerId: id, localOffer: true },
      },
      trigger: Platform.OS === 'android' ? { channelId: channel } : null,
    });
  } catch {
    offerAlerts.delete(id);
  }
}
