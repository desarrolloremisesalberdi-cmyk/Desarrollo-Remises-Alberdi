import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { API_URL } from './config';
import { apiFetch } from './session';

export function useActiveTrip(socket, onSnapshot) {
  const latest = useRef(onSnapshot);
  const refreshRef = useRef(null);
  latest.current = onSnapshot;

  useEffect(() => {
    let generation = 0;
    let closed = false;
    async function refresh() {
      const request = ++generation;
      try {
        const response = await apiFetch(`${API_URL}/api/viajes/activo`);
        if (!response.ok) return;
        const snapshot = await response.json();
        if (!closed && request === generation && snapshot.success) latest.current(snapshot);
      } catch {
        // A network failure is not an authoritative trip state.
      }
    }
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    const browser = typeof window === 'undefined' ? null : window;
    const document = browser?.document;
    const onVisible = () => { if (!document.hidden) refresh(); };
    browser?.addEventListener?.('online', refresh);
    document?.addEventListener('visibilitychange', onVisible);
    const refreshEvents = ['connect', 'new_ride_request', 'ride_accepted', 'driver_arrived', 'ride_started',
      'ride_cancelled', 'ride_finished', 'comprobante_recibido', 'comprobante_validado'];
    for (const event of refreshEvents) socket?.on(event, refresh);
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') refresh();
    }, 8000);
    refreshRef.current = refresh;
    refresh();
    return () => {
      closed = true;
      if (refreshRef.current === refresh) refreshRef.current = null;
      appState.remove();
      browser?.removeEventListener?.('online', refresh);
      document?.removeEventListener('visibilitychange', onVisible);
      for (const event of refreshEvents) socket?.off(event, refresh);
      clearInterval(timer);
    };
  }, [socket]);
  return useCallback(() => refreshRef.current?.(), []);
}
