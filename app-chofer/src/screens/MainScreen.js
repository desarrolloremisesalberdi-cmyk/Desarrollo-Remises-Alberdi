import AdvertisementBanner from '../AdvertisementBanner';
import { useRouteAnchor } from '../use-route-anchor';
import { useNativeNotifications, alertValidOffer } from '../native-notifications';
import { useActiveTrip } from '../use-active-trip';
import { attachSessionSocket, readAttachment, readTripReceipt, apiFetch, onSessionLost, sessionToken, clearSession } from '../session';
import { API_URL as SOCKET_URL } from '../config';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { View, StyleSheet, Text, TouchableOpacity, useColorScheme, Alert, AppState, Image, Dimensions, ScrollView, Vibration, ActivityIndicator, Modal, Linking, Platform } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { io } from 'socket.io-client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { obtenerRutaGuiada, calcularEstadoNavegacionEnVivo, formatearDistancia } from '../utils/guidedNavigation';

const LOCATION_BACKGROUND_TASK = 'ALBERDI_DRIVER_BACKGROUND_LOCATION';

// Variables de sincronización para que la tarea nativa en segundo plano acceda al socket y chofer
let globalSocket = null;
let globalChofer = null;
let globalActiveTrip = null;
let globalViajeTelefonico = null;

try {
  if (TaskManager && typeof TaskManager.isTaskDefined === 'function') {
    if (!TaskManager.isTaskDefined(LOCATION_BACKGROUND_TASK)) {
      TaskManager.defineTask(LOCATION_BACKGROUND_TASK, ({ data, error }) => {
        if (error) {
          console.log('Error en tarea nativa de ubicación en segundo plano:', error);
          return;
        }
        if (data && data.locations && data.locations.length > 0) {
          const loc = data.locations[0];
          const { latitude, longitude } = loc.coords;
          if (globalSocket && globalChofer) {
            const ocupado = Boolean(globalActiveTrip || globalViajeTelefonico);
            globalSocket.emit('update_location', {
              chofer_id: globalChofer.id,
              dni: globalChofer.dni,
              movil: globalChofer.numero_movil,
              isOnline: !ocupado,
              estado: ocupado ? 'ocupado' : 'libre',
              lat: latitude,
              lng: longitude,
              gps_timestamp: loc.timestamp,
              foto_url: globalChofer.foto_url || null,
            });
          }
        }
      });
    }
  }
} catch (taskErr) {
  console.log('Aviso al definir tarea nativa de fondo:', taskErr);
}

export default function MainScreen({ route, navigation }) {
  const [panelOculto, setPanelOculto] = useState(false);
  const [panelHeight, setPanelHeight] = useState(0);
  const [mapReady, setMapReady] = useState(false);
  const [followMap, setFollowMap] = useState(true);
  const followMapRef = useRef(true);
  function setMapFollowing(value) { followMapRef.current = value; setFollowMap(value); }
  const insets = useSafeAreaInsets();
  const panelBottomPadding = panelOculto ? 56 : Math.max(0, Math.round(panelHeight - insets.bottom));
  const mapPadding = useMemo(
    () => ({ top: 0, left: 0, right: 0, bottom: panelBottomPadding }),
    [panelBottomPadding]
  );
  const initialRegion = useMemo(() => ({
    latitude: route?.params?.initialLocation?.latitude ?? -33.044167,
    longitude: route?.params?.initialLocation?.longitude ?? -61.168056,
    latitudeDelta: 0.02,
    longitudeDelta: 0.02,
  }), []);
  const mapRef = useRef(null);
  // Estado automático: el chofer inicia siempre como LIBRE (isOnline = true) y pasa a OCUPADO solo cuando tiene viaje activo
  const [isOnline, setIsOnline] = useState(true);
  const [viajeTelefonicoActivo, setViajeTelefonicoActivo] = useState(false);
  const [activeTrip, setActiveTrip] = useState(null);
  const [driverGps, setDriverGps] = useState(null);
  const [tripQuote, setTripQuote] = useState(null);
  const [location, setLocation] = useState(() => route?.params?.initialLocation || null);
  const [socket, setSocket] = useState(null);
  const [incomingRide, setIncomingRide] = useState(null);
  const [confirmadoJubilado, setConfirmadoJubilado] = useState(false);
  const [recaudacionHoy, setRecaudacionHoy] = useState(0);
  
  const [enEspera, setEnEspera] = useState(false);
  const [minutosEspera, setMinutosEspera] = useState(0);
  const [esperaIntervalId, setEsperaIntervalId] = useState(null);

  // Estados para comprobante de pago anticipado
  const [comprobanteRecibido, setComprobanteRecibido] = useState(null);
  const [comprobanteAprobado, setComprobanteAprobado] = useState(false);
  const [validandoComprobante, setValidandoComprobante] = useState(false);
  const [modalVerComprobante, setModalVerComprobante] = useState(false);

  // Estados de Navegación GPS Guiada Paso a Paso (Turn-by-Turn)
  const [guidedRoute, setGuidedRoute] = useState(null);
  const [navStatus, setNavStatus] = useState(null);
  const [navStepIndex, setNavStepIndex] = useState(1);

  const abrirNavegacionVozGoogleMaps = (destLat, destLng) => {
    if (!destLat || !destLng) return;
    const urlNative = Platform.OS === 'ios'
      ? `comgooglemaps://?daddr=${destLat},${destLng}&directionsmode=driving`
      : `google.navigation:q=${destLat},${destLng}&mode=d`;
    const urlWeb = `https://www.google.com/maps/dir/?api=1&destination=${destLat},${destLng}&travelmode=driving`;

    Linking.canOpenURL(urlNative)
      .then((supported) => {
        if (supported) {
          return Linking.openURL(urlNative);
        }
        return Linking.openURL(urlWeb);
      })
      .catch(() => Linking.openURL(urlWeb));
  };
  
  // En React Native (sin web) simularemos un chofer si no viene por params
  const chofer = route?.params?.chofer || { id: 'sim-native', dni: 'sim' };

  const isDarkMode = true; // Siempre oscuro
  const theme = isDarkMode ? darkTheme : lightTheme;

  const locationRef = useRef(location);
  const isOnlineRef = useRef(isOnline);
  const activeTripRef = useRef(activeTrip);
  const viajeTelefonicoRef = useRef(viajeTelefonicoActivo);

  const refreshTrip = useActiveTrip(socket, ({ viaje, chofer: gps }) => {
    setDriverGps(previous => {
      const next = gps || null;
      if (previous === next) return previous;
      if (previous && next &&
          previous.lat === next.lat &&
          previous.lng === next.lng &&
          previous.ubicacion_desactualizada === next.ubicacion_desactualizada) {
        return previous;
      }
      return next;
    });
    const pendiente = viaje?.estado === 'solicitado';
    if (pendiente) void alertValidOffer(viaje);
    if (viaje && Object.hasOwn(viaje, 'espera_iniciada_en')) {
      setEnEspera(Boolean(viaje.espera_iniciada_en));
      if (viaje.espera_iniciada_en) setMinutosEspera(Math.max(0, Math.floor((Date.now() - Date.parse(viaje.espera_iniciada_en)) / 60000)) + (viaje.espera_minutos || 0));
    }
    setIncomingRide(previous => {
      if (!pendiente) return previous ? null : previous;
      const next = { ...viaje, chofer_destinado_id: viaje.oferta_chofer_id };
      if (previous && JSON.stringify(previous) === JSON.stringify(next)) return previous;
      return next;
    });
    setActiveTrip(previous => {
      if (!viaje || pendiente) return previous ? null : previous;
      const estado = viaje.estado === 'en_curso' ? 'en_viaje' : viaje.estado;
      const merged = { ...(previous?.id === viaje.id ? previous : {}), ...viaje, estado };
      if (previous && JSON.stringify(previous) === JSON.stringify(merged)) return previous;
      return merged;
    });
  });
  useNativeNotifications(refreshTrip);
  const hasActiveTrip = Boolean(activeTrip);

  useEffect(() => {
    let current = true;
    const id = activeTrip?.id;
    const status = activeTrip?.comprobante_estado;
    if (!id || status === undefined) return;
    setComprobanteAprobado(status === 'aprobado');
    if (status === 'enviado') {
      readTripReceipt(id).then(image => {
        if (current && image) setComprobanteRecibido(image);
      }).catch(() => {});
    } else {
      setComprobanteRecibido(null);
    }
    return () => { current = false; };
  }, [activeTrip?.id, activeTrip?.comprobante_estado]);

  useEffect(() => onSessionLost(() => navigation.replace('Login')), [navigation]);
  useEffect(() => { locationRef.current = location; }, [location]);
  useEffect(() => { isOnlineRef.current = isOnline; }, [isOnline]);
  useEffect(() => { activeTripRef.current = activeTrip; }, [activeTrip]);
  useEffect(() => { viajeTelefonicoRef.current = viajeTelefonicoActivo; }, [viajeTelefonicoActivo]);

  useEffect(() => { AsyncStorage.removeItem('chofer_active_trip').catch(() => {}); }, []);

  // Sincronizar referencias para la tarea de segundo plano nativa
  useEffect(() => {
    globalSocket = socket;
    globalChofer = chofer;
    globalActiveTrip = activeTrip;
    globalViajeTelefonico = viajeTelefonicoActivo;
  }, [socket, chofer, activeTrip, viajeTelefonicoActivo]);

  // Mantener la pantalla encendida automáticamente mientras el chofer esté de turno en el soporte
  useEffect(() => {
    try {
      if (typeof activateKeepAwakeAsync === 'function') {
        if (isOnline || hasActiveTrip || viajeTelefonicoActivo) {
          activateKeepAwakeAsync('ALBERDI_DRIVER_WAKE').catch(() => {});
        } else {
          deactivateKeepAwake('ALBERDI_DRIVER_WAKE');
        }
      }
    } catch (e) {}
    return () => {
      try {
        if (typeof deactivateKeepAwake === 'function') {
          deactivateKeepAwake('ALBERDI_DRIVER_WAKE');
        }
      } catch (e) {}
    };
  }, [isOnline, hasActiveTrip, viajeTelefonicoActivo]);

  const cargarRecaudacionHoy = async () => {
    if (!chofer?.id || chofer.id === 'sim-native') return;
    try {
      const res = await apiFetch(`${SOCKET_URL}/api/finanzas/chofer/${chofer.id}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.viajes)) {
        const hoyStr = new Date().toDateString();
        const totalHoy = data.viajes
          .filter((v) => v.fecha && new Date(v.fecha).toDateString() === hoyStr)
          .reduce((acc, v) => acc + (parseFloat(v.monto_calculado) || 0), 0);
        setRecaudacionHoy(Math.round(totalHoy));
      }
    } catch (e) {}
  };

  useEffect(() => {
    cargarRecaudacionHoy();
  }, [chofer?.id]);

  useEffect(() => {
    const newSocket = io(SOCKET_URL, {
      auth: callback => callback({ token: sessionToken() }),
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000
    });
    attachSessionSocket(newSocket);
    setSocket(newSocket);

    newSocket.on('connect', () => {
      console.log('Socket chofer conectado');
      if (chofer && locationRef.current) {
        const ocupado = Boolean(activeTripRef.current || viajeTelefonicoRef.current);
        newSocket.emit('update_location', {
          chofer_id: chofer.id || chofer.dni,
          dni: chofer.dni,
          movil: chofer.numero_movil,
          isOnline: !ocupado,
          estado: ocupado ? 'ocupado' : 'libre',
          lat: locationRef.current.latitude,
          lng: locationRef.current.longitude,
          foto_url: chofer.foto_url || null
        });
      }
    });
    


    newSocket.on('driver_status_changed', (data) => {
      const matchesChofer = 
        (data.chofer_id && String(data.chofer_id) === String(chofer.id)) ||
        (data.dni && String(data.dni) === String(chofer.dni)) ||
        (data.numero_movil && String(data.numero_movil) === String(chofer.numero_movil));

      if (matchesChofer) {
        if (data.estado === 'ocupado') {
          setIsOnline(false);
          if (data.origen === 'base_telefonica') {
            setViajeTelefonicoActivo(true);
            Alert.alert(
              '📞 VIAJE TELEFÓNICO ASIGNADO',
              'La Base te ha asignado un viaje tomado por llamada telefónica.\n\nTu estado cambió automáticamente a OCUPADO.\nEste viaje NO rinde comisión a la app (0% Comisión).\nAl completar el viaje, presiona "Finalizar Viaje" para volver a LIBRE automáticamente.'
            );
          }
        } else if (data.estado === 'libre') {
          setViajeTelefonicoActivo(false);
          setIsOnline(true);
        } else if (data.estado === 'inactivo') {
          setViajeTelefonicoActivo(false);
          setIsOnline(false);
        }
      }
    });

    newSocket.on('ride_cancelled', (data) => {
      const isCurrentTrip = activeTripRef.current && String(activeTripRef.current.id) === String(data.viaje_id);
      if (isCurrentTrip) {
        setActiveTrip(null);
        setIncomingRide(null);
        setComprobanteRecibido(null);
        setComprobanteAprobado(false);
        setConfirmadoJubilado(false);
        setEnEspera(false);
        setMinutosEspera(0);
        setIsOnline(true); // Vuelve automáticamente a LIBRE
        if (data.cancelado_por !== 'chofer') {
          Alert.alert('⚠️ Viaje Cancelado', 'El viaje fue cancelado. Tu estado volvió automáticamente a LIBRE.');
        }
      }
    });

    newSocket.on('comprobante_recibido', (data) => {
      apiFetch(SOCKET_URL + '/api/viajes/' + encodeURIComponent(data.viaje_id) + '/comprobante')
        .then(response => response.ok ? response.json() : null)
        .then(result => readAttachment(result?.acceso))
        .then(image => { if (image) setComprobanteRecibido(image); })
        .catch(() => {});
      setComprobanteAprobado(false);
      Vibration.vibrate([0, 300, 150, 300]);
      Alert.alert(
        '📄 Comprobante Recibido',
        'El pasajero ha adjuntado el comprobante de transferencia. Por favor revísalo en tu pantalla y valídalo.'
      );
    });

    return () => {
      newSocket.off('driver_status_changed');
      newSocket.off('ride_cancelled');
      newSocket.off('comprobante_recibido');
      newSocket.disconnect();
    };
  }, [chofer]);

  const cerrarSesion = async () => {
    try {
      await AsyncStorage.removeItem('chofer_session');
      await AsyncStorage.removeItem('chofer_active_trip');
    } catch (e) {}
    if (Platform.OS === 'web') {
      try { localStorage.removeItem('chofer_user'); } catch (e) {}
    }
    try {
      await apiFetch(`${SOCKET_URL}/api/choferes/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chofer_id: chofer.id,
          dni: chofer.dni,
          numero_movil: chofer.numero_movil
        })
      });
    } catch (e) {
      console.error('Error en logout HTTP native:', e);
    }
    try {
      if (socket) {
        socket.emit('manual_disconnect', {
          chofer_id: chofer.id,
          dni: chofer.dni,
          numero_movil: chofer.numero_movil
        });
      }
    } catch (e) {}

    await clearSession().catch(() => {});
    navigation.replace('Login');
  };

  useEffect(() => {
    navigation.setOptions({
      headerTitleAlign: 'left',
      headerStyle: {
        backgroundColor: '#0b1320',
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(255, 255, 255, 0.08)',
      },
      headerTitle: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
          <Image 
            source={require('../../assets/logo-alberdi.png')} 
            style={{ width: 32, height: 32, borderRadius: 16 }} 
            resizeMode="cover"
          />
          <View>
            <Text style={{ color: '#f8fafc', fontWeight: '800', fontSize: 15, letterSpacing: -0.2 }}>
              Taxis Alberdi
            </Text>
            <Text style={{ color: '#10b981', fontWeight: '700', fontSize: 10, letterSpacing: 0.3 }}>
              Móvil #{chofer?.numero_movil || '14'} • Chofer
            </Text>
          </View>
        </View>
      ),
      headerRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: 10, gap: 6 }}>
          <TouchableOpacity 
            style={{ 
              paddingVertical: 6, 
              paddingHorizontal: 10, 
              backgroundColor: 'rgba(30, 41, 59, 0.85)', 
              borderRadius: 16, 
              borderWidth: 1, 
              borderColor: 'rgba(255, 255, 255, 0.12)',
              flexDirection: 'row', 
              alignItems: 'center', 
              gap: 4
            }} 
            onPress={() => navigation.navigate('Resumen', { chofer })}
          >
            <Text style={{ fontSize: 12 }}>📊</Text>
            <Text style={{ color: '#e2e8f0', fontWeight: '700', fontSize: 11 }}>Resumen</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={{ 
              paddingVertical: 6, 
              paddingHorizontal: 8, 
              backgroundColor: 'rgba(239, 68, 68, 0.18)', 
              borderRadius: 16, 
              borderWidth: 1, 
              borderColor: 'rgba(239, 68, 68, 0.35)',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 3
            }} 
            onPress={cerrarSesion}
          >
            <Text style={{ fontSize: 11 }}>🚪</Text>
            <Text style={{ color: '#f87171', fontWeight: '700', fontSize: 11 }}>Salir</Text>
          </TouchableOpacity>
        </View>
      )
    });
  }, [navigation, chofer, theme]);

  // Monitoreo de ciclo de vida del dispositivo (Bloqueo / Segundo Plano / Desbloqueo)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        if (socket) {
          if (!socket.connected) socket.connect();
          if (chofer && locationRef.current) {
            const ocupado = Boolean(activeTripRef.current || viajeTelefonicoRef.current);
            socket.emit('update_location', {
              chofer_id: chofer.id || chofer.dni,
              dni: chofer.dni,
              movil: chofer.numero_movil,
              isOnline: !ocupado,
              estado: ocupado ? 'ocupado' : 'libre',
              lat: locationRef.current.latitude,
              lng: locationRef.current.longitude,
              foto_url: chofer.foto_url || null
            });
          }
        }
      }
    });
    return () => sub.remove();
  }, [socket, chofer]);

  // Heartbeat periódico (cada 12 segundos) para mantener vivo el socket y la posición real
  useEffect(() => {
    if (!isOnline && !hasActiveTrip && !viajeTelefonicoActivo) return;
    const heartbeat = setInterval(() => {
      if (socket && chofer && locationRef.current) {
        const ocupado = Boolean(activeTripRef.current || viajeTelefonicoRef.current);
        socket.emit('update_location', {
          chofer_id: chofer.id || chofer.dni,
          dni: chofer.dni,
          movil: chofer.numero_movil,
          isOnline: !ocupado,
          estado: ocupado ? 'ocupado' : 'libre',
          lat: locationRef.current.latitude,
          lng: locationRef.current.longitude,
          foto_url: chofer.foto_url || null
        });
      }
    }, 12000);
    return () => clearInterval(heartbeat);
  }, [socket, chofer, isOnline, hasActiveTrip, viajeTelefonicoActivo]);

  // Obtener ubicación real de alta precisión inmediatamente al cargar la pantalla
  useEffect(() => {
    (async () => {
      try {
        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          let currentLoc = null;
          try {
            currentLoc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
          } catch (e) {
            currentLoc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
          }
          if (currentLoc && currentLoc.coords) {
            const coords = {
              latitude: currentLoc.coords.latitude,
              longitude: currentLoc.coords.longitude,
            };
            locationRef.current = coords;
            setLocation(coords);
            if (mapRef.current) {
              mapRef.current.animateToRegion({
                latitude: coords.latitude,
                longitude: coords.longitude,
                latitudeDelta: 0.015,
                longitudeDelta: 0.015,
              }, 800);
            }
          }
        }
      } catch (err) {
        console.log('Error obteniendo ubicacion inicial:', err);
      }
    })();
  }, []);

  useEffect(() => {
    let subscription = null;
    
    (async () => {
      if (isOnline || hasActiveTrip || viajeTelefonicoActivo) {
        let { status: fgStatus } = await Location.requestForegroundPermissionsAsync();
        if (fgStatus !== 'granted') {
          Alert.alert('Error', 'Se requiere permiso de ubicación para trabajar');
          return;
        }

        // Solicitar permisos de fondo y activar Foreground Service para que funcione con pantalla bloqueada
        try {
          const { status: bgStatus } = await Location.requestBackgroundPermissionsAsync();
          if (bgStatus === 'granted') {
            const hasStarted = await Location.hasStartedLocationUpdatesAsync(LOCATION_BACKGROUND_TASK);
            if (!hasStarted) {
              await Location.startLocationUpdatesAsync(LOCATION_BACKGROUND_TASK, {
                accuracy: Location.Accuracy.High,
                timeInterval: 4000,
                distanceInterval: 5,
                showsBackgroundLocationIndicator: true,
                foregroundService: {
                  notificationTitle: 'Radio Taxis Alberdi - Chofer',
                  notificationBody: 'Turno activo: transmitiendo GPS en tiempo real',
                  notificationColor: '#10b981',
                },
              });
            }
          }
        } catch (bgErr) {
          console.log('Aviso background location:', bgErr);
        }

        const ocupadoActual = Boolean(hasActiveTrip || viajeTelefonicoActivo);

        // Si aún no tenemos fix de GPS, lo obtenemos primero antes de emitir para NUNCA enviar una ubicación falsa
        let realCoords = locationRef.current;
        if (!realCoords) {
          try {
            const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
            if (fix && fix.coords) {
              realCoords = { latitude: fix.coords.latitude, longitude: fix.coords.longitude };
              locationRef.current = realCoords;
              setLocation(realCoords);
            }
          } catch (e) {
            try {
              const lastFix = await Location.getLastKnownPositionAsync();
              if (lastFix && lastFix.coords) {
                realCoords = { latitude: lastFix.coords.latitude, longitude: lastFix.coords.longitude };
                locationRef.current = realCoords;
                setLocation(realCoords);
              }
            } catch (err) {}
          }
        }

        // Enviar pulso con la ubicación GPS real del teléfono
        if (socket && chofer && realCoords) {
          socket.emit('update_location', {
            chofer_id: chofer.id,
            dni: chofer.dni,
            movil: chofer.numero_movil,
            isOnline: !ocupadoActual,
            estado: ocupadoActual ? 'ocupado' : 'libre',
            lat: realCoords.latitude,
            lng: realCoords.longitude,
            foto_url: chofer.foto_url || null
          });
        }

        subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Highest,
            timeInterval: 3000,
            distanceInterval: 5,
            showsBackgroundLocationIndicator: true
          },
          (loc) => {
            const { latitude, longitude } = loc.coords;
            const updatedCoords = { latitude, longitude };
            const prevLoc = locationRef.current;
            const movedEnough = !prevLoc ||
              Math.abs(latitude - prevLoc.latitude) > 0.000025 ||
              Math.abs(longitude - prevLoc.longitude) > 0.000025;
            locationRef.current = updatedCoords;
            if (movedEnough) {
              setLocation(updatedCoords);
            }
            if (movedEnough && followMapRef.current && !activeTripRef.current && mapRef.current) {
              mapRef.current.animateToRegion({
                latitude,
                longitude,
                latitudeDelta: 0.015,
                longitudeDelta: 0.015,
              }, 600);
            }
            if (socket && chofer) {
              const ocupado = Boolean(activeTripRef.current || viajeTelefonicoRef.current);
              socket.emit('update_location', {
                chofer_id: chofer.id,
                dni: chofer.dni,
                movil: chofer.numero_movil,
                isOnline: !ocupado,
                estado: ocupado ? 'ocupado' : 'libre',
                lat: latitude,
                lng: longitude,
              gps_timestamp: loc.timestamp,
                foto_url: chofer.foto_url || null
              });
            }
          }
        );
      } else {
        if (subscription) {
          subscription.remove();
        }
        try {
          const hasStarted = await Location.hasStartedLocationUpdatesAsync(LOCATION_BACKGROUND_TASK);
          if (hasStarted) {
            await Location.stopLocationUpdatesAsync(LOCATION_BACKGROUND_TASK);
          }
        } catch (e) {}
        if (socket && chofer) {
          socket.emit('update_location', {
            chofer_id: chofer.id,
            dni: chofer.dni,
            movil: chofer.numero_movil,
            isOnline: false,
            estado: 'inactivo',
            lat: locationRef.current ? locationRef.current.latitude : null,
            lng: locationRef.current ? locationRef.current.longitude : null,
            foto_url: chofer.foto_url || null
          });
        }
      }
    })();

    return () => {
      if (subscription) {
        subscription.remove();
      }
    };
  }, [isOnline, hasActiveTrip, viajeTelefonicoActivo, socket]);

  // Si no está online, limpiamos la notificación
  useEffect(() => {
    if (!isOnline && incomingRide) {
      setIncomingRide(null);
    }
  }, [isOnline, incomingRide]);


  const quoteTripId = activeTrip?.id || incomingRide?.id;
  useEffect(() => {
    const controller = new AbortController();
    setTripQuote(null);
    if (quoteTripId) {
      apiFetch(SOCKET_URL + '/api/viajes/estimacion', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ viaje_id: quoteTripId }), signal: controller.signal,
      }).then(response => response.ok ? response.json() : null).then(payload => {
        if (!controller.signal.aborted) setTripQuote(payload);
      }).catch(() => {});
    }
    return () => controller.abort();
  }, [quoteTripId]);

  const routeAnchor = useRouteAnchor(activeTrip, driverGps, guidedRoute);
  const gpsLat = routeAnchor?.lat ?? null;
  const gpsLng = routeAnchor?.lng ?? null;

  // Calcular ruta guiada calle por calle automáticamente cuando se acepta un viaje o comienza el recorrido
  useEffect(() => {
    if (!activeTrip) {
      setGuidedRoute(null);
      setNavStatus(null);
      setNavStepIndex(1);
      return;
    }

    if (gpsLat == null || gpsLng == null) {
      setGuidedRoute(null);
      setNavStatus(null);
      return;
    }
    const startLat = gpsLat;
    const startLng = gpsLng;

    const goingToDestination =
      activeTrip.estado === 'en_viaje' &&
      activeTrip.destino_lat &&
      activeTrip.destino_lng &&
      Number(activeTrip.destino_lat) !== 0 &&
      Number(activeTrip.destino_lng) !== 0;

    const targetLat = goingToDestination ? Number(activeTrip.destino_lat) : Number(activeTrip.origen_lat);
    const targetLng = goingToDestination ? Number(activeTrip.destino_lng) : Number(activeTrip.origen_lng);
    const targetLabel = goingToDestination
      ? (activeTrip.destino_direccion || 'el destino del pasajero')
      : (activeTrip.origen_direccion ? activeTrip.origen_direccion : 'la ubicación del pasajero');

    if (!targetLat || !targetLng || isNaN(targetLat) || isNaN(targetLng)) return;

    let cancelled = false;
    (async () => {
      const ruta = await obtenerRutaGuiada(startLat, startLng, targetLat, targetLng, targetLabel);
      if (!cancelled && !ruta) { setGuidedRoute(null); setNavStatus(null); }
      if (!cancelled && ruta) {
        setGuidedRoute(ruta);
        setNavStepIndex(1);
        const estadoInicial = calcularEstadoNavegacionEnVivo(ruta, startLat, startLng, 1);
        setNavStatus(estadoInicial);

      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeTrip?.id, activeTrip?.estado, gpsLat, gpsLng]);

  // Actualizar las indicaciones ("En 200 m gire a la derecha...") en tiempo real a medida que el chofer avanza con el GPS
  useEffect(() => {
    if (!mapReady || !followMapRef.current || !mapRef.current || !(guidedRoute?.coordinates?.length >= 2)) return;
    mapRef.current.fitToCoordinates(guidedRoute.coordinates, {
      edgePadding: { top: 140, right: 50, bottom: 32, left: 50 },
      animated: true,
    });
  }, [mapReady, guidedRoute, panelBottomPadding]);

  useEffect(() => {
    if (!guidedRoute || !location) return;
    const nuevoEstado = calcularEstadoNavegacionEnVivo(
      guidedRoute,
      location.latitude,
      location.longitude,
      navStepIndex
    );
    if (nuevoEstado) {
      if (nuevoEstado.stepIndex !== navStepIndex) {
        setNavStepIndex(nuevoEstado.stepIndex);
      }
      setNavStatus(prev => {
        if (prev &&
            prev.stepIndex === nuevoEstado.stepIndex &&
            prev.icon === nuevoEstado.icon &&
            prev.mainInstruction === nuevoEstado.mainInstruction &&
            prev.subInstruction === nuevoEstado.subInstruction &&
            prev.distToNextTurnMeters === nuevoEstado.distToNextTurnMeters &&
            prev.remainingTotalMeters === nuevoEstado.remainingTotalMeters &&
            prev.etaMinutes === nuevoEstado.etaMinutes &&
            prev.hasArrived === nuevoEstado.hasArrived) {
          return prev;
        }
        return nuevoEstado;
      });
    }
  }, [location?.latitude, location?.longitude, guidedRoute]);

  const responderComprobante = async (estado) => {
    if (!activeTrip) return;
    setValidandoComprobante(true);
    try {
      const res = await apiFetch(`${SOCKET_URL}/api/viajes/validar-comprobante`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          viaje_id: activeTrip.id,
          chofer_id: chofer.id,
          estado
        })
      });
      const data = await res.json();
      if (data.success) {
        if (estado === 'aprobado') {
          setComprobanteAprobado(true);
          Alert.alert('✅ Comprobante Aprobado', 'Se notificó al pasajero. Ya puedes salir a buscarlo.');
        } else {
          setComprobanteAprobado(false);
          setComprobanteRecibido(null);
          Alert.alert('❌ Comprobante Rechazado', 'Se notificó al pasajero para que adjunte un comprobante válido.');
        }
      } else {
        Alert.alert('Error', data.error || 'No se pudo validar el comprobante');
      }
    } catch (e) {
      console.error('Error al responder comprobante:', e);
      Alert.alert('Error', 'Error de conexión');
    } finally {
      setValidandoComprobante(false);
    }
  };

  const aceptarViaje = async () => {
    if (!chofer.id || !incomingRide) return;

    try {
      const response = await apiFetch(`${SOCKET_URL}/api/viajes/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          viaje_id: incomingRide.id,
          chofer_id: chofer.id
        })
      });
      const data = await response.json();
      if (data.success) {
        Alert.alert('Éxito', '¡Viaje Aceptado! Dirígete al punto de partida.');
        setActiveTrip({
          ...data.viaje,
          metodo_pago: incomingRide.metodo_pago || data.viaje.metodo_pago,
          es_fuera_de_casilda: incomingRide.es_fuera_de_casilda || data.viaje.es_fuera_de_casilda,
          origen_direccion: incomingRide.origen_direccion || data.viaje.origen_direccion
        });
        setComprobanteRecibido(null);
        const receipt = await apiFetch(SOCKET_URL + '/api/viajes/' + encodeURIComponent(incomingRide.id) + '/comprobante');
        if (receipt.ok) setComprobanteRecibido(await readAttachment((await receipt.json()).acceso));
        setComprobanteAprobado(false);
        setConfirmadoJubilado(false); // Resetear confirmación
        setIsOnline(false); // Pasa a ocupado
      } else {
        Alert.alert('Error', 'Error al aceptar el viaje: ' + data.error);
      }
    } catch (error) {
      Alert.alert('Error', 'Error de conexión');
    }
    setIncomingRide(null);
  };

  const rechazarViaje = async () => {
    if (incomingRide && incomingRide.id && chofer.id) {
      try {
        await apiFetch(`${SOCKET_URL}/api/viajes/reject`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            viaje_id: incomingRide.id,
            chofer_id: chofer.id
          })
        });
      } catch (e) {
        console.error('Error al rechazar:', e);
      }
    }
    setIncomingRide(null);
  };

  const empezarRecorrido = async () => {
    if (!activeTrip) return;
    try {
      const response = await apiFetch(`${SOCKET_URL}/api/viajes/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          viaje_id: activeTrip.id,
          chofer_id: chofer.id
        })
      });
      const data = await response.json();
      if (data.success) {
        setActiveTrip({ ...activeTrip, estado: 'en_viaje' });
      } else {
        Alert.alert('Error', 'No se pudo empezar el recorrido');
      }
    } catch (err) {
      Alert.alert('Error', 'Error de conexión');
    }
  };

  const handleToggleEspera = () => {
    if (!enEspera) {
      setEnEspera(true);
      const intervalId = setInterval(() => {
        setMinutosEspera(prev => {
          const nuevosMinutos = prev + 1;
          socket.emit('toggle_espera', {
            viaje_id: activeTrip.id,
            pasajero_id: activeTrip.usuario_id, // we might need this to filter on client
            en_espera: true,
            minutos: nuevosMinutos
          });
          return nuevosMinutos;
        });
      }, 60000); // 1 minuto
      setEsperaIntervalId(intervalId);
      socket.emit('toggle_espera', {
        viaje_id: activeTrip.id,
        pasajero_id: activeTrip.usuario_id,
        en_espera: true,
        minutos: minutosEspera
      });
    } else {
      setEnEspera(false);
      if (esperaIntervalId) {
        clearInterval(esperaIntervalId);
        setEsperaIntervalId(null);
      }
      socket.emit('toggle_espera', {
        viaje_id: activeTrip.id,
        pasajero_id: activeTrip.usuario_id,
        en_espera: false,
        minutos: minutosEspera
      });
    }
  };

  const handleFinishTrip = async () => {
    if (!activeTrip) return;
    try {
      if (esperaIntervalId) clearInterval(esperaIntervalId);
      const response = await apiFetch(`${SOCKET_URL}/api/viajes/finish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          viaje_id: activeTrip.id,
          chofer_id: chofer.id,
          fin_lat: location ? location.latitude : -33.046,
          fin_lng: location ? location.longitude : -61.169,
          espera_minutos: minutosEspera
        })
      });
      const data = await response.json();
      if (data.success) {
        Alert.alert(
          '✅ Viaje Finalizado', 
          `Distancia: ${data.viaje.distancia_km.toFixed(2)} km\nMonto a Cobrar: $${data.viaje.monto_calculado}\nComisión Base: $${data.viaje.comision_admin}\n\nTu estado volvió automáticamente a LIBRE.`
        );
      }
    } catch (err) {
      console.error('Error al finalizar viaje:', err);
    }
    setActiveTrip(null);
    setEnEspera(false);
    setMinutosEspera(0);
    setEsperaIntervalId(null);
    setIsOnline(true); // Pasa automáticamente a LIBRE
    cargarRecaudacionHoy();
  };

  const cancelarViajeActivo = () => {
    if (!activeTrip) return;
    Alert.alert(
      'Cancelar Viaje',
      '¿Estás seguro de que deseas cancelar este viaje? Volverás automáticamente al estado LIBRE.',
      [
        { text: 'No, continuar viaje', style: 'cancel' },
        {
          text: 'Sí, cancelar viaje',
          style: 'destructive',
          onPress: async () => {
            try {
              if (esperaIntervalId) clearInterval(esperaIntervalId);
              await apiFetch(`${SOCKET_URL}/api/viajes/cancel`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  viaje_id: activeTrip.id,
                  chofer_id: chofer.id,
                  cancelado_por: 'chofer'
                })
              });
            } catch (e) {
              console.error('Error al cancelar viaje:', e);
            }
            setActiveTrip(null);
            setComprobanteRecibido(null);
            setComprobanteAprobado(false);
            setConfirmadoJubilado(false);
            setEnEspera(false);
            setMinutosEspera(0);
            setEsperaIntervalId(null);
            setIsOnline(true); // Vuelve automáticamente a LIBRE
            Alert.alert('Viaje Cancelado', 'El viaje fue cancelado y tu estado volvió automáticamente a LIBRE.');
          }
        }
      ]
    );
  };

  const finalizarViajeTelefonico = async () => {
    setViajeTelefonicoActivo(false);
    setIsOnline(true);

    const updatePayload = {
      chofer_id: chofer.id || 'sim-native',
      dni: chofer.dni || 'sim',
      numero_movil: chofer.numero_movil || '14',
      estado: 'libre',
      origen: 'chofer_self'
    };

    if (socket) {
      socket.emit('operator_set_driver_status', updatePayload);
      if (locationRef.current) {
        socket.emit('update_location', {
          chofer_id: chofer.id,
          dni: chofer.dni,
          movil: chofer.numero_movil,
          isOnline: true,
          estado: 'libre',
          lat: locationRef.current.latitude,
          lng: locationRef.current.longitude,
          foto_url: chofer.foto_url || null
        });
      }
    }

    try {
      await apiFetch(`${SOCKET_URL}/api/choferes/set-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatePayload)
      });
    } catch (e) {
      console.log('Error al actualizar estado:', e);
    }

    Alert.alert('✅ Viaje Finalizado', 'Viaje telefónico concluido con éxito.\nYa te encuentras LIBRE para nuevos viajes.');
  };

  const handleRequestManualClose = async () => {
    if (!activeTrip) return;
    try {
      const response = await apiFetch(`${SOCKET_URL}/api/viajes/request-manual-close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ viaje_id: activeTrip.id })
      });
      const data = await response.json();
      if (data.success) {
        Alert.alert('Solicitud enviada', 'Esperando que el operador fije el monto...');
        setActiveTrip({ ...activeTrip, requiere_cierre_manual: true });
      } else {
        Alert.alert('Error', data.error || 'No se pudo solicitar el cierre manual');
      }
    } catch (err) {
      Alert.alert('Error', 'Error de conexión');
    }
  };

  useEffect(() => {
    if (!socket) return;
    const handleRideFinished = (data) => {
      if (activeTrip && activeTrip.id === data.viaje_id) {
        Alert.alert('Viaje Finalizado (Operador)', `Monto fijado: $${data.monto}`);
        setActiveTrip(null);
        setEnEspera(false);
        setMinutosEspera(0);
        if (esperaIntervalId) clearInterval(esperaIntervalId);
        setEsperaIntervalId(null);
        setIsOnline(true);
      }
    };
    socket.on('ride_finished', handleRideFinished);
    return () => socket.off('ride_finished', handleRideFinished);
  }, [socket, activeTrip, esperaIntervalId]);

  async function confirmarLlegada(puntoAlternativo = false) {
    try {
      const response = await apiFetch(`${SOCKET_URL}/api/viajes/confirmar-llegada`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ viaje_id: activeTrip.id, punto_alternativo_confirmado: puntoAlternativo }),
      });
      const result = await response.json();
      if (result.success) {
        setActiveTrip(previous => previous?.id === activeTrip.id ? { ...previous, llegada_confirmada_en: result.llegada } : previous);
      } else {
        Alert.alert('Llegada', result.error || 'No se pudo confirmar la llegada.');
      }
    } catch {
      Alert.alert('Llegada', 'Volvé a intentar al recuperar la conexión.');
    }
  }

  const driverMarkerCoord = useMemo(
    () => (location ? { latitude: location.latitude, longitude: location.longitude } : null),
    [location?.latitude, location?.longitude]
  );
  const originMarkerCoord = useMemo(
    () => (activeTrip?.origen_lat && activeTrip?.origen_lng
      ? { latitude: Number(activeTrip.origen_lat), longitude: Number(activeTrip.origen_lng) }
      : null),
    [activeTrip?.origen_lat, activeTrip?.origen_lng]
  );
  const destMarkerCoord = useMemo(
    () => (activeTrip?.destino_lat && activeTrip?.destino_lng && Number(activeTrip.destino_lat) !== 0
      ? { latitude: Number(activeTrip.destino_lat), longitude: Number(activeTrip.destino_lng) }
      : null),
    [activeTrip?.destino_lat, activeTrip?.destino_lng]
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <MapView
        mapPadding={mapReady ? mapPadding : undefined}
        onMapReady={() => setMapReady(true)}
        ref={mapRef}
        onPanDrag={() => setMapFollowing(false)}
        provider={PROVIDER_GOOGLE}
        style={[styles.map, { bottom: insets.bottom }]}
        initialRegion={initialRegion}
        showsUserLocation={true}
        showsMyLocationButton={false}
        showsCompass={false}
      >
        {driverMarkerCoord && (!activeTrip || gpsLat != null) && <Marker
          coordinate={driverMarkerCoord}
          tracksViewChanges={false}
          title="Mi Taxi Alberdi"
          description={`Móvil #${chofer.numero_movil || '14'}`}
        />}

        {originMarkerCoord && (
          <Marker
            coordinate={originMarkerCoord}
            tracksViewChanges={false}
            pinColor="#10b981"
            title="📍 Pasajero esperando aquí"
            description={activeTrip.origen_direccion || activeTrip.pasajero_nombre || 'Punto de partida'}
          />
        )}

        {destMarkerCoord && (
          <Marker
            coordinate={destMarkerCoord}
            tracksViewChanges={false}
            pinColor="#ef4444"
            title="🏁 Destino del Viaje"
            description={activeTrip.destino_direccion || undefined}
          />
        )}

        {guidedRoute && guidedRoute.coordinates && guidedRoute.coordinates.length >= 2 && (
          <Polyline
            coordinates={guidedRoute.coordinates}
            strokeColor="#38bdf8"
            strokeWidth={5}
          />
        )}
      </MapView>
      {!followMap && gpsLat != null && gpsLng != null ? (
        <TouchableOpacity accessibilityRole="button" onPress={() => {
          setMapFollowing(true);
          mapRef.current?.animateToRegion({ latitude: gpsLat, longitude: gpsLng, latitudeDelta: 0.016, longitudeDelta: 0.016 });
        }} style={{ position: 'absolute', top: 8, right: 8, padding: 10, backgroundColor: '#0b1320', zIndex: 25, borderRadius: 8 }}>
          <Text style={{ color: '#f8fafc' }}>Volver al vehículo</Text>
        </TouchableOpacity>
      ) : null}

      {/* Notificación de Nuevo Viaje */}
      {incomingRide && isOnline && (
        <View style={styles.notificationOverlay}>
          <View style={[styles.notificationCard, { backgroundColor: theme.cardBg, borderColor: theme.accent }]}>
            <Text style={[styles.notificationTitle, { color: theme.accent }]}>🚕 ¡NUEVO VIAJE!</Text>
            {incomingRide.chofer_destinado_id && (
              <View style={{ backgroundColor: '#6366f1', padding: 8, borderRadius: 8, marginBottom: 12, width: '100%', alignItems: 'center' }}>
                <Text style={{ color: 'white', fontWeight: 'bold', fontSize: 14 }}>⭐ ¡El pasajero te eligió especialmente a ti!</Text>
              </View>
            )}
            {incomingRide.pasajero_nombre && (
              <Text style={[styles.notificationText, { color: '#ffffff', fontWeight: 'bold', fontSize: 16, marginBottom: 8 }]}>
                👤 Pasajero: {incomingRide.pasajero_nombre}
              </Text>
            )}

            <View style={{
              backgroundColor: 'rgba(56, 189, 248, 0.12)',
              borderWidth: 1,
              borderColor: '#38bdf8',
              borderRadius: 12,
              padding: 12,
              marginVertical: 8,
              width: '100%',
              alignItems: 'center'
            }}>
              <Text style={{ color: '#38bdf8', fontWeight: '800', fontSize: 12, textTransform: 'uppercase', marginBottom: 4 }}>
                📍 Domicilio de Recogida
              </Text>
              <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 15, textAlign: 'center' }}>
                {incomingRide.origen_direccion || 'Ubicación seleccionada en Casilda'}
              </Text>
            </View>

            {/* Aviso especial para Viaje Fuera de Casilda / Pago */}
            {incomingRide.es_fuera_de_casilda && (
              <View style={{
                backgroundColor: incomingRide.metodo_pago === 'transferencia' ? 'rgba(16, 185, 129, 0.18)' : 'rgba(234, 179, 8, 0.18)',
                borderWidth: 1.5,
                borderColor: incomingRide.metodo_pago === 'transferencia' ? '#10b981' : '#eab308',
                padding: 10,
                borderRadius: 12,
                marginVertical: 8,
                width: '100%',
                alignItems: 'center'
              }}>
                <Text style={{
                  color: incomingRide.metodo_pago === 'transferencia' ? '#34d399' : '#facc15',
                  fontWeight: '800',
                  fontSize: 13,
                  textAlign: 'center'
                }}>
                  {incomingRide.metodo_pago === 'transferencia'
                    ? '💳 VIAJE INTERURBANO: PAGO POR TRANSFERENCIA'
                    : '💵 VIAJE INTERURBANO: PAGO EN EFECTIVO'}
                </Text>
                <Text style={{ color: '#e2e8f0', fontSize: 11, textAlign: 'center', marginTop: 3 }}>
                  {incomingRide.metodo_pago === 'transferencia'
                    ? 'El pasajero adjuntará el comprobante en su app para que lo verifiques antes de salir.'
                    : 'El pasajero confirmó su espera en el lugar y abonará en mano.'}
                </Text>
              </View>
            )}

            {incomingRide.es_jubilado && (
              <View style={{ backgroundColor: '#10b981', padding: 8, borderRadius: 8, marginVertical: 10, alignItems: 'center' }}>
                <Text style={{ color: 'white', fontWeight: 'bold', fontSize: 15 }}>¡ATENCIÓN: PASAJERO JUBILADO!</Text>
                <Text style={{ color: 'white', fontSize: 13, textAlign: 'center', marginTop: 3 }}>Aplica Tarifa con Descuento</Text>
              </View>
            )}
            
            <View style={styles.notificationActions}>
              <TouchableOpacity style={[styles.btnAction, {backgroundColor: '#ef4444'}]} onPress={rechazarViaje}>
                <Text style={styles.btnText}>Rechazar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btnAction, {backgroundColor: '#10b981'}]} onPress={aceptarViaje}>
                <Text style={styles.btnText}>¡ACEPTAR!</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
      
      {/* Banner Superior de Navegación GPS Guiada Paso a Paso (cuando hay viaje activo) o HUD de Estado */}
      {activeTrip && navStatus ? (
        <View style={{
          position: 'absolute',
          top: 12,
          left: 12,
          right: 12,
          backgroundColor: '#065f46',
          borderRadius: 18,
          borderWidth: 2,
          borderColor: '#10b981',
          padding: 14,
          zIndex: 120,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.5,
          shadowRadius: 12,
          elevation: 12,
        }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{
              width: 54,
              height: 54,
              borderRadius: 14,
              backgroundColor: 'rgba(6, 78, 59, 0.9)',
              borderWidth: 1.5,
              borderColor: '#34d399',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <Text style={{ fontSize: 26, color: '#fff', fontWeight: '900' }}>{navStatus.icon}</Text>
              <Text style={{ fontSize: 10, color: '#a7f3d0', fontWeight: '800' }}>
                {formatearDistancia(navStatus.distToNextTurnMeters)}
              </Text>
            </View>

            <View style={{ flex: 1 }}>
              <Text style={{ color: '#ecfdf5', fontSize: 16, fontWeight: '900', lineHeight: 20 }}>
                {navStatus.mainInstruction}
              </Text>
              <Text style={{ color: '#a7f3d0', fontSize: 12, fontWeight: '600', marginTop: 3 }} numberOfLines={2}>
                {navStatus.subInstruction}
              </Text>
            </View>
          </View>

          <View style={{
            marginTop: 10,
            paddingTop: 8,
            borderTopWidth: 1,
            borderTopColor: 'rgba(167, 243, 208, 0.25)',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <Text style={{ color: '#d1fae5', fontSize: 12, fontWeight: '800' }}>
              📍 Falta: {formatearDistancia(navStatus.remainingTotalMeters)} • ⏱️ ~{navStatus.etaMinutes} min
            </Text>

            <TouchableOpacity
              onPress={() => abrirNavegacionVozGoogleMaps(guidedRoute?.destinoLat, guidedRoute?.destinoLng)}
              style={{
                backgroundColor: '#0284c7',
                paddingVertical: 6,
                paddingHorizontal: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: '#38bdf8',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>🧭 Abrir Voz GPS</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={[
          styles.header, 
          { 
            backgroundColor: 'rgba(15, 23, 42, 0.94)', 
            borderColor: viajeTelefonicoActivo 
              ? '#f59e0b' 
              : (activeTrip ? '#ef4444' : '#10b981'),
            shadowColor: viajeTelefonicoActivo ? '#f59e0b' : (activeTrip ? '#ef4444' : '#10b981'),
            shadowOpacity: 0.35,
            shadowRadius: 10,
            elevation: 8,
          }
        ]}>
          <View style={[
            styles.statusIndicator, 
            { 
              backgroundColor: viajeTelefonicoActivo ? '#f59e0b' : (activeTrip ? '#ef4444' : '#10b981'),
              shadowColor: viajeTelefonicoActivo ? '#f59e0b' : (activeTrip ? '#ef4444' : '#10b981'),
              shadowOpacity: 0.8,
              shadowRadius: 6,
              elevation: 4,
            }
          ]} />
          <Text style={[styles.statusText, { color: '#f8fafc' }]}>
            {viajeTelefonicoActivo 
              ? 'OCUPADO • VIAJE TELEFÓNICO EN CURSO' 
              : (activeTrip ? 'OCUPADO • EN VIAJE ACTIVO' : 'EN LÍNEA • LIBRE (AUTOMÁTICO)')}
          </Text>
        </View>
      )}

      {panelOculto && (
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: false }}
          onPress={() => setPanelOculto(false)}
          style={[styles.openPanel, { backgroundColor: theme.cardBg, bottom: insets.bottom + 8 }]}>
          <Text style={styles.panelButtonText}>Expandir panel</Text>
        </TouchableOpacity>
      )}
      <View onLayout={event => {
        if (!panelOculto) {
          const nextHeight = Math.round(event.nativeEvent.layout.height);
          setPanelHeight(prev => (Math.abs(prev - nextHeight) >= 2 ? nextHeight : prev));
        }
      }} style={[styles.bottomCard, { backgroundColor: theme.cardBg, display: panelOculto ? 'none' : 'flex', paddingBottom: insets.bottom + 12, maxHeight: '65%' }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: true }}
          onPress={() => setPanelOculto(true)} style={styles.closePanel}>
          <Text style={styles.panelButtonText}>Ocultar panel</Text>
        </TouchableOpacity>
        <ScrollView>
          <AdvertisementBanner visible={!activeTrip && !incomingRide && !viajeTelefonicoActivo && !isOnline} />


          {tripQuote?.estimacion && (
            <Text style={{ color: '#f8fafc', marginBottom: 6 }}>
              {tripQuote.ruta.simulated ? 'Ruta simulada · ' : ''}{(tripQuote.ruta.distanceMeters / 1000).toFixed(1)} km · {Math.ceil(tripQuote.ruta.durationSeconds / 60)} min ·  ${tripQuote.estimacion.amount.toLocaleString('es-AR')} ARS estimados
            </Text>
          )}
          {activeTrip && !guidedRoute && (
            <Text style={{ color: '#f8fafc', marginBottom: 6 }}>{gpsLat == null || gpsLng == null ? 'Esperando una posición GPS reciente.' : 'Ruta guiada no disponible.'}</Text>
          )}
          {activeTrip && (
            <View style={{ marginBottom: 8 }}>
              {activeTrip.origen_direccion && <Text numberOfLines={2} style={{ color: '#f8fafc' }}>Origen: {activeTrip.origen_direccion}</Text>}
              {activeTrip.destino_direccion && <Text numberOfLines={2} style={{ color: '#f8fafc' }}>Destino: {activeTrip.destino_direccion}</Text>}
            </View>
          )}

          {/* Tarjeta Ejecutiva de Resumen del Turno */}
          <View style={{
            backgroundColor: 'rgba(255, 255, 255, 0.03)',
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.08)',
            borderRadius: 16,
            paddingVertical: 12,
            paddingHorizontal: 16,
            marginBottom: 14,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <View>
              <Text style={{ color: '#94a3b8', fontSize: 11, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' }}>
                Recaudación de Hoy
              </Text>
              <Text style={{ color: '#10b981', fontSize: 22, fontWeight: '900', letterSpacing: -0.5 }}>
                ${recaudacionHoy.toLocaleString('es-AR')}
              </Text>
            </View>
            <View style={{
              backgroundColor: (activeTrip || viajeTelefonicoActivo) ? 'rgba(239, 68, 68, 0.14)' : 'rgba(16, 185, 129, 0.15)',
              borderWidth: 1,
              borderColor: (activeTrip || viajeTelefonicoActivo) ? 'rgba(239, 68, 68, 0.4)' : 'rgba(16, 185, 129, 0.4)',
              paddingVertical: 6,
              paddingHorizontal: 10,
              borderRadius: 12,
              alignItems: 'flex-end'
            }}>
              <Text style={{ color: '#cbd5e1', fontSize: 11, fontWeight: '600' }}>
                Móvil #{chofer.numero_movil || '14'}
              </Text>
              <Text style={{ color: (activeTrip || viajeTelefonicoActivo) ? '#f87171' : '#34d399', fontSize: 11, fontWeight: '800' }}>
                {(activeTrip || viajeTelefonicoActivo) ? '● Ocupado (En Viaje)' : '● Libre (Automático)'}
              </Text>
            </View>
          </View>

          {viajeTelefonicoActivo ? (
            <View style={{ width: '100%', alignItems: 'center' }}>
              <View style={{
                backgroundColor: 'rgba(245, 158, 11, 0.12)',
                borderColor: '#f59e0b',
                borderWidth: 1.5,
                borderRadius: 16,
                padding: 16,
                width: '100%',
                marginBottom: 14,
                alignItems: 'center'
              }}>
                <Text style={{ fontSize: 26, marginBottom: 4 }}>📞</Text>
                <Text style={{ color: '#f8fafc', fontWeight: 'bold', fontSize: 16, textAlign: 'center' }}>
                  VIAJE TELEFÓNICO ASIGNADO
                </Text>
                <Text style={{ color: '#cbd5e1', fontSize: 12, textAlign: 'center', marginTop: 2 }}>
                  Asignado por Operador desde la Base
                </Text>

                <View style={{
                  backgroundColor: 'rgba(16, 185, 129, 0.2)',
                  borderColor: '#10b981',
                  borderWidth: 1,
                  borderRadius: 8,
                  paddingVertical: 4,
                  paddingHorizontal: 10,
                  marginTop: 8
                }}>
                  <Text style={{ color: '#10b981', fontWeight: 'bold', fontSize: 12 }}>
                    ✓ 0% Comisión (Sin retención de app)
                  </Text>
                </View>
                <Text style={{ color: '#94a3b8', fontSize: 11, textAlign: 'center', marginTop: 8 }}>
                  La aplicación no recibirá solicitudes hasta que finalices este viaje.
                </Text>
              </View>

              <TouchableOpacity
                style={[styles.button, { backgroundColor: '#10b981', width: '100%', shadowColor: '#10b981', shadowOpacity: 0.45, elevation: 6 }]}
                onPress={finalizarViajeTelefonico}
              >
                <Text style={styles.buttonText}>✓ Finalizar Viaje y Ponerme Libre</Text>
              </TouchableOpacity>
            </View>
          ) : activeTrip && activeTrip.estado !== 'en_viaje' ? (
            <>
              {/* Control de Comprobante / Pago Anticipado */}
              {activeTrip.metodo_pago === 'transferencia' && (
                <View style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.04)',
                  borderWidth: 1.5,
                  borderColor: comprobanteAprobado ? '#10b981' : (comprobanteRecibido ? '#eab308' : 'rgba(56, 189, 248, 0.4)'),
                  padding: 14,
                  borderRadius: 16,
                  marginBottom: 12,
                  gap: 10
                }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ color: '#38bdf8', fontWeight: '800', fontSize: 13 }}>
                      💳 COMPROBANTE DE TRANSFERENCIA
                    </Text>
                    <View style={{
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 10,
                      backgroundColor: comprobanteAprobado ? 'rgba(16, 185, 129, 0.2)' : (comprobanteRecibido ? 'rgba(234, 179, 8, 0.2)' : 'rgba(56, 189, 248, 0.15)')
                    }}>
                      <Text style={{
                        color: comprobanteAprobado ? '#10b981' : (comprobanteRecibido ? '#facc15' : '#38bdf8'),
                        fontWeight: '800',
                        fontSize: 11
                      }}>
                        {comprobanteAprobado ? '✓ Aprobado' : (comprobanteRecibido ? '📄 Recibido' : 'Esperando')}
                      </Text>
                    </View>
                  </View>

                  {comprobanteRecibido ? (
                    <View style={{ alignItems: 'center', gap: 10 }}>
                      <TouchableOpacity
                        style={{ width: '100%', alignItems: 'center' }}
                        onPress={() => setModalVerComprobante(true)}
                      >
                        <Image
                          source={{ uri: comprobanteRecibido }}
                          style={{ width: '100%', height: 110, borderRadius: 10, resizeMode: 'cover' }}
                        />
                        <Text style={{ color: '#38bdf8', fontSize: 12, fontWeight: '700', marginTop: 4 }}>
                          🔍 Toca para ampliar comprobante
                        </Text>
                      </TouchableOpacity>

                      {comprobanteAprobado ? (
                        <View style={{ backgroundColor: 'rgba(16, 185, 129, 0.15)', padding: 10, borderRadius: 10, width: '100%' }}>
                          <Text style={{ color: '#34d399', fontWeight: '800', textAlign: 'center', fontSize: 13 }}>
                            ✓ Pago Verificado con Éxito
                          </Text>
                        </View>
                      ) : (
                        <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
                          <TouchableOpacity
                            style={{ flex: 1, backgroundColor: 'rgba(239, 68, 68, 0.2)', borderWidth: 1, borderColor: '#ef4444', paddingVertical: 10, borderRadius: 10, alignItems: 'center' }}
                            onPress={() => responderComprobante('rechazado')}
                            disabled={validandoComprobante}
                          >
                            <Text style={{ color: '#f87171', fontWeight: '800', fontSize: 13 }}>✕ Rechazar</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={{ flex: 2, backgroundColor: '#10b981', paddingVertical: 10, borderRadius: 10, alignItems: 'center' }}
                            onPress={() => responderComprobante('aprobado')}
                            disabled={validandoComprobante}
                          >
                            {validandoComprobante ? (
                              <ActivityIndicator color="#fff" size="small" />
                            ) : (
                              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>✅ Validar y Salir</Text>
                            )}
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  ) : (
                    <View style={{ backgroundColor: 'rgba(234, 179, 8, 0.12)', padding: 10, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(234, 179, 8, 0.3)' }}>
                      <Text style={{ color: '#facc15', fontSize: 12, fontWeight: '700', textAlign: 'center' }}>
                        ⏳ El pasajero está realizando la transferencia y adjuntará la captura en la app...
                      </Text>
                    </View>
                  )}
                </View>
              )}

              {activeTrip.metodo_pago === 'efectivo' && activeTrip.es_fuera_de_casilda && (
                <View style={{
                  backgroundColor: 'rgba(56, 189, 248, 0.12)',
                  borderWidth: 1,
                  borderColor: 'rgba(56, 189, 248, 0.35)',
                  padding: 10,
                  borderRadius: 12,
                  marginBottom: 10
                }}>
                  <Text style={{ color: '#38bdf8', fontWeight: '800', fontSize: 12, textAlign: 'center' }}>
                    💵 PAGO EN EFECTIVO (FUERA DE CASILDA)
                  </Text>
                  <Text style={{ color: '#cbd5e1', fontSize: 11, textAlign: 'center', marginTop: 2 }}>
                    El pasajero confirmó su espera en el lugar y abonará en mano.
                  </Text>
                </View>
              )}

              {activeTrip.es_jubilado && (
                <View style={{ backgroundColor: 'rgba(16, 185, 129, 0.12)', padding: 14, borderRadius: 14, marginBottom: 12, borderColor: '#10b981', borderWidth: 1.5 }}>
                  <Text style={{ color: '#10b981', fontWeight: 'bold', textAlign: 'center', marginBottom: 8, fontSize: 14 }}>
                    🛡️ Este viaje aplica Tarifa Jubilado
                  </Text>
                  <TouchableOpacity
                    style={[styles.button, { backgroundColor: confirmadoJubilado ? '#10b981' : 'transparent', borderWidth: 1.5, borderColor: '#10b981', paddingVertical: 10 }]}
                    onPress={() => setConfirmadoJubilado(!confirmadoJubilado)}
                  >
                    <Text style={[styles.buttonText, { color: confirmadoJubilado ? 'white' : '#10b981', fontSize: 14 }]}>
                      {confirmadoJubilado ? '✓ Identidad Confirmada' : 'Tocar para Confirmar DNI'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
              <View style={{
                backgroundColor: 'rgba(56, 189, 248, 0.1)',
                borderColor: 'rgba(56, 189, 248, 0.3)',
                borderWidth: 1,
                borderRadius: 12,
                padding: 10,
                marginBottom: 10,
                width: '100%',
                alignItems: 'center'
              }}>
                <Text style={{ color: '#38bdf8', fontWeight: 'bold', fontSize: 13, textAlign: 'center' }}>
                  📍 En camino al domicilio del pasajero
                </Text>
                <Text style={{ color: '#cbd5e1', fontSize: 11, textAlign: 'center', marginTop: 2 }}>
                  {activeTrip.destino_direccion ? `Destino: ${activeTrip.destino_direccion}. ` : ''}Al llegar y subir el pasajero, presiona el botón para iniciar el viaje al destino.
                </Text>
                {activeTrip.oferta_aceptada_en && !activeTrip.llegada_confirmada_en && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6 }}>
                    <TouchableOpacity accessibilityRole="button" onPress={() => void confirmarLlegada()} style={{ padding: 10 }}>
                      <Text style={{ color: '#38bdf8', fontWeight: '700' }}>Confirmar llegada</Text>
                    </TouchableOpacity>
                    <TouchableOpacity accessibilityRole="button" onPress={() => { Alert.alert('Punto alternativo', '¿Acordaste con el pasajero encontrarse en este punto cercano?', [{ text: 'Volver', style: 'cancel' }, { text: 'Confirmar', onPress: () => void confirmarLlegada(true) }]); }} style={{ padding: 10 }}>
                      <Text style={{ color: '#38bdf8', fontWeight: '700' }}>Punto acordado</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              <TouchableOpacity
                style={[
                  styles.button,
                  {
                    backgroundColor: (activeTrip.es_jubilado && !confirmadoJubilado) ? '#64748b' : '#10b981',
                    shadowColor: '#10b981',
                    shadowOpacity: 0.45,
                    elevation: 5
                  }
                ]}
                onPress={empezarRecorrido}
                disabled={activeTrip.es_jubilado && !confirmadoJubilado}
              >
                <Text style={styles.buttonText}>🟢 Pasajero a Bordo (Iniciar Viaje)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.button,
                  {
                    backgroundColor: 'rgba(239, 68, 68, 0.16)',
                    borderColor: 'rgba(239, 68, 68, 0.45)',
                    borderWidth: 1.5,
                    marginTop: 10,
                    paddingVertical: 12
                  }
                ]}
                onPress={cancelarViajeActivo}
              >
                <Text style={[styles.buttonText, { color: '#f87171', fontSize: 14 }]}>✕ Cancelar Viaje (Volver a Libre)</Text>
              </TouchableOpacity>
            </>
          ) : activeTrip && activeTrip.estado === 'en_viaje' ? (
            <View>
              <TouchableOpacity
                style={[styles.button, { backgroundColor: enEspera ? '#f59e0b' : '#3b82f6', marginBottom: 12, shadowColor: enEspera ? '#f59e0b' : '#3b82f6', shadowOpacity: 0.4, elevation: 5 }]}
                onPress={handleToggleEspera}
              >
                <Text style={styles.buttonText}>
                  {enEspera ? `⏸️ Pausar Espera (${minutosEspera} min)` : `⏳ Iniciar Espera (${minutosEspera} min)`}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.button,
                  {
                    backgroundColor: '#ef4444',
                    shadowColor: '#ef4444',
                    shadowOpacity: 0.45,
                    elevation: 6
                  }
                ]}
                onPress={handleFinishTrip}
                disabled={activeTrip && activeTrip.requiere_cierre_manual}
              >
                <Text style={styles.buttonText}>
                  {activeTrip.requiere_cierre_manual ? 'Esperando al operador...' : '🏁 Finalizar Viaje (Volver a Libre)'}
                </Text>
              </TouchableOpacity>

              {!activeTrip.requiere_cierre_manual && (
                <TouchableOpacity
                  style={[styles.button, { backgroundColor: 'rgba(100, 116, 139, 0.6)', borderColor: 'rgba(255,255,255,0.1)', borderWidth: 1, marginTop: 10 }]}
                  onPress={handleRequestManualClose}
                >
                  <Text style={[styles.buttonText, { fontSize: 13, color: '#cbd5e1' }]}>⚠️ Cerrar por Falla GPS (Operador)</Text>
                </TouchableOpacity>
              )}

              {!activeTrip.requiere_cierre_manual && (
                <TouchableOpacity
                  style={[styles.button, { backgroundColor: 'rgba(239, 68, 68, 0.14)', borderColor: 'rgba(239, 68, 68, 0.4)', borderWidth: 1, marginTop: 8, paddingVertical: 11 }]}
                  onPress={cancelarViajeActivo}
                >
                  <Text style={[styles.buttonText, { fontSize: 13, color: '#f87171' }]}>✕ Cancelar Viaje</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <View style={{
              backgroundColor: 'rgba(16, 185, 129, 0.1)',
              borderColor: 'rgba(16, 185, 129, 0.35)',
              borderWidth: 1.5,
              borderRadius: 16,
              paddingVertical: 14,
              paddingHorizontal: 16,
              alignItems: 'center'
            }}>
              <Text style={{ color: '#34d399', fontWeight: '900', fontSize: 14, letterSpacing: 0.3, textAlign: 'center' }}>
                🟢 MÓVIL LIBRE • RECEPCIÓN AUTOMÁTICA ACTIVA
              </Text>
              <Text style={{ color: '#94a3b8', fontSize: 12, textAlign: 'center', marginTop: 4, lineHeight: 17 }}>
                Pasarás a Ocupado automáticamente al aceptar un viaje o recibir uno de la Base, y volverás a Libre al finalizarlo o cancelarlo.
              </Text>
            </View>
          )}
        </ScrollView>
      </View>

      {/* Modal para ver Comprobante en Grande */}
      <Modal visible={modalVerComprobante} transparent={true} animationType="fade">
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ width: '100%', maxWidth: 460, backgroundColor: '#0f172a', borderRadius: 20, padding: 18, alignItems: 'center', borderWidth: 1.5, borderColor: '#10b981' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: 12 }}>
              <Text style={{ color: '#f8fafc', fontWeight: '800', fontSize: 16 }}>📄 Comprobante de Transferencia</Text>
              <TouchableOpacity 
                style={{ padding: 6, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.1)' }}
                onPress={() => setModalVerComprobante(false)}
              >
                <Text style={{ color: '#94a3b8', fontSize: 16, fontWeight: 'bold', paddingHorizontal: 6 }}>✕</Text>
              </TouchableOpacity>
            </View>

            {comprobanteRecibido && (
              <Image 
                source={{ uri: comprobanteRecibido }} 
                style={{ width: '100%', height: 380, borderRadius: 12, resizeMode: 'contain' }} 
              />
            )}

            <TouchableOpacity 
              style={{ marginTop: 16, backgroundColor: '#10b981', paddingVertical: 12, paddingHorizontal: 24, borderRadius: 12, width: '100%', alignItems: 'center' }}
              onPress={() => setModalVerComprobante(false)}
            >
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>Cerrar Vista</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const darkTheme = {
  bg: '#0b1320',
  cardBg: 'rgba(15, 23, 42, 0.94)',
  border: 'rgba(255, 255, 255, 0.08)',
  text: '#f8fafc',
  accent: '#10b981', // Verde Esmeralda Neón Oficial
};

const lightTheme = {
  bg: '#0b1320',
  cardBg: 'rgba(15, 23, 42, 0.94)',
  border: 'rgba(255, 255, 255, 0.08)',
  text: '#f8fafc',
  accent: '#10b981',
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  header: {
    position: 'absolute',
    top: 20,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    zIndex: 100,
  },
  statusIndicator: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 10,
  },
  statusText: {
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 0.4,
  },
  openPanel: {
    position: 'absolute',
    right: 12,
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 12,
    justifyContent: 'center',
    zIndex: 26,
    elevation: 16,
  },
  closePanel: {
    alignSelf: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 18,
  },
  panelButtonText: {
    color: '#f8fafc',
    fontWeight: '700',
  },
  bottomCard: {
    position: 'absolute',
    bottom: 0,
    width: '100%',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 40,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1.5,
    borderTopColor: 'rgba(16, 185, 129, 0.45)',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.5,
    shadowRadius: 15,
    elevation: 15,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 14,
    textAlign: 'center',
  },
  button: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
  buttonText: {
    color: 'white',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  /* Estilos para el Pop-up del Viaje */
  notificationOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  notificationCard: {
    padding: 28,
    borderRadius: 24,
    width: '88%',
    maxWidth: 420,
    alignItems: 'center',
    shadowColor: '#10b981',
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 15,
    borderWidth: 1.5,
    borderColor: '#10b981',
  },
  notificationTitle: {
    fontSize: 24,
    fontWeight: '900',
    marginBottom: 12,
    letterSpacing: -0.3,
  },
  notificationText: {
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 8,
    lineHeight: 21,
  },
  notificationActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 20,
    gap: 12,
  },
  btnAction: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  btnText: {
    color: 'white',
    fontWeight: '800',
    fontSize: 15,
    letterSpacing: 0.5,
  }
});
