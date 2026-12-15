import { notify, showConfirmation } from '../feedback';
import OpenStreetMapAttribution from '../OpenStreetMapAttribution';
import { estimateCasildaAddress } from '../casilda-address';
import AdvertisementBanner from '../AdvertisementBanner';
import { useTripQuote } from '../use-trip-quote';
import { useNativeNotifications } from '../native-notifications';
import { useActiveTrip } from '../use-active-trip';
import { attachSessionSocket, apiFetch, onSessionLost, sessionHeaders, sessionToken } from '../session';
import { shareTrackingMessage } from '../shared-tracking';
import { API_URL } from '../config';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { View, StyleSheet, Text, TouchableOpacity, useColorScheme, Image, TextInput, ActivityIndicator, Vibration, Modal, ScrollView, Linking, Keyboard, Platform } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { GooglePlacesAutocomplete } from 'react-native-google-places-autocomplete';
import * as Location from 'expo-location';
import { io } from 'socket.io-client';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';

const socket = attachSessionSocket(io(API_URL, { autoConnect: false, auth: callback => callback({ token: sessionToken() }) }));

const CASILDA_LAT = -33.044167;
const CASILDA_LNG = -61.168056;
const CASILDA_LOCATION = `${CASILDA_LAT},${CASILDA_LNG}`;
const CASILDA_RADIUS = 12000; // 12 km de radio para cubrir toda el área de Casilda y accesos
const MAPS_LOOKUP_URL = `${API_URL}/api/maps`;
const LOCALIDADES_VECINAS = [
  'sanford', 'pujato', 'fuentes', 'arequito', 'carcaraña', 'carcarana',
  'los molinos', 'chabas', 'chabás', 'correa', 'villada', 'arnaldi', 'firmat'
];

const esFueraDeCasilda = (coords, direccionTexto = '') => {
  const dirLower = (direccionTexto || '').toLowerCase();
  for (const loc of LOCALIDADES_VECINAS) {
    if (dirLower.includes(loc)) return true;
  }
  if (coords && coords.lat && coords.lng) {
    const dLat = (coords.lat - CASILDA_LAT) * (Math.PI / 180);
    const dLon = (coords.lng - CASILDA_LNG) * (Math.PI / 180);
    const a = 
      Math.sin(dLat/2) * Math.sin(dLat/2) +
      Math.cos(CASILDA_LAT * (Math.PI / 180)) * Math.cos(coords.lat * (Math.PI / 180)) * 
      Math.sin(dLon/2) * Math.sin(dLon/2); 
    const dist = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    if (dist > 10) return true;
    if (dist > 6 && !dirLower.includes('casilda')) return true;
  }
  return false;
};

export default function MapScreen({ route, navigation }) {
  const [panelOculto, setPanelOculto] = useState(false);
  const [panelHeight, setPanelHeight] = useState(0);
  const [followMap, setFollowMap] = useState(true);
  const followMapRef = useRef(true);
  function setMapFollowing(value) { followMapRef.current = value; setFollowMap(value); }
  const insets = useSafeAreaInsets();
  const panelBottomPadding = panelOculto ? insets.bottom + 56 : panelHeight;
  const mapRef = useRef(null);
  const isDarkMode = true; // Siempre oscuro
  const theme = isDarkMode ? darkTheme : lightTheme;
  const [solicitando, setSolicitando] = useState(false);
  const [estadoViaje, setEstadoViaje] = useState(null);
  const [choferAsignado, setChoferAsignado] = useState(null);
  const assignedDriver = React.useRef(null);
  assignedDriver.current = choferAsignado;
  const [viajeId, setViajeId] = useState(null);
  const [mensajeEspera, setMensajeEspera] = useState(null);
  const [paymentData, setPaymentData] = useState(null);

  // Estados para viaje fuera de Casilda y Comprobante
  const [modalMetodoPagoFueraCasilda, setModalMetodoPagoFueraCasilda] = useState(false);
  const [metodoPagoSeleccionado, setMetodoPagoSeleccionado] = useState('transferencia'); // 'transferencia' | 'efectivo'
  const [esViajeFueraCasilda, setEsViajeFueraCasilda] = useState(false);
  const [comprobanteBase64, setComprobanteBase64] = useState(null);
  const [comprobanteUri, setComprobanteUri] = useState(null);
  const [subiendoComprobante, setSubiendoComprobante] = useState(false);
  const [comprobanteEnviado, setComprobanteEnviado] = useState(false);
  const [comprobanteAprobado, setComprobanteAprobado] = useState(false);
  
  const [modalLargaDistancia, setModalLargaDistancia] = useState(false);
  const [destinosFijos, setDestinosFijos] = useState([]);
  const [tarifas, setTarifas] = useState(null);
  const [minutosEsperaSimulados, setMinutosEsperaSimulados] = useState('');
  
  const [coordsOrigenSim, setCoordsOrigenSim] = useState(null);
  const [coordsDestinoSim, setCoordsDestinoSim] = useState(null);
  
  const [modalCostos, setModalCostos] = useState(false);
  const [tabCostos, setTabCostos] = useState('simulador'); // 'simulador' | 'tarifas'
  const [modalHistorial, setModalHistorial] = useState(false);
  const [historialViajes, setHistorialViajes] = useState([]);
  const [loadingHistorial, setLoadingHistorial] = useState(false);
  const [errorHistorial, setErrorHistorial] = useState(false);

  // Selección de chofer
  const [modalSeleccionChofer, setModalSeleccionChofer] = useState(false);
  const [choferesCercanos, setChoferesCercanos] = useState([]);
  const [cargandoChoferes, setCargandoChoferes] = useState(false);
  const [choferEsperado, setChoferEsperado] = useState(null);
  const [segundosRestantes, setSegundosRestantes] = useState(60);
  const countdownIntervalRef = React.useRef(null);
  const currentTrip = useRef({ id: null, closed: false });

  function isOpenTrip(id) {
    const current = currentTrip.current;
    return id != null && !current.closed && String(current.id) === String(id);
  }

  function applyTripEnd(data) {
    const current = currentTrip.current;
    if (String(data.pasajero_id) !== String(user.id) || data.viaje_id == null ||
        String(current.id) !== String(data.viaje_id) || current.terminalEvent) return false;
    currentTrip.current = { ...current, closed: true, terminalEvent: true };
    if (!current.closed) clearTripRoute();
    return true;
  }

  const closedTrips = useRef(new Set());
  const passengerLocation = useRef(null);
  const ratingAfterClose = useRef(null);
  const addressRevision = useRef({ origen: 0, destino: 0 });
  const [addressInputKey, setAddressInputKey] = useState(0);

  const [origenTexto, setOrigenTexto] = useState('');
  const [destinoTexto, setDestinoTexto] = useState('');
  function localSuggestions(text) {
    const estimate = estimateCasildaAddress(text, true);
    return estimate ? [{ description: estimate.formattedAddress, geometry: { location: { lat: estimate.lat, lng: estimate.lng } } }] : [];
  }
  const origenesLocales = useMemo(() => localSuggestions(origenTexto), [origenTexto]);
  const destinosLocales = useMemo(() => localSuggestions(destinoTexto), [destinoTexto]);

  // Calificación del chofer con 5 estrellas
  const [modalCalificacion, setModalCalificacion] = useState(false);
  const [tripToRate, setTripToRate] = useState(null);
  const [estrellas, setEstrellas] = useState(5);
  const [comentarioCalificacion, setComentarioCalificacion] = useState('');
  const [etiquetasSeleccionadas, setEtiquetasSeleccionadas] = useState([]);
  const [enviandoCalificacion, setEnviandoCalificacion] = useState(false);

  const ETIQUETAS_CALIFICACION = [
    '✨ Auto impecable',
    '⏱️ Muy puntual',
    '🛡️ Manejo seguro',
    '🤝 Chofer muy amable',
    '❄️ Aire acondicionado',
    '🎵 Buena música'
  ];
  
  // Recibir usuario
  const user = route?.params?.user || { id: 1, nombre: 'Pasajero' };

  // Fórmula de Haversine para calcular distancia en km
  const calcularDistancia = (lat1, lon1, lat2, lon2) => {
    const R = 6371; // Radio de la tierra en km
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a = 
      Math.sin(dLat/2) * Math.sin(dLat/2) +
      Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * 
      Math.sin(dLon/2) * Math.sin(dLon/2); 
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
    return R * c;
  };

  // Google Places Autocomplete handle
  const [coordsOrigen, setCoordsOrigen] = useState(null);
  const [coordsDestino, setCoordsDestino] = useState(null);
  const [tripStage, setTripStage] = useState(null);
  const [pinSelection, setPinSelection] = useState(null);
  function clearTripRoute() {
    closedTrips.current.add(String(currentTrip.current.id));
    const driver = assignedDriver.current;
    if (driver) {
      const { id, nombre, apellido, foto_url, numero_movil, vehiculo_modelo, vehiculo_patente } = driver;
      ratingAfterClose.current = {
        viaje_id: currentTrip.current.id,
        chofer: { id, nombre, apellido, foto_url, numero_movil, vehiculo_modelo, vehiculo_patente },
      };
    }
    assignedDriver.current = null;
    addressRevision.current.origen++;
    addressRevision.current.destino++;
    setAddressInputKey(key => key + 1);
    setTripStage(null);
    setCoordsOrigen(passengerLocation.current?.coords ?? null);
    setOrigenTexto(passengerLocation.current?.label ?? '');
    setUsandoUbicacionActual(Boolean(passengerLocation.current));
    setCoordsDestino(null);
    setDestinoTexto('');
    setChoferAsignado(null);
    setChoferEsperado(null);
    setMensajeEspera(null);
    setSolicitando(false);
    setPaymentData(null);
    setSegundosRestantes(60);
    setCoordsOrigenSim(null);
    setCoordsDestinoSim(null);
    setMinutosEsperaSimulados('');
    setSubiendoComprobante(false);
    setComprobanteBase64(null);
    setComprobanteUri(null);
    setComprobanteEnviado(false);
    setComprobanteAprobado(false);
    setModalMetodoPagoFueraCasilda(false);
    setEsViajeFueraCasilda(false);
    setModalSeleccionChofer(false);
    setChoferesCercanos([]);
    setPinSelection(null);
    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
  }

  const driving = ['en_camino', 'en_viaje', 'en_curso'].includes(tripStage);
  const quote = useTripQuote(coordsOrigen, coordsDestino, { enabled: !driving, scope: addressInputKey });
  const position = driving && !choferAsignado?.ubicacion_desactualizada && choferAsignado?.lat != null && choferAsignado?.lng != null
    ? { lat: Math.round(Number(choferAsignado.lat) * 1000) / 1000, lng: Math.round(Number(choferAsignado.lng) * 1000) / 1000 } : null;
  const liveRoute = useTripQuote(position, tripStage === 'en_camino' ? coordsOrigen : coordsDestino, { routeOnly: true, enabled: driving, scope: addressInputKey });
  const routeView = coordsDestino ? (driving ? liveRoute : quote) : null;
  const simulation = useTripQuote(coordsOrigenSim || coordsOrigen, coordsDestinoSim || coordsDestino, { waiting: Number(minutosEsperaSimulados) || 0, simulateOnly: true, scope: addressInputKey });
  const routeCoordinates = routeView?.ruta?.coordinates;

  const [obteniendoUbicacion, setObteniendoUbicacion] = useState(false);
  const [usandoUbicacionActual, setUsandoUbicacionActual] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const origenRef = React.useRef(null);
  const destinoRef = React.useRef(null);



  useEffect(() => onSessionLost(() => navigation.replace('Login')), [navigation]);
  useEffect(() => {
    socket.connect();
    return () => socket.disconnect();
  }, []);
  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (e) => {
        setKeyboardHeight(e.endCoordinates.height);
        setIsKeyboardVisible(true);
      }
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => {
        setKeyboardHeight(0);
        setIsKeyboardVisible(false);
      }
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (!followMap || !mapRef.current) return;
    if (driving && position) {
      mapRef.current.animateToRegion({
        latitude: position.lat, longitude: position.lng, latitudeDelta: 0.018, longitudeDelta: 0.018,
      });
    } else if (!driving && routeCoordinates?.length > 1) {
      mapRef.current.fitToCoordinates(routeCoordinates.map(({ lat, lng }) => ({ latitude: lat, longitude: lng })), {
        edgePadding: { top: 80, right: 35, bottom: 25, left: 35 }, animated: true,
      });
    }
  }, [routeCoordinates, panelBottomPadding, followMap, driving, position?.lat, position?.lng]);

  const placesRequest = { url: MAPS_LOOKUP_URL, useOnPlatform: 'all', headers: sessionHeaders() };

  const resolverGeocodificacion = async (direccion, field) => {
    const query = direccion?.trim().replace(/(\p{L})(?=\d)/gu, '$1 ');
    if (!query) return null;
    try {
      const response = await apiFetch(`${API_URL}/api/maps/geocode/json?address=${encodeURIComponent(query)}`);
      if (response.ok) {
        const data = await response.json();
        const item = Object.hasOwn(data, 'resolved') ? data.resolved
          : data.results?.length === 1 ? data.results[0] : null;
        if (item?.geometry?.location && !item.requires_map) {
          return { ...item.geometry.location, formattedAddress: item.formatted_address || query };
        }
        const local = estimateCasildaAddress(query);
        if (local) return local;
        if (field && data.map_candidate?.geometry?.location) {
          return { center: data.map_candidate.geometry.location };
        }
      }
    } catch (error) {
      console.warn('Error resolviendo direcciones:', error);
    }
    return estimateCasildaAddress(query);
  };

  function selectPin(field, text, center) {
    Keyboard.dismiss();
    setPinSelection({ field, text, center: center ?? passengerLocation.current?.coords ?? { lat: CASILDA_LAT, lng: CASILDA_LNG }, point: null });
  }

  function confirmPin() {
    if (!pinSelection?.point) return;
    const { field, text, point } = pinSelection;
    const label = (text.trim() || (field === 'origen' ? 'Origen' : 'Destino')) + ' (confirmado en el mapa)';
    addressRevision.current[field]++;
    if (field === 'origen') {
      setUsandoUbicacionActual(false);
      setCoordsOrigen(point);
      setOrigenTexto(label);
      origenRef.current?.setAddressText(label);
    } else {
      setCoordsDestino(point);
      setDestinoTexto(label);
      destinoRef.current?.setAddressText(label);
    }
    setPinSelection(null);
  }

  const obtenerUbicacionActual = async () => {
    setObteniendoUbicacion(true);
    try {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        notify('warning', 'Por favor permite el acceso a tu ubicación en los ajustes del dispositivo para solicitar desde tu posición actual.', 'Permiso de GPS');
        setObteniendoUbicacion(false);
        return;
      }

      let pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = pos.coords;
      passengerLocation.current = { coords: { lat: latitude, lng: longitude }, label: 'Mi ubicación actual' };
      setCoordsOrigen(passengerLocation.current.coords);
      setUsandoUbicacionActual(true);

      if (mapRef.current) {
        mapRef.current.animateToRegion({
          latitude,
          longitude,
          latitudeDelta: 0.015,
          longitudeDelta: 0.015,
        }, 1000);
      }

      let direccionTexto = 'Mi ubicación actual';
      try {
        let rev = await Location.reverseGeocodeAsync({ latitude, longitude });
        if (rev && rev.length > 0) {
          const item = rev[0];
          const calle = item.street || '';
          const numero = item.streetNumber || '';
          const ciudad = item.city || item.subregion || 'Casilda';
          direccionTexto = `${calle} ${numero}, ${ciudad}`.trim();
          if (direccionTexto.startsWith(',')) direccionTexto = direccionTexto.substring(1).trim();
          if (!direccionTexto || direccionTexto === ',') direccionTexto = 'Mi ubicación actual';
        }
      } catch (e) {
        console.log('Error reverseGeocodeAsync:', e);
      }

      passengerLocation.current = { coords: { lat: latitude, lng: longitude }, label: direccionTexto };
      setOrigenTexto(direccionTexto);
      if (origenRef.current) {
        origenRef.current.setAddressText(direccionTexto);
      }
    } catch (e) {
      console.warn('Error GPS:', e);
      notify('error', 'No pudimos obtener tu ubicación actual. Ingresa tu punto de partida manualmente.');
    } finally {
      setObteniendoUbicacion(false);
    }
  };

  const abrirSeleccionChofer = async (origin = coordsOrigen) => {
    setCargandoChoferes(true);
    setModalSeleccionChofer(true);
    try {
      let listaChoferes = [];

      // 1. Intentar el endpoint de choferes cercanos
      try {
        const res = await apiFetch(`${API_URL}/api/choferes/cercanos?lat=${origin.lat}&lng=${origin.lng}&limit=5`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && Array.isArray(data.choferes) && data.choferes.length > 0) {
            listaChoferes = data.choferes;
          }
        }
      } catch (err) {
        console.log('Endpoint /api/choferes/cercanos no disponible');
      }

      // 2. Fallback: consultar /api/choferes y calcular cercanía en cliente
      if (listaChoferes.length === 0) {
        const resAll = await apiFetch(`${API_URL}/api/choferes/cercanos`);
        if (resAll.ok) {
          const dataAll = await resAll.json();
          if (dataAll.success && Array.isArray(dataAll.choferes)) {
            const originLat = origin.lat;
            const originLng = origin.lng;

            const onlineDrivers = dataAll.choferes.filter(ch => 
              (ch.is_online || ch.estado === 'libre') && 
              ch.estado !== 'ocupado' && !ch.suspendido
            );

            listaChoferes = onlineDrivers.map(ch => {
              const chLat = ch.lat != null ? parseFloat(ch.lat) : -33.044167;
              const chLng = ch.lng != null ? parseFloat(ch.lng) : -61.168056;
              const dist = calcularDistancia(originLat, originLng, chLat, chLng);
              const etaMin = Math.max(1, Math.round(dist * 2.5 + 1));
              return {
                ...ch,
                distancia_km: parseFloat(dist.toFixed(1)),
                distancia_metros: Math.round(dist * 1000),
                eta_minutos: etaMin
              };
            });

            listaChoferes.sort((a, b) => a.distancia_km - b.distancia_km);
            listaChoferes = listaChoferes.slice(0, 5);
          }
        }
      }

      setChoferesCercanos(listaChoferes);
    } catch (e) {
      console.error('Error al buscar choferes:', e);
      setChoferesCercanos([]);
    } finally {
      setCargandoChoferes(false);
    }
  };

  const iniciarPedidoTaxi = async () => {
    Keyboard.dismiss();
    let cOrigen = coordsOrigen;
    let cDestino = coordsDestino;

    // Si escribió un punto de partida pero no lo seleccionó del desplegable
    if (!cOrigen && origenTexto && origenTexto.trim().length > 0) {
      setSolicitando(true);
      const revision = addressRevision.current.origen;
      const geoOrigen = await resolverGeocodificacion(origenTexto.trim(), 'origen');
      setSolicitando(false);
      if (revision !== addressRevision.current.origen) return;
      if (geoOrigen?.center) { selectPin('origen', origenTexto, geoOrigen.center); return; }
      if (geoOrigen) {
        cOrigen = { lat: geoOrigen.lat, lng: geoOrigen.lng };
        setCoordsOrigen(cOrigen);
        setOrigenTexto(geoOrigen.formattedAddress);
        if (origenRef.current) origenRef.current.setAddressText(geoOrigen.formattedAddress);
      }
    }

    if (!cOrigen && origenTexto.trim()) { selectPin('origen', origenTexto); return; }
    if (!cOrigen) {
      notify('warning', 'Por favor selecciona tu origen o presiona "📍 Usar mi ubicación actual"', 'Punto de partida requerido');
      return;
    }

    // Si escribió el destino (ej: "Roca 1555") pero no seleccionó de la lista desplegable
    if (!cDestino && destinoTexto && destinoTexto.trim().length > 0) {
      setSolicitando(true);
      const revision = addressRevision.current.destino;
      const geoDestino = await resolverGeocodificacion(destinoTexto.trim(), 'destino');
      setSolicitando(false);
      if (revision !== addressRevision.current.destino) return;
      if (geoDestino?.center) { selectPin('destino', destinoTexto, geoDestino.center); return; }
      if (geoDestino) {
        cDestino = { lat: geoDestino.lat, lng: geoDestino.lng };
        setCoordsDestino(cDestino);
        setDestinoTexto(geoDestino.formattedAddress);
        if (destinoRef.current) destinoRef.current.setAddressText(geoDestino.formattedAddress);
        if (mapRef.current) {
          mapRef.current.fitToCoordinates([
            { latitude: cOrigen.lat, longitude: cOrigen.lng },
            { latitude: geoDestino.lat, longitude: geoDestino.lng }
          ], {
            edgePadding: { top: 120, right: 60, bottom: 32, left: 60 },
            animated: true,
          });
        }
      } else {
        selectPin('destino', destinoTexto);
        return;
      }
    }

    if (!cDestino) {
      notify('warning', 'Por favor busca y selecciona tu destino en "¿A dónde vas?"', 'Destino requerido');
      return;
    }

    const fuera = esFueraDeCasilda(cOrigen, origenTexto);
    setEsViajeFueraCasilda(fuera);

    if (fuera) {
      setModalMetodoPagoFueraCasilda(true);
      return;
    }

    setMetodoPagoSeleccionado('efectivo');
    abrirSeleccionChofer(cOrigen);
  };

  const confirmarMetodoPagoFueraCasilda = (metodo) => {
    setMetodoPagoSeleccionado(metodo);
    setModalMetodoPagoFueraCasilda(false);
    abrirSeleccionChofer();
  };

  const copiarAlias = async (alias) => {
    try {
      await Clipboard.setStringAsync(alias);
      notify('success', `El alias "${alias}" se copió con éxito. Abre tu billetera virtual o app bancaria para transferir.`, 'Copiado al Portapapeles');
    } catch (e) {
      notify('info', alias, 'Alias para transferir');
    }
  };

  const seleccionarComprobante = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        notify('warning', 'Requerimos acceso a tus fotos para adjuntar el comprobante.', 'Permiso necesario');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.6,
        base64: true,
      });

      if (!isOpenTrip(viajeId)) return;
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setComprobanteUri(asset.uri);
        setComprobanteBase64(`data:image/jpeg;base64,${asset.base64}`);
      }
    } catch (err) {
      console.error('Error al seleccionar imagen:', err);
      notify('error', 'No se pudo cargar la imagen seleccionada.');
    }
  };

  const enviarComprobante = async () => {
    if (!comprobanteBase64) {
      notify('warning', 'Por favor adjunta la captura de tu transferencia antes de enviar.', 'Comprobante requerido');
      return;
    }
    setSubiendoComprobante(true);
    try {
      const res = await apiFetch(`${API_URL}/api/viajes/comprobante`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          viaje_id: viajeId,
          comprobante_base64: comprobanteBase64,
          pasajero_id: user.id
        })
      });
      const data = await res.json();
      if (!isOpenTrip(viajeId)) return;
      if (data.success) {
        setComprobanteEnviado(true);
        notify('success', 'Tu comprobante fue enviado al chofer para su verificación.', 'Comprobante Enviado');
      } else {
        notify('error', 'No se pudo enviar el comprobante');
      }
    } catch (e) {
      console.error('Error enviando comprobante:', e);
      notify('error', 'Error de conexión al enviar comprobante.');
    } finally {
      setSubiendoComprobante(false);
    }
  };

  const confirmarPedidoTaxi = async (choferDestinado = null) => {
    const validQuote = quote?.cotizacion;
    if (!validQuote || Date.parse(validQuote.expiresAt) <= Date.now()) {
      notify('warning', 'Esperá una cotización vigente de la ruta antes de confirmar.', 'Cotización');
      return;
    }
    setModalSeleccionChofer(false);
    setSolicitando(true);
    
    try {
      const response = await apiFetch(`${API_URL}/api/viajes/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          usuario_id: user.id,
          origen_lat: coordsOrigen.lat,
          origen_lng: coordsOrigen.lng,
          destino_lat: coordsDestino.lat,
          destino_lng: coordsDestino.lng,
          chofer_destinado_id: choferDestinado ? choferDestinado.id : null,
          metodo_pago: metodoPagoSeleccionado,
          es_fuera_de_casilda: esViajeFueraCasilda,
          origen_direccion: origenTexto,
          destino_direccion: destinoTexto,
          cotizacion_id: validQuote.id
        }),
      });
      
      const data = await response.json();
      if (data.success) {
        if (data.viaje?.id && closedTrips.current.has(String(data.viaje.id))) return;
        if (data.viaje && data.viaje.id) {
          if (String(currentTrip.current.id) !== String(data.viaje.id)) {
            ratingAfterClose.current = null;
            currentTrip.current = { id: data.viaje.id, closed: false };
          }
          setViajeId(data.viaje.id);
          void refreshTrip();
        }
        if (choferDestinado) {
          setChoferEsperado(choferDestinado);
          let sec = 60;
          setSegundosRestantes(60);
          setEstadoViaje(`⏳ Solicitando a Móvil #${choferDestinado.numero_movil} (${choferDestinado.nombre})...\nEsperando confirmación (${sec}s)`);
          
          if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
          countdownIntervalRef.current = setInterval(() => {
            sec -= 1;
            setSegundosRestantes(sec);
            if (sec <= 0) {
              clearInterval(countdownIntervalRef.current);
            } else {
              setEstadoViaje(`⏳ Solicitando a Móvil #${choferDestinado.numero_movil} (${choferDestinado.nombre})...\nEsperando confirmación (${sec}s)`);
            }
          }, 1000);
        } else {
          setChoferEsperado(null);
          setEstadoViaje('Buscando móvil más cercano...');
        }
      } else {
        notify('error', 'No se pudo solicitar el viaje', 'Solicitud de viaje');
        setSolicitando(false);
      }
    } catch (error) {
      notify('error', 'Error de conexión');
      setSolicitando(false);
    }
  };

  const pedirLargaDistancia = async (destinoFijo) => {
    if (!coordsOrigen) {
      notify('error', 'Por favor, selecciona tu punto de partida (¿Dónde estás?) antes de continuar.');
      return;
    }
    setModalCostos(false);
    if (destinoFijo.lat == null || destinoFijo.lng == null) {
      notify('info', 'Este destino todavía necesita coordenadas verificadas.', 'Destino fijo');
      return;
    }
    setSolicitando(true);
    try {
      const response = await apiFetch(`${API_URL}/api/viajes/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          usuario_id: user.id,
          origen_lat: coordsOrigen.lat,
          origen_lng: coordsOrigen.lng,
          destino_lat: Number(destinoFijo.lat),
          destino_lng: Number(destinoFijo.lng),
          origen_direccion: origenTexto,
          destino_direccion: destinoFijo.nombre_destino || destinoFijo.nombre,
          destino_fijo_id: destinoFijo.id,
          costo_fijo: destinoFijo.precio
        }),
      });
      const data = await response.json();
      if (data.success) {
        if (data.viaje?.id && closedTrips.current.has(String(data.viaje.id))) return;
        if (data.viaje && data.viaje.id) {
          if (String(currentTrip.current.id) !== String(data.viaje.id)) {
            ratingAfterClose.current = null;
            currentTrip.current = { id: data.viaje.id, closed: false };
          }
          setViajeId(data.viaje.id);
          void refreshTrip();
        }
        setEstadoViaje('Buscando móvil cercano (Larga Distancia)...');
      } else {
        notify('error', 'No se pudo solicitar el viaje');
      }
    } catch (error) {
      notify('error', 'Error de conexión');
    } finally {
      setSolicitando(false);
    }
  };

  const refreshTrip = useActiveTrip(socket, ({ viaje, chofer }) => {
    if (!viaje) {
      const current = currentTrip.current;
      if (isOpenTrip(current.id)) {
        currentTrip.current = { ...current, closed: true };
        clearTripRoute();
      }
      if (viajeId && (solicitando || choferAsignado) && !estadoViaje?.includes('finalizado')) {
        setSolicitando(false);
        setChoferEsperado(null);
        setViajeId(null);
        setChoferAsignado(null);
        setEstadoViaje(solicitando ? 'La solicitud ya no está vigente.' : null);
      }
      return;
    }
    if (closedTrips.current.has(String(viaje.id))) return;
    const current = currentTrip.current;
    const phase = viaje.estado === 'solicitado' ? 1 : viaje.estado === 'en_camino' ? 2 : 3;
    if (String(current.id) === String(viaje.id) && (current.closed || phase < (current.phase ?? 0))) return;
    currentTrip.current = { id: viaje.id, closed: false, phase };
    setTripStage(viaje.estado);
    const pendiente = viaje.estado === 'solicitado';
    setViajeId(viaje.id);
    setSolicitando(pendiente);
    setOrigenTexto(viaje.origen_direccion || '');
    if (viaje.origen_lat != null && viaje.origen_lng != null) setCoordsOrigen({ lat: Number(viaje.origen_lat), lng: Number(viaje.origen_lng) });
    if (viaje.destino_lat != null && viaje.destino_lng != null) setCoordsDestino({ lat: Number(viaje.destino_lat), lng: Number(viaje.destino_lng) });
    if (viaje.destino_direccion) setDestinoTexto(viaje.destino_direccion);
    if (Object.hasOwn(viaje, 'espera_iniciada_en')) {
      const minutos = Math.max(0, Math.floor((Date.now() - Date.parse(viaje.espera_iniciada_en)) / 60000)) + (viaje.espera_minutos || 0);
      setMensajeEspera(viaje.espera_iniciada_en ? `El chofer está en espera... (${minutos} min)` : null);
    }
    if (!pendiente && chofer) {
      setMetodoPagoSeleccionado(viaje.metodo_pago === 'transferencia' ? 'transferencia' : 'efectivo');
      setComprobanteEnviado(['enviado', 'aprobado'].includes(viaje.comprobante_estado));
      setComprobanteAprobado(viaje.comprobante_estado === 'aprobado');
      assignedDriver.current = chofer;
      setChoferAsignado(previous => ({ ...(previous?.id === chofer.id ? previous : {}), ...chofer }));
      setChoferEsperado(null);
    }
    const etapa = pendiente ? 'Esperando confirmación del chofer…'
      : viaje.estado === 'en_camino' ? (viaje.llegada_confirmada_en ? 'Tu chofer llegó al punto de encuentro.' : 'Tu chofer está en camino.') : 'Viaje en curso.';
    setEstadoViaje(etapa + (chofer?.ubicacion_desactualizada ? ' Última ubicación desactualizada.' : ''));
  });
  useNativeNotifications(refreshTrip);

  const compartirViajeWhatsApp = async () => {
    try {
      const message = await shareTrackingMessage(viajeId);
      const text = encodeURIComponent(message);
      const appUrl = 'whatsapp://send?text=' + text;
      const webUrl = 'https://api.whatsapp.com/send?text=' + text;
      await Linking.openURL((await Linking.canOpenURL(appUrl)) ? appUrl : webUrl);
    } catch (error) {
      notify('error', 'No se pudo abrir WhatsApp.', 'Seguimiento');
    }
  };

  const handlePayment = async (metodo) => {
    if (!paymentData) return;
    const choferFinal = ratingAfterClose.current?.chofer;
    const vId = paymentData.viaje_id || viajeId;
    const montoFinal = paymentData.monto;
    try {
      const response = await apiFetch(`${API_URL}/api/viajes/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          viaje_id: paymentData.viaje_id,
          metodo_pago: metodo
        }),
      });
      const data = await response.json();
      if (data.success) {
        setPaymentData(null);
        setEstadoViaje(null);
        setSolicitando(false);
        
        if (choferFinal) {
          ratingAfterClose.current = null;
          setTripToRate({
            viaje_id: vId,
            chofer: choferFinal,
            monto: montoFinal,
            origen: origenTexto,
            destino: destinoTexto
          });
          setEstrellas(5);
          setComentarioCalificacion('');
          setEtiquetasSeleccionadas([]);
          setModalCalificacion(true);
        } else {
          notify('success', 'Gracias por viajar con Taxis Alberdi.', 'Viaje Finalizado');
        }
      } else {
        notify('error', 'No se pudo registrar el pago');
      }
    } catch (error) {
      notify('error', 'Error de conexión');
    }
  };

  const enviarCalificacion = async () => {
    if (!tripToRate || !tripToRate.chofer) {
      setModalCalificacion(false);
      return;
    }

    setEnviandoCalificacion(true);
    try {
      await apiFetch(`${API_URL}/api/viajes/calificar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          viaje_id: tripToRate.viaje_id,
          chofer_id: tripToRate.chofer.id,
          usuario_id: user.id,
          estrellas: estrellas,
          comentario: comentarioCalificacion,
          etiquetas: etiquetasSeleccionadas
        })
      });
      notify('success', '⭐ ¡Muchas gracias por tu calificación!\nTu opinión ayuda a mantener la máxima calidad de Taxis Alberdi.', 'Calificación');
    } catch (err) {
      console.log('Error enviando calificacion:', err);
      notify('success', '¡Gracias por calificar tu viaje!', 'Calificación');
    } finally {
      setEnviandoCalificacion(false);
      setModalCalificacion(false);
      setChoferAsignado(null);
      setTripToRate(null);
    }
  };

  const fetchHistorial = async () => {
    if (!user.id) return;
    setErrorHistorial(false);
    setLoadingHistorial(true);
    setModalHistorial(true);
    try {
      const response = await apiFetch(`${API_URL}/api/viajes/pasajero/${user.id}`);
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error();
      setHistorialViajes(data.viajes);
    } catch (err) {
      console.log(err);
    } finally {
      setLoadingHistorial(false);
    }
  };

  useEffect(() => {
    const fetchDestinosFijos = async () => {
      try {
        const response = await apiFetch(`${API_URL}/api/destinos_fijos`);
        const data = await response.json();
        if (data.success) setDestinosFijos(data.destinos);
      } catch (e) {
        console.log(e);
      }
    };
    fetchDestinosFijos();

    const fetchTarifas = async () => {
      try {
        const response = await apiFetch(`${API_URL}/api/tarifas`);
        const data = await response.json();
        if (data.success) setTarifas(data.tarifas);
      } catch (e) {
        console.log(e);
      }
    };
    fetchTarifas();

    const listeners = new Map();
    function listen(event, listener) {
      listeners.set(event, listener);
      socket.on(event, listener);
    }
    listen('ride_accepted', (data) => {
      const id = data.viaje_id || data.viaje?.id;
      if (String(data.pasajero_id) === String(user.id) && isOpenTrip(id)) {

        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
        setChoferEsperado(null);
        if (data.viaje_id || (data.viaje && data.viaje.id)) {
          setViajeId(data.viaje_id || data.viaje.id);
        }
        
        const metodo = data.viaje?.metodo_pago || metodoPagoSeleccionado;
        if (metodo === 'transferencia') {
          setEstadoViaje(`¡${data.chofer.nombre} aceptó tu viaje!\nMóvil #${data.chofer.numero_movil}\n💳 Por favor adjunta el comprobante a continuación:`);
        } else {
          setEstadoViaje(`¡${data.chofer.nombre} está en camino!\nMóvil #${data.chofer.numero_movil}`);
        }

        assignedDriver.current = data.chofer;
        setChoferAsignado(data.chofer);
        Vibration.vibrate(500);
      }
    });

    listen('comprobante_validado', (data) => {
      if (isOpenTrip(data.viaje_id)) {
        if (data.estado === 'aprobado') {
          setComprobanteAprobado(true);
          Vibration.vibrate([0, 300, 150, 300]);
          notify('success', '¡Tu pago fue verificado con éxito por el chofer! El móvil ya se encuentra en viaje hacia tu ubicación.', 'Comprobante Verificado');
        } else if (data.estado === 'rechazado') {
          setComprobanteAprobado(false);
          setComprobanteEnviado(false);
          setComprobanteBase64(null);
          setComprobanteUri(null);
          notify('error', 'El chofer no pudo validar el comprobante enviado. Por favor verifica que la captura sea legible y el importe correcto, y vuelve a adjuntarlo.', 'Comprobante No Válido');
        }
      }
    });

    listen('ride_started', (data) => {
      if (String(data.pasajero_id) === String(user.id) && isOpenTrip(data.viaje_id)) {
        setEstadoViaje(`🚘 ¡En viaje! Que disfrutes tu recorrido.`);
        Vibration.vibrate([0, 200, 100, 200]);
      }
    });

    listen('ride_finished', (data) => {
      if (applyTripEnd(data)) {
        setEstadoViaje(`✅ Viaje finalizado.\nDistancia: ${data.distancia.toFixed(2)} km\n\n💰 Total a pagar: $${data.monto}`);
        setMensajeEspera(null);
        setPaymentData({
          viaje_id: data.viaje_id,
          monto: data.monto,
          datos_pago: data.datos_pago || 'No especificado'
        });
        Vibration.vibrate(1000);
      }
    });

    listen('toggle_espera', (data) => {
      if (isOpenTrip(data.viaje_id)) {
        if (data.en_espera) {
          setMensajeEspera(`El chofer está en espera... (${data.minutos} min)`);
        } else {
          setMensajeEspera(null);
        }
      }
    });

    listen('ride_driver_timeout', (data) => {
      if (isOpenTrip(data.viaje_id)) {
        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
        setEstadoViaje(null);
        setSolicitando(false);
        setChoferEsperado(null);
        showConfirmation(
          'Chofer no disponible',
          `El Móvil #${data.numero_movil} (${data.nombre_chofer}) no respondió a tiempo.\n¿Deseas elegir otro chofer de la lista o el más rápido?`,
          [
            { text: 'Elegir otro chofer', onPress: () => iniciarPedidoTaxi() },
            { text: 'Cancelar', style: 'cancel' }
          ]
        );
      }
    });

    listen('ride_driver_rejected', (data) => {
      if (isOpenTrip(data.viaje_id)) {
        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
        setEstadoViaje(null);
        setSolicitando(false);
        setChoferEsperado(null);
        showConfirmation(
          'Móvil Ocupado',
          `El Móvil #${data.numero_movil} no puede tomar el viaje en este momento.\n¿Deseas elegir a otro chofer o asignar el más rápido?`,
          [
            { text: 'Elegir otro chofer', onPress: () => iniciarPedidoTaxi() },
            { text: 'Cancelar', style: 'cancel' }
          ]
        );
      }
    });

    listen('ride_cancelled', (data) => {
      if (applyTripEnd(data)) {
        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
        setEstadoViaje(null);
        setSolicitando(false);
        setChoferEsperado(null);
        setChoferAsignado(null);
        setMensajeEspera(null);
        setComprobanteBase64(null);
        setComprobanteUri(null);
        setComprobanteEnviado(false);
        setComprobanteAprobado(false);
        if (data.cancelado_por !== 'pasajero') {
          notify('warning', 'El chofer ha cancelado el viaje. Puedes solicitar otro móvil cuando lo desees.', 'Viaje Cancelado');
        }
      }
    });

    return () => {
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      for (const [event, listener] of listeners) socket.off(event, listener);
    };
  }, [user.id]);

  const cancelarViajePasajero = () => {
    showConfirmation(
      'Cancelar Viaje',
      '¿Deseas cancelar la solicitud de taxi actual?',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Sí, cancelar',
          style: 'destructive',
          onPress: async () => {
            if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
            try {
              if (viajeId) {
                const response = await apiFetch(`${API_URL}/api/viajes/cancel`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    viaje_id: viajeId,
                    chofer_id: choferAsignado?.id || choferEsperado?.id || null,
                    cancelado_por: 'pasajero'
                  })
                });
                const result = await response.json();
                if (!response.ok || !result.success) throw new Error('Cancelación rechazada');
                if (!applyTripEnd({ viaje_id: viajeId, pasajero_id: user.id })) return;
              }
            } catch (e) {
              console.log('Error al cancelar viaje:', e);
              notify('error', 'No se pudo confirmar la cancelación del viaje.');
              return;
            }
            setEstadoViaje(null);
            setSolicitando(false);
            setChoferEsperado(null);
            setChoferAsignado(null);
            setMensajeEspera(null);
            setComprobanteBase64(null);
            setComprobanteUri(null);
            setComprobanteEnviado(false);
            setComprobanteAprobado(false);
          }
        }
      ]
    );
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
              Oficial
            </Text>
          </View>
        </View>
      ),
      headerRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: 10, gap: 5 }}>
          <TouchableOpacity 
            style={{ 
              paddingVertical: 6, 
              paddingHorizontal: 9, 
              backgroundColor: 'rgba(30, 41, 59, 0.85)', 
              borderRadius: 20, 
              borderWidth: 1, 
              borderColor: 'rgba(255, 255, 255, 0.12)',
              flexDirection: 'row', 
              alignItems: 'center', 
              gap: 4
            }} 
            onPress={fetchHistorial}
          >
            <Text style={{ fontSize: 12 }}>📜</Text>
            <Text style={{ color: '#e2e8f0', fontWeight: '700', fontSize: 11 }}>Historial</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={{ 
              paddingVertical: 6, 
              paddingHorizontal: 9, 
              backgroundColor: 'rgba(16, 185, 129, 0.18)', 
              borderRadius: 20, 
              borderWidth: 1, 
              borderColor: 'rgba(16, 185, 129, 0.5)',
              flexDirection: 'row', 
              alignItems: 'center', 
              gap: 4
            }} 
            onPress={() => setModalCostos(true)}
          >
            <Text style={{ fontSize: 12 }}>💲</Text>
            <Text style={{ color: '#34d399', fontWeight: '700', fontSize: 11 }}>Costos</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={{ 
              paddingVertical: 6, 
              paddingHorizontal: 8, 
              backgroundColor: 'rgba(239, 68, 68, 0.18)', 
              borderRadius: 20, 
              borderWidth: 1, 
              borderColor: 'rgba(239, 68, 68, 0.35)',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 3
            }} 
            accessibilityRole="button"
            onPress={() => navigation.navigate('Profile', { user })}
          >
            <Text style={{ color: '#f8fafc', fontWeight: '700', fontSize: 11 }}>Perfil</Text>
          </TouchableOpacity>
        </View>
      )
    });
  }, [navigation, user.id]);

  const PanelContent = estadoViaje ? ScrollView : View;

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      {/* Mapa Nativo (Google Maps) */}
      <MapView
        mapPadding={{ top: 0, left: 0, right: 0, bottom: panelBottomPadding }}
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={styles.map}
        onPanDrag={() => { Keyboard.dismiss(); setMapFollowing(false); }}
        initialRegion={{
          latitude: -33.044167,
          longitude: -61.168056,
          latitudeDelta: 0.04,
          longitudeDelta: 0.04,
        }}
        showsUserLocation={true}
        showsMyLocationButton={false}
        showsCompass={false}
      >
        {coordsOrigen && <Marker coordinate={{ latitude: coordsOrigen.lat, longitude: coordsOrigen.lng }} title="Origen" pinColor="blue" />}
        {coordsDestino && <Marker coordinate={{ latitude: coordsDestino.lat, longitude: coordsDestino.lng }} title="Destino" pinColor="red" />}
        {routeCoordinates?.length > 1 && <Polyline coordinates={routeCoordinates.map(({ lat, lng }) => ({ latitude: lat, longitude: lng }))} strokeColor="#38bdf8" strokeWidth={5} />}
        {position && <Marker coordinate={{ latitude: position.lat, longitude: position.lng }} title="Tu taxi" />}
      </MapView>
      {pinSelection && (
        <Modal visible animationType="none" onRequestClose={() => setPinSelection(null)}>
          <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top, paddingBottom: insets.bottom }}>
            <Text style={{ color: '#f8fafc', padding: 12 }}>Marc? el punto en el mapa: {pinSelection.text}</Text>
            <MapView
              provider={PROVIDER_GOOGLE}
              style={{ flex: 1 }}
              initialRegion={{ latitude: pinSelection.center.lat, longitude: pinSelection.center.lng, latitudeDelta: 0.018, longitudeDelta: 0.018 }}
              onPress={({ nativeEvent: { coordinate } }) => setPinSelection(previous => previous && ({
                ...previous, point: { lat: coordinate.latitude, lng: coordinate.longitude },
              }))}
            >
              {pinSelection.point && <Marker coordinate={{ latitude: pinSelection.point.lat, longitude: pinSelection.point.lng }} />}
            </MapView>
            <TouchableOpacity accessibilityRole="button" disabled={!pinSelection.point} onPress={confirmPin} style={styles.button}>
              <Text style={styles.buttonText}>Confirmar punto</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" onPress={() => setPinSelection(null)} style={styles.button}>
              <Text style={styles.buttonText}>Volver</Text>
            </TouchableOpacity>
          </View>
        </Modal>
      )}
      {!followMap && position ? (
        <TouchableOpacity accessibilityRole="button" onPress={() => {
          setMapFollowing(true);
          mapRef.current?.animateToRegion({ latitude: position.lat, longitude: position.lng, latitudeDelta: 0.016, longitudeDelta: 0.016 });
        }} style={{ position: 'absolute', top: 8, right: 8, padding: 10, backgroundColor: '#0b1320', zIndex: 25, borderRadius: 8 }}>
          <Text style={{ color: '#f8fafc' }}>Volver al vehículo</Text>
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity accessibilityRole="button" onPress={() => {
          const origin = coordsOrigen ? `${coordsOrigen.lat},${coordsOrigen.lng}` : '-33.044167,-61.168056';
          const url = coordsDestino
            ? `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${coordsDestino.lat},${coordsDestino.lng}`
            : `https://www.google.com/maps/search/?api=1&query=${origin}`;
          Linking.openURL(url).catch(() => notify('error', 'No se pudo abrir el mapa en este dispositivo.', 'Abrir mapa'));
        }} style={{ position: 'absolute', top: 8, left: 8, zIndex: 20, padding: 10, backgroundColor: '#0b1320', borderRadius: 8 }}>
          <Text style={{ color: '#f8fafc' }}>Abrir mapa</Text>
        </TouchableOpacity>



      {panelOculto && (
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: false }}
          onPress={() => setPanelOculto(false)}
          style={[styles.openPanel, { backgroundColor: theme.cardBg, bottom: insets.bottom + 8 }]}>
          <Text style={styles.panelButtonText}>Expandir panel</Text>
        </TouchableOpacity>
      )}
      <View onLayout={event => {
        if (!panelOculto) setPanelHeight(event.nativeEvent.layout.height);
      }}
        style={[
          styles.bottomCard,
          {
            backgroundColor: theme.cardBg,
            display: panelOculto ? 'none' : 'flex',
            ...(isKeyboardVisible ? {
              top: insets.top + 45,
              bottom: keyboardHeight,
              paddingBottom: 10,
              borderTopWidth: 1.5,
              borderBottomWidth: 1,
              borderColor: 'rgba(16, 185, 129, 0.45)',
            } : {
              bottom: 0,
              maxHeight: estadoViaje ? '65%' : undefined,
              paddingBottom: insets.bottom + 12,
            })
          }
        ]}
      >
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: true }}
          onPress={() => { Keyboard.dismiss(); setPanelOculto(true); }} style={styles.closePanel}>
          <Text style={styles.panelButtonText}>Ocultar panel</Text>
        </TouchableOpacity>
        <AdvertisementBanner visible={!estadoViaje} />
        {isKeyboardVisible && (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <Text style={{ color: '#38bdf8', fontSize: 13, fontWeight: '800' }}>BUSCAR DIRECCIÓN</Text>
            <TouchableOpacity accessibilityRole="button" onPress={Keyboard.dismiss}
              style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
              <Text style={{ color: '#94a3b8', fontWeight: '700' }}>Cerrar teclado</Text>
            </TouchableOpacity>
          </View>
        )}

        <PanelContent style={isKeyboardVisible ? { flex: 1 } : undefined}>
          {estadoViaje && (
            <View style={[styles.statusCard, { backgroundColor: theme.cardBg, borderColor: theme.border }]}>
              {choferAsignado && choferAsignado.foto_url && (
                <Image
                  source={{ uri: choferAsignado.foto_url }}
                  style={{ width: 60, height: 60, borderRadius: 30, alignSelf: 'center', marginBottom: 10, borderWidth: 2, borderColor: theme.accent }}
                />
              )}
              <Text style={[styles.statusText, { color: '#ffffff', lineHeight: 22 }]}>{estadoViaje}</Text>
              {mensajeEspera && (
                <Text style={{ marginTop: 10, color: '#f59e0b', fontWeight: 'bold', textAlign: 'center' }}>
                  ⏳ {mensajeEspera}
                </Text>
              )}
              {choferAsignado && !estadoViaje.includes('finalizado') && (
                <TouchableOpacity
                  style={{
                    marginTop: 14,
                    backgroundColor: '#25D366',
                    paddingVertical: 11,
                    paddingHorizontal: 16,
                    borderRadius: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    shadowColor: '#25D366',
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: 0.35,
                    shadowRadius: 8,
                    elevation: 4
                  }}
                  onPress={compartirViajeWhatsApp}
                >
                  <Text style={{ fontSize: 18 }}>🛡️</Text>
                  <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>
                    Compartir mi viaje por WhatsApp
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          {routeView?.ruta ? (
            <Text style={{ color: '#f8fafc', padding: 8 }}>
              {routeView.ruta.simulated ? 'Ruta simulada · ' : ''}{(routeView.ruta.distanceMeters / 1000).toFixed(1)} km · {Math.ceil(routeView.ruta.durationSeconds / 60)} min
              {routeView.estimacion ? ' · $' + routeView.estimacion.amount.toLocaleString('es-AR') + ' ARS estimados. El importe final puede variar.' : ''}
            </Text>
          ) : routeView?.unavailable || (driving && !position) ? (
            <Text style={{ color: '#f8fafc', padding: 8 }}>{driving && !position ? 'Esperando una posición reciente del vehículo.' : 'Ruta por calles no disponible.'}</Text>
          ) : null}
          {!estadoViaje && (
            <View style={{ marginBottom: 10, zIndex: 10, flex: isKeyboardVisible ? 1 : undefined }}>
              {/* Botón Principal: Usar Mi Ubicación Actual (oculto mientras se escribe para dar espacio) */}
              {!isKeyboardVisible && (
                <TouchableOpacity
                  style={{
                    backgroundColor: usandoUbicacionActual ? 'rgba(16, 185, 129, 0.16)' : 'rgba(2, 132, 199, 0.14)',
                    borderColor: usandoUbicacionActual ? '#10b981' : 'rgba(56, 189, 248, 0.45)',
                    borderWidth: 1.5,
                    borderRadius: 14,
                    paddingVertical: 12,
                    paddingHorizontal: 16,
                    marginBottom: 14,
                    flexDirection: 'row',
                    justifyContent: 'center',
                    alignItems: 'center',
                    gap: 9,
                  }}
                  onPress={obtenerUbicacionActual}
                  disabled={obteniendoUbicacion}
                >
                  {obteniendoUbicacion ? (
                    <ActivityIndicator color="#10b981" size="small" />
                  ) : (
                    <>
                      <View style={{
                        width: 22,
                        height: 22,
                        borderRadius: 11,
                        backgroundColor: usandoUbicacionActual ? '#10b981' : '#0284c7',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <Text style={{ fontSize: 12, color: '#fff', fontWeight: 'bold' }}>{usandoUbicacionActual ? '✓' : '📍'}</Text>
                      </View>
                      <Text style={{
                        color: usandoUbicacionActual ? '#34d399' : '#38bdf8',
                        fontWeight: '800',
                        fontSize: 14,
                        letterSpacing: 0.3
                      }}>
                        {usandoUbicacionActual ? 'Mi Ubicación GPS Fijada' : 'Usar Mi Ubicación Actual'}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              {/* Contenedor Ejecutivo de Ruta (Origen & Destino conectados) */}
              <View style={{
                backgroundColor: 'rgba(255, 255, 255, 0.03)',
                borderRadius: 16,
                borderWidth: 1,
                borderColor: 'rgba(255, 255, 255, 0.08)',
                padding: 12,
                marginBottom: isKeyboardVisible ? 6 : 14,
                flex: isKeyboardVisible ? 1 : undefined
              }}>
                <View style={{ flexDirection: 'row', alignItems: 'stretch', flex: isKeyboardVisible ? 1 : undefined }}>
                  {/* Conector vertical didáctico */}
                  <View style={{ width: 22, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 14, marginRight: 8 }}>
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#10b981' }} />
                    <View style={{ height: 32, width: 2, backgroundColor: 'rgba(255,255,255,0.12)', marginVertical: 4 }} />
                    <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: '#ef4444' }} />
                  </View>

                  {/* Inputs de Origen y Destino */}
                  <View style={{ flex: 1 }}>
                    <View style={{ zIndex: 20, marginBottom: 10 }}>
                      <GooglePlacesAutocomplete
                        ListFooterComponent={<OpenStreetMapAttribution />}
                        key={`origen-${addressInputKey}`}
                        ref={origenRef}
                        predefinedPlaces={origenesLocales}
                        predefinedPlacesAlwaysVisible
                        minLength={3}
                        placeholder="¿Dónde te buscamos?"
                        fetchDetails={true}
                        enablePoweredByContainer={false}
                        keyboardShouldPersistTaps="always"
                        listViewProps={{
                          keyboardShouldPersistTaps: 'always',
                          nestedScrollEnabled: true,
                        }}
                        debounce={300}
                        onFail={(err) => console.log('Places Origen error:', err)}
                        textInputProps={{
                          value: origenTexto,
                          onChangeText: (text) => {
                            if (text === origenTexto) return;
                            addressRevision.current.origen++;
                            setOrigenTexto(text);
                            setCoordsOrigen(null);
                            if (usandoUbicacionActual) setUsandoUbicacionActual(false);
                          },
                          placeholderTextColor: '#64748b',
                          returnKeyType: 'search',
                          onSubmitEditing: async () => {
                            Keyboard.dismiss();
                            if (!coordsOrigen && origenTexto && origenTexto.trim().length > 0) {
                              const revision = addressRevision.current.origen;
                              const geo = await resolverGeocodificacion(origenTexto.trim(), 'origen');
                              if (revision !== addressRevision.current.origen) return;
                              if (geo?.center) { selectPin('origen', origenTexto, geo.center); return; }
                              if (geo) {
                                setCoordsOrigen({ lat: geo.lat, lng: geo.lng });
                                setOrigenTexto(geo.formattedAddress);
                                if (origenRef.current) origenRef.current.setAddressText(geo.formattedAddress);
                              }
                            }
                          }
                        }}
                        onPress={(data, details = null) => {
                          setUsandoUbicacionActual(false);
                          setOrigenTexto(data.description);
                          addressRevision.current.origen++;
                          if (details?.requires_map) {
                            selectPin('origen', /\d/.test(origenTexto) ? origenTexto : data.description, details.geometry?.location);
                          }
                          Keyboard.dismiss();
                          setCoordsOrigen(null);
                          if (details?.geometry?.location && !details.requires_map) {
                            const lat = details.geometry.location.lat;
                            const lng = details.geometry.location.lng;
                            setCoordsOrigen({ lat, lng });
                            if (mapRef.current) {
                              mapRef.current.animateToRegion({
                                latitude: lat,
                                longitude: lng,
                                latitudeDelta: 0.015,
                                longitudeDelta: 0.015,
                              }, 1000);
                            }
                          }
                        }}
                        requestUrl={placesRequest}
                        query={{
                          language: 'es',
                          components: 'country:ar',
                          location: CASILDA_LOCATION,
                          radius: CASILDA_RADIUS,
                          strictbounds: true,
                        }}
                        styles={googlePlacesStyles}
                      />
                      <TouchableOpacity accessibilityRole="button" onPress={() => selectPin('origen', origenTexto, coordsOrigen)}>
                        <Text style={{ color: '#38bdf8' }}>Ubicar origen en el mapa</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={{ zIndex: 10, flex: isKeyboardVisible ? 1 : undefined }}>
                      <GooglePlacesAutocomplete
                        ListFooterComponent={<OpenStreetMapAttribution />}
                        key={`destino-${addressInputKey}`}
                        ref={destinoRef}
                        minLength={3}
                        predefinedPlaces={destinosLocales}
                        predefinedPlacesAlwaysVisible
                        placeholder="¿A dónde vas?"
                        fetchDetails={true}
                        enablePoweredByContainer={false}
                        keyboardShouldPersistTaps="always"
                        listViewProps={{
                          keyboardShouldPersistTaps: 'always',
                          nestedScrollEnabled: true,
                        }}
                        debounce={300}
                        onFail={(err) => console.log('Places Destino error:', err)}
                        textInputProps={{
                          value: destinoTexto,
                          onChangeText: (text) => {
                            if (text === destinoTexto) return;
                            addressRevision.current.destino++;
                            setDestinoTexto(text);
                            setCoordsDestino(null);
                          },
                          placeholderTextColor: '#64748b',
                          returnKeyType: 'search',
                          onSubmitEditing: async () => {
                            Keyboard.dismiss();
                            if (!coordsDestino && destinoTexto && destinoTexto.trim().length > 0) {
                              const revision = addressRevision.current.destino;
                              const geo = await resolverGeocodificacion(destinoTexto.trim(), 'destino');
                              if (revision !== addressRevision.current.destino) return;
                              if (geo?.center) { selectPin('destino', destinoTexto, geo.center); return; }
                              if (geo) {
                                setCoordsDestino({ lat: geo.lat, lng: geo.lng });
                                setDestinoTexto(geo.formattedAddress);
                                if (destinoRef.current) destinoRef.current.setAddressText(geo.formattedAddress);
                              }
                            }
                          }
                        }}
                        onPress={(data, details = null) => {
                          setDestinoTexto(data.description);
                          addressRevision.current.destino++;
                          if (details?.requires_map) {
                            selectPin('destino', /\d/.test(destinoTexto) ? destinoTexto : data.description, details.geometry?.location);
                          }
                          Keyboard.dismiss();
                          setCoordsDestino(null);
                          if (details?.geometry?.location && !details.requires_map) {
                            const destLat = details.geometry.location.lat;
                            const destLng = details.geometry.location.lng;
                            setCoordsDestino({ lat: destLat, lng: destLng });
                            if (mapRef.current) {
                              if (coordsOrigen) {
                                mapRef.current.fitToCoordinates([
                                  { latitude: coordsOrigen.lat, longitude: coordsOrigen.lng },
                                  { latitude: destLat, longitude: destLng }
                                ], {
                                  edgePadding: { top: 120, right: 60, bottom: 32, left: 60 },
                                  animated: true,
                                });
                              } else {
                                mapRef.current.animateToRegion({
                                  latitude: destLat,
                                  longitude: destLng,
                                  latitudeDelta: 0.015,
                                  longitudeDelta: 0.015,
                                }, 1000);
                              }
                            }
                          }
                        }}
                        requestUrl={placesRequest}
                        query={{
                          language: 'es',
                          components: 'country:ar',
                          location: CASILDA_LOCATION,
                          radius: CASILDA_RADIUS,
                          strictbounds: true,
                        }}
                        styles={googlePlacesStyles}
                      />
                      <TouchableOpacity accessibilityRole="button" onPress={() => selectPin('destino', destinoTexto, coordsDestino)}>
                        <Text style={{ color: '#38bdf8' }}>Ubicar destino en el mapa</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </View>

              {/* Botón Principal: Pedir Taxi Alberdi (visible cuando el teclado está cerrado) */}
              {!isKeyboardVisible && (
                <TouchableOpacity
                  style={{
                    backgroundColor: '#10b981',
                    borderRadius: 16,
                    paddingVertical: 16,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 10,
                    shadowColor: '#10b981',
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: 0.45,
                    shadowRadius: 12,
                    elevation: 6
                  }}
                  onPress={iniciarPedidoTaxi}
                  disabled={solicitando}
                >
                  {solicitando ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <Text style={{ fontSize: 18 }}>🚖</Text>
                      <Text style={{ color: '#fff', fontSize: 16, fontWeight: '800', letterSpacing: 0.8 }}>
                        PEDIR TAXI ALBERDI
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              )}
            </View>
          )}

          {estadoViaje && (
            <View style={{ width: '100%', gap: 12 }}>
              {/* Si es transferencia: Tarjeta ejecutiva de comprobante y Alias */}
              {metodoPagoSeleccionado === 'transferencia' && choferAsignado && !estadoViaje.includes('finalizado') && (
                <View style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.04)',
                  borderRadius: 18,
                  borderWidth: 1.5,
                  borderColor: comprobanteAprobado ? '#10b981' : (comprobanteEnviado ? '#eab308' : 'rgba(56, 189, 248, 0.4)'),
                  padding: 14,
                  gap: 10
                }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ color: '#38bdf8', fontWeight: '800', fontSize: 13, letterSpacing: 0.3 }}>
                      💳 PAGO POR TRANSFERENCIA
                    </Text>
                    <View style={{
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 10,
                      backgroundColor: comprobanteAprobado ? 'rgba(16, 185, 129, 0.2)' : (comprobanteEnviado ? 'rgba(234, 179, 8, 0.2)' : 'rgba(56, 189, 248, 0.15)')
                    }}>
                      <Text style={{
                        color: comprobanteAprobado ? '#10b981' : (comprobanteEnviado ? '#facc15' : '#38bdf8'),
                        fontWeight: '800',
                        fontSize: 11
                      }}>
                        {comprobanteAprobado ? '✓ Verificado' : (comprobanteEnviado ? '⏳ Enviado' : 'Pendiente')}
                      </Text>
                    </View>
                  </View>

                  {/* Alias Box */}
                  <View style={{
                    backgroundColor: 'rgba(15, 23, 42, 0.8)',
                    borderRadius: 12,
                    padding: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    borderWidth: 1,
                    borderColor: 'rgba(255, 255, 255, 0.08)'
                  }}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={{ color: '#94a3b8', fontSize: 11, fontWeight: '600' }}>Alias del Chofer (Móvil #{choferAsignado.numero_movil}):</Text>
                      <Text style={{ color: '#f8fafc', fontSize: 14, fontWeight: '800', marginTop: 2 }} selectable={true}>
                        {choferAsignado.datos_pago || 'alberdi.central.mp'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={{
                        backgroundColor: 'rgba(56, 189, 248, 0.2)',
                        paddingVertical: 8,
                        paddingHorizontal: 12,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: 'rgba(56, 189, 248, 0.4)'
                      }}
                      onPress={() => copiarAlias(choferAsignado.datos_pago || 'alberdi.central.mp')}
                    >
                      <Text style={{ color: '#38bdf8', fontWeight: '800', fontSize: 12 }}>📋 Copiar</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Estado del comprobante */}
                  {comprobanteAprobado ? (
                    <View style={{ backgroundColor: 'rgba(16, 185, 129, 0.15)', padding: 10, borderRadius: 12, borderWidth: 1, borderColor: '#10b981' }}>
                      <Text style={{ color: '#34d399', fontWeight: '800', textAlign: 'center', fontSize: 13 }}>
                        ✅ ¡Comprobante Verificado!
                      </Text>
                      <Text style={{ color: '#cbd5e1', fontSize: 11, textAlign: 'center', marginTop: 2 }}>
                        El chofer ya inició el viaje hacia tu ubicación.
                      </Text>
                    </View>
                  ) : comprobanteEnviado ? (
                    <View style={{ backgroundColor: 'rgba(234, 179, 8, 0.15)', padding: 10, borderRadius: 12, borderWidth: 1, borderColor: '#eab308' }}>
                      <Text style={{ color: '#facc15', fontWeight: '800', textAlign: 'center', fontSize: 13 }}>
                        ⏳ Comprobante Enviado
                      </Text>
                      <Text style={{ color: '#cbd5e1', fontSize: 11, textAlign: 'center', marginTop: 2 }}>
                        Esperando que el chofer lo verifique en su pantalla para salir.
                      </Text>
                    </View>
                  ) : (
                    <View style={{ gap: 8 }}>
                      {comprobanteUri ? (
                        <View style={{ alignItems: 'center', gap: 8 }}>
                          <Image source={{ uri: comprobanteUri }} style={{ width: '100%', height: 110, borderRadius: 10, resizeMode: 'cover' }} />
                          <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
                            <TouchableOpacity
                              style={{ flex: 1, backgroundColor: 'rgba(239, 68, 68, 0.2)', paddingVertical: 10, borderRadius: 10, alignItems: 'center' }}
                              onPress={() => { setComprobanteUri(null); setComprobanteBase64(null); }}
                            >
                              <Text style={{ color: '#f87171', fontWeight: '700', fontSize: 12 }}>✕ Quitar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={{ flex: 2, backgroundColor: '#10b981', paddingVertical: 10, borderRadius: 10, alignItems: 'center' }}
                              onPress={enviarComprobante}
                              disabled={subiendoComprobante}
                            >
                              {subiendoComprobante ? (
                                <ActivityIndicator color="#fff" size="small" />
                              ) : (
                                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>📤 Enviar al Chofer</Text>
                              )}
                            </TouchableOpacity>
                          </View>
                        </View>
                      ) : (
                        <TouchableOpacity
                          style={{
                            backgroundColor: 'rgba(16, 185, 129, 0.18)',
                            borderWidth: 1.5,
                            borderColor: '#10b981',
                            paddingVertical: 12,
                            paddingHorizontal: 14,
                            borderRadius: 12,
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 8
                          }}
                          onPress={seleccionarComprobante}
                        >
                          <Text style={{ fontSize: 16 }}>📎</Text>
                          <Text style={{ color: '#34d399', fontWeight: '800', fontSize: 13 }}>
                            Adjuntar Foto del Comprobante
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>
              )}

              {/* Si es efectivo: Recordatorio claro */}
              {metodoPagoSeleccionado === 'efectivo' && !estadoViaje.includes('finalizado') && (
                <View style={{
                  backgroundColor: 'rgba(56, 189, 248, 0.1)',
                  borderWidth: 1,
                  borderColor: 'rgba(56, 189, 248, 0.3)',
                  padding: 10,
                  borderRadius: 12
                }}>
                  <Text style={{ color: '#38bdf8', fontWeight: '700', fontSize: 12, textAlign: 'center' }}>
                    💵 Método: Efectivo al llegar. Ten listo el dinero para abonar al chofer.
                  </Text>
                </View>
              )}

              {/* Botón de estado */}
              <TouchableOpacity
                style={[styles.button, { backgroundColor: estadoViaje.includes('finalizado') ? '#3b82f6' : '#10b981'}]}
                onPress={() => {
                  if (estadoViaje.includes('finalizado')) {
                    if (ratingAfterClose.current) {
                      setTripToRate(ratingAfterClose.current);
                      ratingAfterClose.current = null;
                      setEstrellas(5);
                      setComentarioCalificacion('');
                      setEtiquetasSeleccionadas([]);
                      setModalCalificacion(true);
                    }
                    setEstadoViaje(null);
                    setChoferAsignado(null);
                    setComprobanteBase64(null);
                    setComprobanteUri(null);
                    setComprobanteEnviado(false);
                    setComprobanteAprobado(false);
                  }
                }}
              >
                <Text style={styles.buttonText}>
                  {estadoViaje.includes('finalizado') ? 'Pedir otro viaje' : 'Taxi Solicitado ✓'}
                </Text>
              </TouchableOpacity>

              {!estadoViaje.includes('finalizado') && !estadoViaje.includes('En viaje') && (
                <TouchableOpacity
                  style={[styles.button, { backgroundColor: 'rgba(239, 68, 68, 0.16)', borderWidth: 1.5, borderColor: 'rgba(239, 68, 68, 0.45)', paddingVertical: 11 }]}
                  onPress={cancelarViajePasajero}
                >
                  <Text style={[styles.buttonText, { color: '#f87171', fontSize: 13 }]}>✕ Cancelar Viaje</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </PanelContent>
      </View>

      {/* Modal Selector de Método de Pago Fuera de Casilda */}
      <Modal visible={modalMetodoPagoFueraCasilda} animationType="slide" transparent={true}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ width: '100%', maxWidth: 440, backgroundColor: theme.cardBg, borderRadius: 24, padding: 22, borderWidth: 1.5, borderColor: '#10b981' }}>
            
            <View style={{ alignItems: 'center', marginBottom: 14 }}>
              <Text style={{ fontSize: 26, marginBottom: 4 }}>📍</Text>
              <Text style={{ fontSize: 19, fontWeight: '900', color: '#ffffff', textAlign: 'center', letterSpacing: -0.3 }}>
                Viaje Fuera de Casilda
              </Text>
              <Text style={{ fontSize: 13, color: '#94a3b8', textAlign: 'center', marginTop: 4, lineHeight: 18 }}>
                Detectamos origen en {origenTexto.toLowerCase().includes('sanford') ? 'Sanford' : 'otra localidad'}. Selecciona cómo deseas abonar tu viaje:
              </Text>
            </View>

            {/* Opción 1: Transferencia Anticipada */}
            <TouchableOpacity 
              style={{
                backgroundColor: metodoPagoSeleccionado === 'transferencia' ? 'rgba(16, 185, 129, 0.16)' : 'rgba(255, 255, 255, 0.03)',
                borderColor: metodoPagoSeleccionado === 'transferencia' ? '#10b981' : 'rgba(255, 255, 255, 0.1)',
                borderWidth: 1.5,
                borderRadius: 16,
                padding: 14,
                marginBottom: 12
              }}
              onPress={() => setMetodoPagoSeleccionado('transferencia')}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontSize: 18 }}>💳</Text>
                  <Text style={{ color: '#f8fafc', fontWeight: '800', fontSize: 14 }}>Transferencia Anticipada</Text>
                </View>
                <View style={{
                  width: 20,
                  height: 20,
                  borderRadius: 10,
                  borderWidth: 2,
                  borderColor: metodoPagoSeleccionado === 'transferencia' ? '#10b981' : '#64748b',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  {metodoPagoSeleccionado === 'transferencia' && (
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#10b981' }} />
                  )}
                </View>
              </View>
              <Text style={{ color: '#94a3b8', fontSize: 12, lineHeight: 16, marginLeft: 26 }}>
                Transfieres al Alias del chofer asignado y adjuntas la foto del comprobante directamente aquí en la app.
              </Text>
            </TouchableOpacity>

            {/* Opción 2: Efectivo al llegar */}
            <TouchableOpacity 
              style={{
                backgroundColor: metodoPagoSeleccionado === 'efectivo' ? 'rgba(56, 189, 248, 0.16)' : 'rgba(255, 255, 255, 0.03)',
                borderColor: metodoPagoSeleccionado === 'efectivo' ? '#38bdf8' : 'rgba(255, 255, 255, 0.1)',
                borderWidth: 1.5,
                borderRadius: 16,
                padding: 14,
                marginBottom: 16
              }}
              onPress={() => setMetodoPagoSeleccionado('efectivo')}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontSize: 18 }}>💵</Text>
                  <Text style={{ color: '#f8fafc', fontWeight: '800', fontSize: 14 }}>Efectivo al Chofer</Text>
                </View>
                <View style={{
                  width: 20,
                  height: 20,
                  borderRadius: 10,
                  borderWidth: 2,
                  borderColor: metodoPagoSeleccionado === 'efectivo' ? '#38bdf8' : '#64748b',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  {metodoPagoSeleccionado === 'efectivo' && (
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#38bdf8' }} />
                  )}
                </View>
              </View>
              <Text style={{ color: '#94a3b8', fontSize: 12, lineHeight: 16, marginLeft: 26 }}>
                Abonas en mano al llegar a destino. Confirmas que te encuentras en el lugar esperando al móvil.
              </Text>
            </TouchableOpacity>

            {/* Botones de Acción */}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity 
                style={{ flex: 1, paddingVertical: 13, borderRadius: 14, backgroundColor: 'rgba(255, 255, 255, 0.08)', alignItems: 'center' }}
                onPress={() => setModalMetodoPagoFueraCasilda(false)}
              >
                <Text style={{ color: '#94a3b8', fontWeight: '700', fontSize: 14 }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={{ flex: 2, paddingVertical: 13, borderRadius: 14, backgroundColor: '#10b981', alignItems: 'center' }}
                onPress={() => confirmarMetodoPagoFueraCasilda(metodoPagoSeleccionado)}
              >
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>Continuar Pedido</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal de Selección de Chofer o Más Rápido */}
      <Modal visible={modalSeleccionChofer} animationType="slide" transparent={true}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center', padding: 15 }}>
          <View style={{ width: '100%', maxWidth: 480, backgroundColor: theme.cardBg, borderRadius: 24, padding: 22, maxHeight: '90%', borderWidth: 1, borderColor: theme.border }}>
            
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 15 }}>
              <View>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#ffffff' }}>🚖 Elige tu Chofer</Text>
                <Text style={{ fontSize: 13, color: '#94a3b8', marginTop: 2 }}>Selecciona un móvil cercano o el más rápido</Text>
              </View>
              <TouchableOpacity 
                style={{ padding: 6, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.08)' }}
                onPress={() => setModalSeleccionChofer(false)}
              >
                <Text style={{ color: '#94a3b8', fontSize: 18, fontWeight: 'bold', paddingHorizontal: 6 }}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* Opción 1: Asignar el más rápido */}
            <TouchableOpacity 
              style={{
                backgroundColor: '#10b981',
                paddingVertical: 14,
                paddingHorizontal: 14,
                borderRadius: 16,
                marginBottom: 16,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
              onPress={() => confirmarPedidoTaxi(null)}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, marginRight: 6 }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 20 }}>⚡</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>Asignar el más rápido</Text>
                  <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11 }} numberOfLines={1}>Despacha al primer móvil libre disponible</Text>
                </View>
              </View>
              <View style={{ backgroundColor: 'rgba(0,0,0,0.18)', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 }}>
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>PEDIR ➔</Text>
              </View>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 10 }}>
              <View style={{ flex: 1, height: 1, backgroundColor: theme.border }} />
              <Text style={{ color: '#94a3b8', fontSize: 12, marginHorizontal: 10, fontWeight: '600', textTransform: 'uppercase' }}>
                O elige quién te lleva
              </Text>
              <View style={{ flex: 1, height: 1, backgroundColor: theme.border }} />
            </View>

            {cargandoChoferes ? (
              <View style={{ padding: 30, alignItems: 'center' }}>
                <ActivityIndicator size="large" color="#3b82f6" />
                <Text style={{ color: '#94a3b8', marginTop: 10, fontSize: 13 }}>Buscando móviles libres cercanos...</Text>
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 320, marginVertical: 5 }}>
                {choferesCercanos.length > 0 ? (
                  choferesCercanos.map((ch) => (
                    <View 
                      key={ch.id}
                      style={{
                        backgroundColor: 'rgba(255,255,255,0.03)',
                        borderWidth: 1,
                        borderColor: theme.border,
                        borderRadius: 16,
                        padding: 14,
                        marginBottom: 10,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                        <Image 
                          source={{ uri: ch.foto_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(ch.nombre || 'Chofer')}&background=3b82f6&color=fff` }} 
                          style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: '#3b82f6' }}
                        />
                        <View style={{ flex: 1, marginLeft: 10 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 15 }}>
                              {ch.nombre} {ch.apellido}
                            </Text>
                            <View style={{ backgroundColor: '#10b981', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                              <Text style={{ color: '#fff', fontSize: 11, fontWeight: 'bold' }}>Móvil #{ch.numero_movil || 'S/N'}</Text>
                            </View>
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(251, 191, 36, 0.15)', borderColor: 'rgba(251, 191, 36, 0.4)', borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 }}>
                              <Text style={{ color: '#fbbf24', fontSize: 11, fontWeight: '800' }}>
                                ⭐ {ch.calificacion_promedio ? Number(ch.calificacion_promedio).toFixed(1) : '5.0'}
                              </Text>
                              {ch.total_calificaciones > 0 && (
                                <Text style={{ color: '#94a3b8', fontSize: 10, marginLeft: 3 }}>
                                  ({ch.total_calificaciones})
                                </Text>
                              )}
                            </View>
                            <Text style={{ color: '#10b981', fontSize: 12, fontWeight: '600' }}>
                              📍 a {ch.distancia_km} km (~{ch.eta_minutos} min)
                            </Text>
                          </View>
                          <Text style={{ color: '#94a3b8', fontSize: 12, marginTop: 2 }}>
                            {ch.vehiculo_modelo || 'Taxi'} {ch.vehiculo_color ? `(${ch.vehiculo_color})` : ''} • {ch.vehiculo_patente || ''}
                          </Text>
                        </View>
                      </View>

                      <TouchableOpacity 
                        style={{
                          backgroundColor: '#3b82f6',
                          paddingVertical: 10,
                          paddingHorizontal: 14,
                          borderRadius: 10,
                          marginLeft: 10
                        }}
                        onPress={() => confirmarPedidoTaxi(ch)}
                      >
                        <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 13 }}>Elegir</Text>
                      </TouchableOpacity>
                    </View>
                  ))
                ) : (
                  <View style={{ padding: 25, alignItems: 'center' }}>
                    <Text style={{ fontSize: 28, marginBottom: 8 }}>⏳</Text>
                    <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 15, textAlign: 'center' }}>
                      No hay choferes libres en este momento
                    </Text>
                    <Text style={{ color: '#94a3b8', fontSize: 13, textAlign: 'center', marginTop: 6 }}>
                      Puedes solicitar con "El más rápido" para que lo tome el próximo móvil que quede libre.
                    </Text>
                  </View>
                )}
              </ScrollView>
            )}

            <TouchableOpacity 
              style={[styles.button, { backgroundColor: '#334155', marginTop: 12 }]} 
              onPress={() => setModalSeleccionChofer(false)}
            >
              <Text style={styles.buttonText}>Cancelar</Text>
            </TouchableOpacity>

          </View>
        </View>
      </Modal>

      {/* Modal Unificado: Costos y Simulador */}
      <Modal visible={modalCostos} animationType="slide" transparent={true}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center' }}>
          <View style={{ width: '92%', maxWidth: 520, backgroundColor: theme.cardBg, borderRadius: 20, padding: 22, maxHeight: '90%' }}>
            
            {/* Tabs de Selección */}
            <View style={{ flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 12, padding: 4, marginBottom: 18 }}>
              <TouchableOpacity
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 10,
                  alignItems: 'center',
                  backgroundColor: tabCostos === 'simulador' ? '#3b82f6' : 'transparent',
                }}
                onPress={() => setTabCostos('simulador')}
              >
                <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>
                  🧮 Simulador de Costos
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 10,
                  alignItems: 'center',
                  backgroundColor: tabCostos === 'tarifas' ? '#3b82f6' : 'transparent',
                }}
                onPress={() => setTabCostos('tarifas')}
              >
                <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>
                  📋 Cuadro de Tarifas
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }}>
              {tabCostos === 'simulador' ? (
                <View>
                  <View style={{ backgroundColor: 'rgba(59, 130, 246, 0.08)', borderColor: 'rgba(59, 130, 246, 0.3)', borderWidth: 1, padding: 15, borderRadius: 14, marginBottom: 16 }}>
                    <Text style={{ color: '#ffffff', fontWeight: 'bold', marginBottom: 12, fontSize: 15 }}>
                      Calcular costo estimado de viaje
                    </Text>
                    
                    <View style={{ zIndex: 30, marginBottom: 10 }}>
                      <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '600', marginBottom: 4 }}>Punto de partida (simulación):</Text>
                      <GooglePlacesAutocomplete
                        ListFooterComponent={<OpenStreetMapAttribution />}
                        placeholder="Origen de simulación"
                        fetchDetails={true}
                        enablePoweredByContainer={false}
                        debounce={300}
                        onPress={(data, details = null) => {
                          setCoordsOrigenSim({ lat: details.geometry.location.lat, lng: details.geometry.location.lng });
                        }}
                        requestUrl={placesRequest}
                        query={{ language: 'es', components: 'country:ar', location: CASILDA_LOCATION, radius: CASILDA_RADIUS, strictbounds: true }}
                        styles={{...googlePlacesStyles, textInput: {...googlePlacesStyles.textInput, height: 42}}}
                      />
                    </View>

                    <View style={{ zIndex: 20, marginBottom: 10 }}>
                      <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '600', marginBottom: 4 }}>Destino (simulación):</Text>
                      <GooglePlacesAutocomplete
                        ListFooterComponent={<OpenStreetMapAttribution />}
                        placeholder="Destino de simulación"
                        fetchDetails={true}
                        enablePoweredByContainer={false}
                        debounce={300}
                        onPress={(data, details = null) => {
                          setCoordsDestinoSim({ lat: details.geometry.location.lat, lng: details.geometry.location.lng });
                        }}
                        requestUrl={placesRequest}
                        query={{ language: 'es', components: 'country:ar', location: CASILDA_LOCATION, radius: CASILDA_RADIUS, strictbounds: true }}
                        styles={{...googlePlacesStyles, textInput: {...googlePlacesStyles.textInput, height: 42}}}
                      />
                    </View>
                    
                    {(!coordsOrigenSim && !coordsOrigen) || (!coordsDestinoSim && !coordsDestino) ? (
                      <Text style={{ color: '#94a3b8', fontSize: 13, marginTop: 5, fontStyle: 'italic', textAlign: 'center' }}>
                        Ingresa un origen y un destino arriba para ver el cálculo.
                      </Text>
                    ) : (
                      <View style={{ marginTop: 10, backgroundColor: 'rgba(255,255,255,0.03)', padding: 12, borderRadius: 10 }}>
                        <Text style={{ color: '#f8fafc', fontSize: 13, marginBottom: 8 }}>
                          Distancia calculada: {simulation?.ruta ? (simulation.ruta.distanceMeters / 1000).toFixed(1) + ' km' : 'Ruta no disponible'}
                        </Text>
                        <TextInput 
                          style={[styles.input, { backgroundColor: '#fff', color: '#000', marginBottom: 10, height: 40, borderRadius: 8, paddingHorizontal: 10 }]} 
                          placeholder="Minutos de espera estimados (opcional)" 
                          keyboardType="numeric" 
                          value={minutosEsperaSimulados} 
                          onChangeText={setMinutosEsperaSimulados} 
                        />
                        <View style={{ alignItems: 'center', marginVertical: 6 }}>
                          <Text style={{ color: '#10b981', fontWeight: '800', fontSize: 24 }}>
                            {simulation?.estimacion ? '$' + simulation.estimacion.amount : 'Sin estimación'}
                          </Text>
                          <Text style={{ color: '#94a3b8', fontSize: 12, marginTop: 2 }}>Costo estimado total</Text>
                        </View>
                        <Text style={{ color: 'gray', fontSize: 11, textAlign: 'center', marginTop: 4 }}>*Tarifa de referencia. Puede variar según el recorrido y horario real.</Text>
                      </View>
                    )}
                  </View>

                  {destinosFijos && destinosFijos.length > 0 && (
                    <View style={{ marginTop: 10 }}>
                      <Text style={{ color: '#ffffff', marginBottom: 10, fontWeight: 'bold', fontSize: 14 }}>
                        Destinos Fijos / Larga Distancia:
                      </Text>
                      {destinosFijos.map((destino) => (
                        <TouchableOpacity 
                          key={destino.id} 
                          style={{ 
                            padding: 14, 
                            backgroundColor: 'rgba(255,255,255,0.03)',
                            borderRadius: 10,
                            marginBottom: 8,
                            flexDirection: 'row', 
                            justifyContent: 'space-between', 
                            alignItems: 'center',
                            borderWidth: 1,
                            borderColor: theme.border,
                          }}
                          onPress={() => {
                            setModalCostos(false);
                            pedirLargaDistancia(destino);
                          }}
                        >
                          <Text style={{ color: '#ffffff', fontSize: 15, fontWeight: '600' }}>{destino.nombre_destino || destino.nombre}</Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={{ color: '#10b981', fontWeight: 'bold', fontSize: 16 }}>${destino.precio_fijo || destino.precio}</Text>
                            <Text style={{ color: '#3b82f6', fontSize: 12 }}>Pedir ➔</Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
              ) : (
                <View>
                  {tarifas ? (
                    <View style={{ gap: 14 }}>
                      <View style={{ backgroundColor: 'rgba(255,255,255,0.03)', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: theme.border }}>
                        <Text style={{ color: '#38bdf8', fontWeight: 'bold', fontSize: 15, marginBottom: 6 }}>☀️ Tarifa Diurna (6:00 a 22:00)</Text>
                        <Text style={{ color: '#f8fafc', fontSize: 14 }}>• Bajada de bandera: <Text style={{ fontWeight: 'bold', color: '#ffffff' }}>${tarifas.bajada_bandera_diurna}</Text></Text>
                        <Text style={{ color: '#f8fafc', fontSize: 14 }}>• Cada 100 metros: <Text style={{ fontWeight: 'bold', color: '#ffffff' }}>${tarifas.precio_100m_diurna}</Text></Text>
                      </View>
                      
                      <View style={{ backgroundColor: 'rgba(255,255,255,0.03)', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: theme.border }}>
                        <Text style={{ color: '#a855f7', fontWeight: 'bold', fontSize: 15, marginBottom: 6 }}>🌙 Tarifa Nocturna y Feriados (22:00 a 6:00)</Text>
                        <Text style={{ color: '#f8fafc', fontSize: 14 }}>• Bajada de bandera: <Text style={{ fontWeight: 'bold', color: '#ffffff' }}>${tarifas.bajada_bandera_nocturna}</Text></Text>
                        <Text style={{ color: '#f8fafc', fontSize: 14 }}>• Cada 100 metros: <Text style={{ fontWeight: 'bold', color: '#ffffff' }}>${tarifas.precio_100m_nocturna}</Text></Text>
                      </View>
                      
                      <View style={{ backgroundColor: 'rgba(16, 185, 129, 0.08)', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#10b981' }}>
                        <Text style={{ color: '#10b981', fontWeight: 'bold', fontSize: 15, marginBottom: 6 }}>👴 Jubilados y Pensionados (Tarifa Social)</Text>
                        <Text style={{ color: '#f8fafc', fontSize: 14 }}>• Bajada de bandera: <Text style={{ fontWeight: 'bold', color: '#ffffff' }}>${tarifas.bajada_bandera_jubilados}</Text></Text>
                        <Text style={{ color: '#f8fafc', fontSize: 14 }}>• Cada 100 metros: <Text style={{ fontWeight: 'bold', color: '#ffffff' }}>${tarifas.precio_100m_jubilados}</Text></Text>
                      </View>
                      
                      <View style={{ backgroundColor: 'rgba(255,255,255,0.03)', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: theme.border }}>
                        <Text style={{ color: '#f59e0b', fontWeight: 'bold', fontSize: 15, marginBottom: 6 }}>⏱️ Adicionales</Text>
                        <Text style={{ color: '#f8fafc', fontSize: 14 }}>• Hora de Espera: <Text style={{ fontWeight: 'bold', color: '#ffffff' }}>${tarifas.precio_espera_hora}</Text> (fraccionada cada 10 min)</Text>
                        <Text style={{ color: '#f8fafc', fontSize: 14 }}>• Km extra fuera de la ciudad: <Text style={{ fontWeight: 'bold', color: '#ffffff' }}>${tarifas.precio_km_extra || 1100}</Text></Text>
                      </View>
                    </View>
                  ) : (
                    <ActivityIndicator size="large" color="#3b82f6" />
                  )}
                </View>
              )}
            </ScrollView>

            <TouchableOpacity 
              style={[styles.button, { backgroundColor: '#334155', marginTop: 16 }]} 
              onPress={() => setModalCostos(false)}
            >
              <Text style={styles.buttonText}>Cerrar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Payment Modal */}
      <Modal visible={!!paymentData} transparent={true} animationType="slide">
        <View style={{flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.8)'}}>
          <View style={{margin: 20, backgroundColor: theme.cardBg, borderRadius: 12, padding: 20, alignItems: 'center'}}>
            <Text style={{fontSize: 22, fontWeight: 'bold', color: '#ffffff', marginBottom: 10}}>Viaje Finalizado</Text>
            <Text style={{fontSize: 18, color: '#f8fafc', marginBottom: 20}}>Monto a pagar: <Text style={{fontWeight: 'bold', color: '#10b981'}}>${paymentData?.monto}</Text></Text>
            
            <Text style={{fontSize: 16, color: '#f8fafc', marginBottom: 15, textAlign: 'center'}}>Por favor, selecciona tu método de pago:</Text>
            
            <View style={{width: '100%', marginBottom: 20}}>
              <View style={{backgroundColor: '#1f2937', padding: 15, borderRadius: 8, marginBottom: 10}}>
                <Text style={{color: '#9ca3af', fontSize: 14, marginBottom: 5}}>Opción 1: Transferencia</Text>
                <Text style={{color: '#fff', fontSize: 16, fontWeight: 'bold', marginBottom: 10}}>Alias / CBU: {paymentData?.datos_pago}</Text>
                <TouchableOpacity 
                  style={{backgroundColor: '#3b82f6', padding: 12, borderRadius: 6, alignItems: 'center'}}
                  onPress={() => handlePayment('transferencia')}
                >
                  <Text style={{color: '#fff', fontWeight: 'bold', fontSize: 16}}>Ya transferí</Text>
                </TouchableOpacity>
              </View>

              <View style={{backgroundColor: '#1f2937', padding: 15, borderRadius: 8}}>
                <Text style={{color: '#9ca3af', fontSize: 14, marginBottom: 5}}>Opción 2: Efectivo</Text>
                <TouchableOpacity 
                  style={{backgroundColor: '#10b981', padding: 12, borderRadius: 6, alignItems: 'center'}}
                  onPress={() => handlePayment('efectivo')}
                >
                  <Text style={{color: '#fff', fontWeight: 'bold', fontSize: 16}}>Pago en Efectivo</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Historial Modal */}
      <Modal visible={modalHistorial} transparent={true} animationType="slide">
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center' }}>
          <View style={{ width: '90%', maxWidth: 500, backgroundColor: theme.cardBg, borderRadius: 20, padding: 25, maxHeight: '90%' }}>
            <Text style={[styles.title, { color: '#ffffff', textAlign: 'center', marginBottom: 15 }]}>Mi Historial de Viajes</Text>
            
            {loadingHistorial ? (
              <ActivityIndicator size="large" color={theme.accent} />
            ) : (
              <ScrollView style={{ maxHeight: 400 }}>
                {errorHistorial ? <Text style={{ color: "#fecaca" }}>No se pudo cargar el historial.</Text> : historialViajes.length === 0 ? (
                  <Text style={{ color: '#94a3b8', textAlign: 'center', marginTop: 20 }}>No tienes viajes registrados aún.</Text>
                ) : (
                  historialViajes.map(viaje => (
                    <View key={viaje.id} style={{ padding: 15, borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: 10 }}>
                      <Text style={{ color: '#ffffff', fontWeight: 'bold' }}>{new Date(viaje.fecha || viaje.hora_fin).toLocaleString()}</Text>
                      <Text style={{ color: "#cbd5e1" }}>{viaje.estado === "cancelado" ? "Cancelado" : "Finalizado"}</Text>
                      <Text style={{ color: "#cbd5e1" }}>{[viaje.origen_direccion, viaje.destino_direccion].filter(Boolean).join(" → ")}</Text>
                      <Text style={{ color: '#f8fafc', marginTop: 5 }}>Chofer: {viaje.chofer_nombre} {viaje.chofer_apellido}</Text>
                      <Text style={{ color: '#cbd5e1' }}>Vehículo: {viaje.vehiculo_modelo} - {viaje.vehiculo_patente}</Text>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
                        <Text style={{ color: '#cbd5e1' }}>Monto:</Text>
                        <Text style={{ color: '#10b981', fontWeight: 'bold' }}>{viaje.estado === "finalizado" && viaje.monto_calculado != null ? "$" + viaje.monto_calculado : "—"}</Text>
                      </View>
                    </View>
                  ))
                )}
              </ScrollView>
            )}

            <TouchableOpacity 
              style={[styles.button, { backgroundColor: '#ef4444', marginTop: 20 }]} 
              onPress={() => setModalHistorial(false)}
            >
              <Text style={styles.buttonText}>Cerrar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal de Calificación con 5 Estrellas */}
      <Modal visible={modalCalificacion} transparent={true} animationType="fade">
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.82)', justifyContent: 'center', alignItems: 'center', padding: 16 }}>
          <View style={{
            width: '100%',
            maxWidth: 460,
            backgroundColor: 'rgba(15, 23, 42, 0.96)',
            borderRadius: 24,
            padding: 24,
            borderWidth: 1.5,
            borderColor: 'rgba(16, 185, 129, 0.45)',
            shadowColor: '#10b981',
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: 0.35,
            shadowRadius: 20,
            elevation: 15,
            maxHeight: '92%'
          }}>
            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Encabezado */}
              <View style={{ alignItems: 'center', marginBottom: 16 }}>
                <Image 
                  source={require('../../assets/logo-alberdi.png')} 
                  style={{ width: 44, height: 44, borderRadius: 22, marginBottom: 8 }} 
                  resizeMode="cover"
                />
                <Text style={{ color: '#f8fafc', fontSize: 20, fontWeight: '900', textAlign: 'center', letterSpacing: -0.3 }}>
                  ¿Cómo estuvo tu viaje?
                </Text>
                <Text style={{ color: '#94a3b8', fontSize: 13, textAlign: 'center', marginTop: 3 }}>
                  Tu evaluación ayuda a mantener la calidad de Radio Taxis Alberdi
                </Text>
              </View>

              {/* Ficha del Chofer */}
              {tripToRate?.chofer && (
                <View style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.04)',
                  borderColor: 'rgba(255, 255, 255, 0.08)',
                  borderWidth: 1,
                  borderRadius: 16,
                  padding: 14,
                  alignItems: 'center',
                  marginBottom: 16
                }}>
                  {tripToRate.chofer.foto_url ? (
                    <Image 
                      source={{ uri: tripToRate.chofer.foto_url }} 
                      style={{ width: 56, height: 56, borderRadius: 28, borderWidth: 2, borderColor: '#10b981', marginBottom: 8 }}
                    />
                  ) : (
                    <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(16, 185, 129, 0.2)', borderWidth: 2, borderColor: '#10b981', alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
                      <Text style={{ fontSize: 24 }}>🚖</Text>
                    </View>
                  )}
                  <Text style={{ color: '#f8fafc', fontSize: 16, fontWeight: '800' }}>
                    {tripToRate.chofer.nombre} {tripToRate.chofer.apellido}
                  </Text>
                  <Text style={{ color: '#10b981', fontSize: 13, fontWeight: '700', marginTop: 2 }}>
                    Móvil #{tripToRate.chofer.numero_movil || 'S/N'} • {tripToRate.chofer.vehiculo_modelo || 'Taxi Alberdi'}
                  </Text>
                  {tripToRate.chofer.vehiculo_patente && (
                    <Text style={{ color: '#64748b', fontSize: 11, marginTop: 1 }}>
                      Patente: {tripToRate.chofer.vehiculo_patente}
                    </Text>
                  )}
                </View>
              )}

              {/* Selector interactivo de 5 estrellas */}
              <View style={{ alignItems: 'center', marginVertical: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <TouchableOpacity 
                      key={star} 
                      onPress={() => setEstrellas(star)}
                      style={{ padding: 4 }}
                    >
                      <Text style={{ 
                        fontSize: 40, 
                        color: star <= estrellas ? '#fbbf24' : 'rgba(255, 255, 255, 0.18)',
                        textShadowColor: star <= estrellas ? 'rgba(251, 191, 36, 0.65)' : 'transparent',
                        textShadowOffset: { width: 0, height: 0 },
                        textShadowRadius: 10
                      }}>
                        ★
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Descriptor del nivel de estrellas */}
                <View style={{ marginTop: 8, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, backgroundColor: 'rgba(251, 191, 36, 0.12)', borderWidth: 1, borderColor: 'rgba(251, 191, 36, 0.3)' }}>
                  <Text style={{ color: '#fbbf24', fontSize: 13, fontWeight: '800', textAlign: 'center' }}>
                    {estrellas === 5 && '¡Excelente servicio! ⭐⭐⭐⭐⭐'}
                    {estrellas === 4 && 'Muy buen viaje ⭐⭐⭐⭐'}
                    {estrellas === 3 && 'Buen servicio ⭐⭐⭐'}
                    {estrellas === 2 && 'Regular ⭐⭐'}
                    {estrellas === 1 && 'Mala experiencia ⭐'}
                  </Text>
                </View>
              </View>

              {/* Etiquetas rápidas destacadas */}
              <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '700', marginTop: 16, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                ¿Qué te gustó del servicio? (Opcional)
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                {ETIQUETAS_CALIFICACION.map((tag) => {
                  const selected = etiquetasSeleccionadas.includes(tag);
                  return (
                    <TouchableOpacity
                      key={tag}
                      onPress={() => {
                        if (selected) {
                          setEtiquetasSeleccionadas(etiquetasSeleccionadas.filter(t => t !== tag));
                        } else {
                          setEtiquetasSeleccionadas([...etiquetasSeleccionadas, tag]);
                        }
                      }}
                      style={{
                        paddingVertical: 7,
                        paddingHorizontal: 12,
                        borderRadius: 20,
                        backgroundColor: selected ? 'rgba(16, 185, 129, 0.22)' : 'rgba(255, 255, 255, 0.04)',
                        borderWidth: 1,
                        borderColor: selected ? '#10b981' : 'rgba(255, 255, 255, 0.1)'
                      }}
                    >
                      <Text style={{ color: selected ? '#34d399' : '#cbd5e1', fontSize: 12, fontWeight: selected ? '700' : '500' }}>
                        {tag}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Comentario opcional */}
              <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '700', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                Comentario adicional
              </Text>
              <TextInput
                placeholder="Escribe tu opinión o sugerencia aquí (opcional)..."
                placeholderTextColor="#64748b"
                value={comentarioCalificacion}
                onChangeText={setComentarioCalificacion}
                multiline={true}
                numberOfLines={3}
                style={{
                  backgroundColor: 'rgba(15, 23, 42, 0.85)',
                  borderWidth: 1,
                  borderColor: 'rgba(255, 255, 255, 0.12)',
                  borderRadius: 14,
                  padding: 12,
                  color: '#f8fafc',
                  fontSize: 13,
                  minHeight: 65,
                  textAlignVertical: 'top',
                  marginBottom: 18
                }}
              />

              {/* Botones de acción */}
              <TouchableOpacity
                style={{
                  backgroundColor: '#10b981',
                  borderRadius: 14,
                  paddingVertical: 14,
                  alignItems: 'center',
                  marginBottom: 10,
                  shadowColor: '#10b981',
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.45,
                  shadowRadius: 10,
                  elevation: 6
                }}
                onPress={enviarCalificacion}
                disabled={enviandoCalificacion}
              >
                {enviandoCalificacion ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15, letterSpacing: 0.5 }}>
                    ⭐ Enviar Calificación
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={{
                  backgroundColor: 'transparent',
                  paddingVertical: 10,
                  alignItems: 'center'
                }}
                onPress={() => {
                  setModalCalificacion(false);
                  setChoferAsignado(null);
                  setTripToRate(null);
                }}
              >
                <Text style={{ color: '#94a3b8', fontSize: 13, fontWeight: '600' }}>
                  Omitir por ahora
                </Text>
              </TouchableOpacity>
            </ScrollView>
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
  placeholder: '#94a3b8',
  accent: '#10b981', // Verde Esmeralda Neón Oficial
};

const lightTheme = {
  bg: '#0b1320',
  cardBg: 'rgba(15, 23, 42, 0.94)',
  border: 'rgba(255, 255, 255, 0.08)',
  text: '#f8fafc',
  placeholder: '#94a3b8',
  accent: '#10b981',
};

const googlePlacesStyles = {
  container: {
    flex: 0,
  },
  textInputContainer: {
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    borderBottomWidth: 0,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  textInput: {
    marginLeft: 0,
    marginRight: 0,
    height: 46,
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '600',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 14,
  },
  predefinedPlacesDescription: {
    color: '#38bdf8',
  },
  listView: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    marginTop: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    elevation: 8,
    zIndex: 9999,
    maxHeight: 220,
  },
  row: {
    backgroundColor: '#1e293b',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  description: {
    color: '#f8fafc',
    fontSize: 13,
  },
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    width: '100%',
    height: '100%',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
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
    paddingTop: 12,
    paddingBottom: 48,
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
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 20,
    letterSpacing: -0.5,
  },
  statusCard: {
    marginVertical: 8,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    borderWidth: 1.5,
    borderColor: '#10b981',
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 10,
    maxWidth: 440,
    width: '92%',
  },
  statusText: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  button: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  buttonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 15,
    marginBottom: 10,
    fontSize: 15,
  },
  estimateContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 5,
    marginBottom: 10,
  },
  estimateText: {
    fontSize: 15,
    fontWeight: '600',
  },
  estimatePrice: {
    fontSize: 16,
    fontWeight: 'bold',
  }
});
