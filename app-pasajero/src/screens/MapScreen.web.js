import { notify, confirmAction } from '../feedback';
import OpenStreetMapAttribution from '../OpenStreetMapAttribution';
import AdvertisementBanner from '../AdvertisementBanner';
import { RoutePreview } from '../RoutePreview';
import { useTripQuote } from '../use-trip-quote';
import { useActiveTrip } from '../use-active-trip';
import { attachSessionSocket, apiFetch, onSessionLost, sessionToken, sessionHeaders } from '../session';
import { shareTrackingMessage } from '../shared-tracking';
import { API_URL, GOOGLE_MAPS_API_KEY } from '../config';
import React, { useState, useRef, useEffect } from 'react';
import { View, StyleSheet, Text, TouchableOpacity, useColorScheme, TextInput, ActivityIndicator, Modal, ScrollView, Image } from 'react-native-web';
import { GooglePlacesAutocomplete } from 'react-native-google-places-autocomplete';
import { io } from 'socket.io-client';

const socket = attachSessionSocket(io(API_URL, { autoConnect: false, auth: callback => callback({ token: sessionToken() }) }));

const CASILDA_LOCATION = '-33.044167,-61.168056';
const CASILDA_RADIUS = 12000;
const receiptFormat = /^(image\/(jpeg|png|webp))$/;
const receiptLimit = 5 * 1024 * 1024;

export default function MapScreen({ route, navigation }) {
  const [panelOculto, setPanelOculto] = useState(false);
  const [solicitando, setSolicitando] = useState(false);
  const [estadoViaje, setEstadoViaje] = useState(null);
  const [choferAsignado, setChoferAsignado] = useState(null);
  const assignedDriver = React.useRef(null);
  assignedDriver.current = choferAsignado;
  const [viajeId, setViajeId] = useState(null);
  const [mensajeEspera, setMensajeEspera] = useState(null);
  const [paymentData, setPaymentData] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('efectivo');
  const [receipt, setReceipt] = useState(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState('');
  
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
  const currentTrip = React.useRef({ id: null, phase: 0 });
  function applyTripEvent(data, phase) {
    const id = data.viaje_id || data.viaje?.id;
    const current = currentTrip.current;
    if (!id || String(data.pasajero_id) !== String(user.id) || String(id) !== String(current.id) ||
        phase <= current.phase || (current.routeCleared && phase < 4)) return false;
    currentTrip.current = { ...current, id, phase };
    return true;
  }

  function applyTripEnd(data) {
    if (!applyTripEvent(data, 4)) return false;
    if (!currentTrip.current.routeCleared) clearTripRoute();
    currentTrip.current.routeCleared = true;
    return true;
  }

  const closedTrips = React.useRef(new Set());
  const passengerLocation = React.useRef(null);
  const ratingAfterClose = React.useRef(null);
  const addressRevision = React.useRef({ origen: 0, destino: 0 });
  const [addressInputKey, setAddressInputKey] = useState(0);

  const [origenTexto, setOrigenTexto] = useState('');
  const [destinoTexto, setDestinoTexto] = useState('');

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

  // Recibir el usuario desde el Login (si existe)
  const user = route?.params?.user || { id: null, nombre: 'Invitado' };

  const isDarkMode = true; // Siempre oscuro
  const theme = isDarkMode ? darkTheme : lightTheme;

  useEffect(() => onSessionLost(() => navigation.replace('Login')), [navigation]);
  useEffect(() => {
    socket.connect();
    return () => socket.disconnect();
  }, []);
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
      // Si el viaje aceptado corresponde a este pasajero
      if (applyTripEvent(data, 2)) {
        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
        setChoferEsperado(null);
        if (data.viaje_id || (data.viaje && data.viaje.id)) {
          setViajeId(data.viaje_id || data.viaje.id);
        }
        setEstadoViaje(`¡El chofer ${data.chofer.nombre} ${data.chofer.apellido} está en camino!\nMóvil #${data.chofer.numero_movil} - ${data.chofer.vehiculo_modelo} (Patente: ${data.chofer.vehiculo_patente})`);
        assignedDriver.current = data.chofer;
        setChoferAsignado(data.chofer);
        setReceipt(data.viaje?.metodo_pago === 'transferencia'
          ? { id: data.viaje_id || data.viaje.id, estado: data.viaje.comprobante_estado, alias: data.chofer.datos_pago } : null);
        try {
          const audio = new window.Audio('https://actions.google.com/sounds/v1/alarms/beep_short.ogg');
          audio.play();
        } catch (e) {
          console.log('Audio error:', e);
        }
      }
    });

    listen('ride_started', (data) => {
      if (applyTripEvent(data, 3)) {
        setEstadoViaje(`🚘 ¡En viaje! Que disfrutes tu recorrido.`);
        try {
          const audio = new window.Audio('https://actions.google.com/sounds/v1/alarms/beep_short.ogg');
          audio.play();
        } catch (e) {}
      }
    });

    listen('comprobante_validado', data => {
      if (closedTrips.current.has(String(data.viaje_id)) || String(data.viaje_id) !== String(currentTrip.current.id)) return;
      setReceipt(previous => previous && { ...previous, estado: data.estado });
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
        try {
          const audio = new window.Audio('https://actions.google.com/sounds/v1/alarms/bugle_tune.ogg');
          audio.play();
        } catch (e) {}
      }
    });

    listen('toggle_espera', (data) => {
      if (String(data.pasajero_id) === String(user.id) && data.viaje_id != null &&
          !closedTrips.current.has(String(data.viaje_id)) && String(data.viaje_id) === String(currentTrip.current.id)) {
        if (data.en_espera) {
          setMensajeEspera(`El chofer está en espera... (${data.minutos} min)`);
        } else {
          setMensajeEspera(null);
        }
      }
    });

    listen('ride_driver_timeout', (data) => {
      if (String(data.pasajero_id) === String(user.id) && data.viaje_id != null &&
          !closedTrips.current.has(String(data.viaje_id)) && String(data.viaje_id) === String(currentTrip.current.id)) {
        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
        setEstadoViaje(null);
        setSolicitando(false);
        setChoferEsperado(null);
        notify('warning', `El móvil #${data.numero_movil} no respondió a tiempo. Podés elegir otro chofer.`);
        iniciarPedidoTaxi();
      }
    });

    listen('ride_driver_rejected', (data) => {
      if (String(data.pasajero_id) === String(user.id) && data.viaje_id != null &&
          !closedTrips.current.has(String(data.viaje_id)) && String(data.viaje_id) === String(currentTrip.current.id)) {
        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
        setEstadoViaje(null);
        setSolicitando(false);
        setChoferEsperado(null);
        notify('warning', `El móvil #${data.numero_movil} no está disponible. Podés elegir otro chofer.`);
        iniciarPedidoTaxi();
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
        if (data.cancelado_por !== 'pasajero') {
          notify('warning', '⚠️ El chofer ha cancelado el viaje. Puedes solicitar otro móvil cuando lo desees.');
        }
      }
    });

    return () => {
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      for (const [event, listener] of listeners) socket.off(event, listener);
    };
  }, [user.id]);

  const cancelarViajePasajero = async () => {
    if (!await confirmAction('¿Querés cancelar el pedido actual?', 'Cancelar viaje')) return;
    const trip = currentTrip.current;
    if (trip.id !== viajeId || trip.phase >= 4) return;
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
              gap: 4,
              cursor: 'pointer'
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
              gap: 4,
              cursor: 'pointer'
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
              gap: 3,
              cursor: 'pointer'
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
    setReceipt(null);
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
  const origenRef = React.useRef(null);
  const destinoRef = React.useRef(null);



  const resolverGeocodificacion = async (direccion) => {
    const query = direccion?.trim();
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
        if (Object.hasOwn(data, 'resolved')) return null;
      }
    } catch (error) {
      console.warn('Error resolviendo direcciones:', error);
    }
    return null;
  };

  const obtenerUbicacionActual = () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      notify('warning', 'Tu navegador no cuenta con soporte de geolocalización.');
      return;
    }
    setObteniendoUbicacion(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        const direccionTexto = 'Mi ubicación actual';
        passengerLocation.current = { coords: { lat: latitude, lng: longitude }, label: direccionTexto };
        setCoordsOrigen(passengerLocation.current.coords);
        setUsandoUbicacionActual(true);
        setOrigenTexto(direccionTexto);
        if (origenRef.current) {
          origenRef.current.setAddressText(direccionTexto);
        }
        setObteniendoUbicacion(false);
      },
      (err) => {
        setObteniendoUbicacion(false);
        console.warn('Error GPS:', err);
        notify('error', 'No se pudo acceder a tu ubicación actual. Asegúrate de permitir el GPS en tu navegador o escribe tu dirección manualmente.');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
    );
  };

  const iniciarPedidoTaxi = async () => {
    if (!user.id) {
      notify('warning', 'Iniciá sesión para solicitar un viaje.');
      return;
    }

    let cOrigen = coordsOrigen;
    let cDestino = coordsDestino;

    if (!cOrigen && origenTexto && origenTexto.trim().length > 0) {
      const revision = addressRevision.current.origen;
      const geoOrigen = await resolverGeocodificacion(origenTexto.trim());
      if (revision !== addressRevision.current.origen) return;
      if (geoOrigen) {
        cOrigen = { lat: geoOrigen.lat, lng: geoOrigen.lng };
        setCoordsOrigen(cOrigen);
        setOrigenTexto(geoOrigen.formattedAddress);
        if (origenRef.current) origenRef.current.setAddressText(geoOrigen.formattedAddress);
      }
    }

    if (!cOrigen) {
      notify('warning', 'Por favor indica tu punto de partida (o presiona "📍 Usar mi ubicación actual")');
      return;
    }

    if (!cDestino && destinoTexto && destinoTexto.trim().length > 0) {
      const revision = addressRevision.current.destino;
      const geoDestino = await resolverGeocodificacion(destinoTexto.trim());
      if (revision !== addressRevision.current.destino) return;
      if (geoDestino) {
        cDestino = { lat: geoDestino.lat, lng: geoDestino.lng };
        setCoordsDestino(cDestino);
        setDestinoTexto(geoDestino.formattedAddress);
        if (destinoRef.current) destinoRef.current.setAddressText(geoDestino.formattedAddress);
      } else {
        notify('error', `No pudimos ubicar con exactitud "${destinoTexto}". Por favor selecciona una de las direcciones sugeridas de la lista.`);
        return;
      }
    }

    if (!cDestino) {
      notify('warning', 'Por favor, busca y selecciona tu destino en "¿A dónde vas?"');
      return;
    }
    
    setCargandoChoferes(true);
    setModalSeleccionChofer(true);
    try {
      let listaChoferes = [];

      // 1. Intentar el endpoint de choferes cercanos
      try {
        const res = await apiFetch(`${API_URL}/api/choferes/cercanos?lat=${cOrigen.lat}&lng=${cOrigen.lng}&limit=5`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && Array.isArray(data.choferes) && data.choferes.length > 0) {
            listaChoferes = data.choferes;
          }
        }
      } catch (err) {
        console.log('Endpoint /api/choferes/cercanos no disponible, usando fallback local');
      }

      // 2. Si no devolvió nada (o el backend remoto aún no tiene la ruta), consultar /api/choferes y calcular cercanía
      if (listaChoferes.length === 0) {
        const resAll = await apiFetch(`${API_URL}/api/choferes/cercanos`);
        if (resAll.ok) {
          const dataAll = await resAll.json();
          if (dataAll.success && Array.isArray(dataAll.choferes)) {
            const originLat = cOrigen.lat;
            const originLng = cOrigen.lng;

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

  const confirmarPedidoTaxi = async (choferDestinado = null) => {
    const validQuote = quote?.cotizacion;
    if (!validQuote || Date.parse(validQuote.expiresAt) <= Date.now()) {
      notify('warning', 'Esperá una cotización vigente de la ruta antes de confirmar.');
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
          origen_direccion: origenTexto || '',
          destino_direccion: destinoTexto,
          cotizacion_id: validQuote.id,
          metodo_pago: paymentMethod
        }),
      });
      
      const data = await response.json();
      if (data.success) {
        if (data.viaje?.id && closedTrips.current.has(String(data.viaje.id))) return;
        if (data.viaje && data.viaje.id) {
          if (String(currentTrip.current.id) !== String(data.viaje.id)) {
            ratingAfterClose.current = null;
            currentTrip.current = { id: data.viaje.id, phase: 1 };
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
          setEstadoViaje('¡Viaje solicitado! Esperando a que el chofer más cercano acepte...');
        }
      } else {
        notify('error', 'Error al solicitar viaje');
        setSolicitando(false);
      }
    } catch (error) {
      notify('error', 'Error de conexión con el servidor');
      setSolicitando(false);
    }
  };

  const pedirLargaDistancia = async (destinoFijo) => {
    if (!user.id) {
      notify('warning', 'Iniciá sesión para solicitar un viaje.');
      return;
    }
    setModalLargaDistancia(false);
    if (destinoFijo.lat == null || destinoFijo.lng == null) {
      notify('info', 'Este destino fijo todavía necesita coordenadas verificadas.');
      return;
    }
    setSolicitando(true);
    try {
      const origen = coordsOrigenSim || coordsOrigen;
      const destino = coordsDestinoSim || coordsDestino;
      const response = await apiFetch(`${API_URL}/api/viajes/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          usuario_id: user.id,
          origen_lat: origen ? origen.lat : -33.044167,
          origen_lng: origen ? origen.lng : -61.168056,
          destino_lat: Number(destinoFijo.lat),
          destino_lng: Number(destinoFijo.lng),
          origen_direccion: origenTexto,
          destino_direccion: destinoFijo.nombre_destino || destinoFijo.nombre,
          destino_fijo_id: destinoFijo.id,
          costo_fijo: destinoFijo.precio,
          es_fuera_de_casilda: true,
          metodo_pago: paymentMethod
        }),
      });
      const data = await response.json();
      if (data.success) {
        if (data.viaje?.id && closedTrips.current.has(String(data.viaje.id))) return;
        if (data.viaje && data.viaje.id) {
          if (String(currentTrip.current.id) !== String(data.viaje.id)) {
            ratingAfterClose.current = null;
            currentTrip.current = { id: data.viaje.id, phase: 1 };
          }
          setViajeId(data.viaje.id);
          void refreshTrip();
        }
        setEstadoViaje(`¡Viaje a ${destinoFijo.nombre} solicitado! Esperando a que un chofer acepte...`);
      } else {
        notify('error', 'Error al solicitar viaje de larga distancia');
      }
    } catch (error) {
      notify('error', 'Error de conexión con el servidor');
    } finally {
      setSolicitando(false);
    }
  };

  const refreshTrip = useActiveTrip(socket, ({ viaje, chofer }) => {
    if (!viaje) {
      const current = currentTrip.current;
      if (current.id != null && !current.routeCleared) {
        currentTrip.current = { ...current, routeCleared: true };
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
    const pendiente = viaje.estado === 'solicitado';
    const phase = pendiente ? 1 : viaje.estado === 'en_camino' ? 2 : 3;
    const current = currentTrip.current;
    if (closedTrips.current.has(String(viaje.id))) return;
    if (String(current.id) === String(viaje.id) && (current.routeCleared || phase < current.phase)) return;
    currentTrip.current = { id: viaje.id, phase };
    setTripStage(viaje.estado);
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
      setReceipt(viaje.metodo_pago === 'transferencia'
        ? { id: viaje.id, estado: viaje.comprobante_estado, alias: chofer.datos_pago } : null);
      assignedDriver.current = chofer;
      setChoferAsignado(previous => ({ ...(previous?.id === chofer.id ? previous : {}), ...chofer }));
      setChoferEsperado(null);
    }
    const etapa = pendiente ? 'Esperando confirmación del chofer…'
      : viaje.estado === 'en_camino' ? (viaje.llegada_confirmada_en ? 'Tu chofer llegó al punto de encuentro.' : 'Tu chofer está en camino.') : 'Viaje en curso.';
    setEstadoViaje(etapa + (chofer?.ubicacion_desactualizada ? ' Última ubicación desactualizada.' : ''));
  });

  const compartirViajeWhatsApp = async () => {
    const tab = window.open('about:blank', '_blank');
    if (!tab) return notify('warning', 'Permití abrir WhatsApp en una nueva pestaña.');
    tab.opener = null;
    try {
      const message = await shareTrackingMessage(viajeId);
      tab.location.replace('https://api.whatsapp.com/send?text=' + encodeURIComponent(message));
    } catch (error) {
      tab.close();
      notify('error', 'No se pudo abrir WhatsApp.');
    }
  };

  const uploadReceipt = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !receipt || uploadingReceipt) return;
    if (!receiptFormat.test(file.type) || file.size > receiptLimit) {
      setReceiptError('Elegí una imagen JPG, PNG o WebP de hasta 5 MiB.');
      return;
    }
    const id = receipt.id;
    setUploadingReceipt(true);
    setReceiptError('');
    try {
      const image = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      if (String(id) !== String(currentTrip.current.id)) return;
      const response = await apiFetch(API_URL + '/api/viajes/comprobante', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ viaje_id: id, comprobante_base64: image }),
      });
      if (!response.ok) throw new Error();
      setReceipt(previous => previous === receipt ? { ...previous, estado: 'enviado' } : previous);
    } catch {
      setReceiptError('No se pudo enviar el comprobante. Volvé a intentarlo.');
    } finally {
      setUploadingReceipt(false);
    }
  };
  const paymentSelector = (
    <label style={{ color: '#f8fafc' }}>
      Medio de pago{' '}
      <select value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}>
        <option value="efectivo">Efectivo</option>
        <option value="transferencia">Transferencia</option>
      </select>
    </label>
  );

  const handlePayment = async (metodo) => {
    if (!paymentData) return;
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
        const choferFinal = ratingAfterClose.current?.chofer;
        const vId = paymentData.viaje_id || viajeId;
        const montoFinal = paymentData.monto;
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
          notify('success', 'Viaje Finalizado\nGracias por viajar con Taxis Alberdi.');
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
      notify('success', '⭐ ¡Muchas gracias por tu calificación!\nTu opinión ayuda a mantener la máxima calidad de Taxis Alberdi.');
    } catch (err) {
      console.log('Error enviando calificacion:', err);
      notify('success', '¡Gracias por calificar tu viaje!');
    } finally {
      setEnviandoCalificacion(false);
      setModalCalificacion(false);
      setChoferAsignado(null);
      setTripToRate(null);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <View style={[styles.mapPlaceholder, { backgroundColor: theme.cardBg }]}>
        {routeView?.ruta?.coordinates?.length > 1 ? <RoutePreview coordinates={routeView?.ruta.coordinates} simulated={routeView?.ruta.simulated} /> : (<iframe 
          title="Mapa de Casilda"
          src={GOOGLE_MAPS_API_KEY
            ? `https://www.google.com/maps/embed/v1/view?key=${GOOGLE_MAPS_API_KEY}&center=${coordsOrigen ? `${coordsOrigen.lat},${coordsOrigen.lng}` : '-33.044167,-61.168056'}&zoom=${coordsOrigen ? '16' : '14'}&maptype=roadmap`
            : `https://maps.google.com/maps?q=${coordsOrigen ? `${coordsOrigen.lat},${coordsOrigen.lng}` : '-33.044167,-61.168056'}&z=${coordsOrigen ? '16' : '14'}&output=embed`}
          style={{ width: '100%', height: '100%', border: 0 }}
        />)}
        <TouchableOpacity accessibilityRole="button" onPress={() => {
          const origin = coordsOrigen ? `${coordsOrigen.lat},${coordsOrigen.lng}` : '-33.044167,-61.168056';
          const url = coordsDestino
            ? `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${coordsDestino.lat},${coordsDestino.lng}`
            : `https://www.google.com/maps/search/?api=1&query=${origin}`;
          window.open(url, '_blank', 'noopener,noreferrer');
        }} style={{ position: 'absolute', top: 8, left: 8, zIndex: 20, padding: 10, backgroundColor: '#0b1320', borderRadius: 8 }}>
          <Text style={{ color: '#f8fafc' }}>Abrir mapa</Text>
        </TouchableOpacity>

      </View>

      {panelOculto && (
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: false }}
          onPress={() => setPanelOculto(false)}
          style={[styles.openPanel, { backgroundColor: theme.cardBg, bottom: 12 }]}>
          <Text style={styles.panelButtonText}>Expandir panel</Text>
        </TouchableOpacity>
      )}
      <View style={[styles.bottomCard, { backgroundColor: theme.cardBg, display: panelOculto ? 'none' : 'flex' }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: true }}
          onPress={() => setPanelOculto(true)} style={styles.closePanel}>
          <Text style={styles.panelButtonText}>Ocultar panel</Text>
        </TouchableOpacity>
        <AdvertisementBanner visible={!estadoViaje} />


        {estadoViaje && (
          <View style={[styles.statusCard, { backgroundColor: theme.cardBg, borderColor: theme.border }]}>
            {choferAsignado && choferAsignado.foto_url && (
              <img
                src={choferAsignado.foto_url}
                alt="Chofer"
                style={{ width: 60, height: 60, borderRadius: '50%', alignSelf: 'center', marginBottom: 10, borderWidth: 2, borderColor: theme.accent }}
              />
            )}
            <Text style={[styles.statusText, { color: '#ffffff', lineHeight: 22 }]}>{estadoViaje}</Text>
            {mensajeEspera && (
              <Text style={{ marginTop: 10, color: '#f59e0b', fontWeight: 'bold', textAlign: 'center' }}>
                ⏳ {mensajeEspera}
              </Text>
            )}
            {receipt && String(receipt.id) === String(viajeId) && !estadoViaje.includes('finalizado') && (
              <View style={{ marginTop: 10, gap: 6 }}>
                {receipt.alias && (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Text selectable style={{ color: '#f8fafc' }}>Alias / CBU {receipt.alias}</Text>
                    <button type="button" onClick={() => navigator.clipboard.writeText(receipt.alias)
                      .catch(() => setReceiptError('Seleccioná el alias para copiarlo.'))}>Copiar</button>
                  </View>
                )}
                {['aprobado', 'enviado'].includes(receipt.estado) ? (
                  <Text accessibilityRole="status" style={{ color: '#f8fafc' }}>
                    {receipt.estado === 'aprobado' ? 'Comprobante aprobado' : 'Comprobante en revisión'}
                  </Text>
                ) : (
                  <label style={{ color: '#f8fafc' }}>
                    {receipt.estado === 'rechazado' ? 'Comprobante rechazado. Adjuntá otra imagen.' : 'Adjuntar comprobante'}{' '}
                    <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingReceipt} onChange={uploadReceipt} />
                  </label>
                )}
                {receiptError && <Text accessibilityRole="alert" style={{ color: '#fecaca' }}>{receiptError}</Text>}
              </View>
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
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(37, 211, 102, 0.35)'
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
          <View style={{ marginBottom: 10, zIndex: 10 }}>
            {/* Botón Principal: Usar Mi Ubicación Actual (Dark Glassmorphism) */}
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
                boxShadow: usandoUbicacionActual ? '0 0 16px rgba(16, 185, 129, 0.35)' : 'none',
                cursor: 'pointer'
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

            {/* Contenedor Ejecutivo de Ruta (Origen & Destino conectados) */}
            <View style={{
              backgroundColor: 'rgba(255, 255, 255, 0.03)',
              borderRadius: 16,
              borderWidth: 1,
              borderColor: 'rgba(255, 255, 255, 0.08)',
              padding: 12,
              marginBottom: 14
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
                {/* Conector vertical didáctico */}
                <View style={{ width: 22, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, marginRight: 8 }}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#10b981', boxShadow: '0 0 8px #10b981' }} />
                  <View style={{ flex: 1, width: 2, backgroundColor: 'rgba(255,255,255,0.12)', marginVertical: 4 }} />
                  <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: '#ef4444', boxShadow: '0 0 8px rgba(239, 68, 68, 0.6)' }} />
                </View>

                {/* Inputs de Origen y Destino */}
                <View style={{ flex: 1 }}>
                  <View style={{ zIndex: 20, marginBottom: 10 }}>
                    <GooglePlacesAutocomplete
                      ListFooterComponent={<OpenStreetMapAttribution />}
                      key={`origen-${addressInputKey}`}
                        ref={origenRef}
                      minLength={3}
                      debounce={300}
                      placeholder="¿Dónde te buscamos?"
                      fetchDetails={true}
                      textInputProps={{
                          value: origenTexto,
                        onChangeText: (text) => {
                          if (text === origenTexto) return;
                            addressRevision.current.origen++;
                          setOrigenTexto(text);
                          setCoordsOrigen(null);
                          if (usandoUbicacionActual) setUsandoUbicacionActual(false);
                        },
                        placeholderTextColor: '#64748b'
                      }}
                      onPress={(data, details = null) => {
                        setUsandoUbicacionActual(false);
                        setOrigenTexto(data.description);
                        setCoordsOrigen(details?.geometry?.location && !details.requires_map ? details.geometry.location : null);
                      }}
                      query={{

                        language: 'es',
                        components: 'country:ar',
                        location: CASILDA_LOCATION,
                        radius: CASILDA_RADIUS,
                        strictbounds: true,
                      }}
                      requestUrl={{
                        url: `${API_URL}/api/maps`,
                        useOnPlatform: 'web',
                        headers: sessionHeaders(),
                      }}
                      styles={googlePlacesStyles}
                        enablePoweredByContainer={false}
                    />
                  </View>

                  <View style={{ zIndex: 10 }}>
                    <GooglePlacesAutocomplete
                      ListFooterComponent={<OpenStreetMapAttribution />}
                      key={`destino-${addressInputKey}`}
                        ref={destinoRef}
                      placeholder="¿A dónde vas?"
                      minLength={3}
                      debounce={300}
                      fetchDetails={true}
                      textInputProps={{
                          value: destinoTexto,
                        onChangeText: (text) => {
                          if (text === destinoTexto) return;
                            addressRevision.current.destino++;
                          setDestinoTexto(text);
                          setCoordsDestino(null);
                        },
                        placeholderTextColor: '#64748b'
                      }}
                      onPress={(data, details = null) => {
                        setDestinoTexto(data.description);
                        setCoordsDestino(details?.geometry?.location && !details.requires_map ? details.geometry.location : null);
                      }}
                      query={{

                        language: 'es',
                        components: 'country:ar',
                        location: CASILDA_LOCATION,
                        radius: CASILDA_RADIUS,
                        strictbounds: true,
                      }}
                      requestUrl={{
                        url: `${API_URL}/api/maps`,
                        useOnPlatform: 'web',
                        headers: sessionHeaders(),
                      }}
                      styles={googlePlacesStyles}
                        enablePoweredByContainer={false}
                    />
                  </View>
                </View>
              </View>
            </View>

            {/* Botón Principal: Pedir Taxi Alberdi */}
            <TouchableOpacity 
              style={{
                backgroundColor: '#10b981',
                borderRadius: 16,
                paddingVertical: 16,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                boxShadow: '0 4px 22px rgba(16, 185, 129, 0.45)',
                cursor: 'pointer'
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
          </View>
        )}

        {estadoViaje && (
          <View style={{ gap: 10 }}>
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
      </View>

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
            {paymentSelector}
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
                        <img 
                          src={ch.foto_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(ch.nombre || 'Chofer')}&background=3b82f6&color=fff`} 
                          alt="Chofer" 
                          style={{ width: 48, height: 48, borderRadius: 24, objectFit: 'cover', border: '2px solid #3b82f6' }}
                        />
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 15 }}>
                              {ch.nombre} {ch.apellido}
                            </Text>
                            <View style={{ backgroundColor: '#3b82f6', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                              <Text style={{ color: '#fff', fontSize: 11, fontWeight: 'bold' }}>Móvil #{ch.numero_movil || 'S/N'}</Text>
                            </View>
                          </View>
                          <Text style={{ color: '#94a3b8', fontSize: 12, marginTop: 2 }}>
                            {ch.vehiculo_modelo || 'Taxi'} {ch.vehiculo_color ? `(${ch.vehiculo_color})` : ''} • {ch.vehiculo_patente || ''}
                          </Text>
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
                  cursor: 'pointer'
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
                  cursor: 'pointer'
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
                        onPress={(data, details = null) => {
                          setCoordsOrigenSim({ lat: details.geometry.location.lat, lng: details.geometry.location.lng });
                        }}
                        query={{ language: 'es', components: 'country:ar', location: CASILDA_LOCATION, radius: CASILDA_RADIUS, strictbounds: true }}
                        requestUrl={{ url: `${API_URL}/api/maps`, useOnPlatform: 'web', headers: sessionHeaders() }}
                        styles={{...googlePlacesStyles, textInput: {...googlePlacesStyles.textInput, height: 42}}}
                        enablePoweredByContainer={false}
                      />
                    </View>

                    <View style={{ zIndex: 20, marginBottom: 10 }}>
                      <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '600', marginBottom: 4 }}>Destino (simulación):</Text>
                      <GooglePlacesAutocomplete
                        ListFooterComponent={<OpenStreetMapAttribution />}
                        placeholder="Destino de simulación"
                        fetchDetails={true}
                        onPress={(data, details = null) => {
                          setCoordsDestinoSim({ lat: details.geometry.location.lat, lng: details.geometry.location.lng });
                        }}
                        query={{ language: 'es', components: 'country:ar', location: CASILDA_LOCATION, radius: CASILDA_RADIUS, strictbounds: true }}
                        requestUrl={{ url: `${API_URL}/api/maps`, useOnPlatform: 'web', headers: sessionHeaders() }}
                        styles={{...googlePlacesStyles, textInput: {...googlePlacesStyles.textInput, height: 42}}}
                        enablePoweredByContainer={false}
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
                      {paymentSelector}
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
                            cursor: 'pointer'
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
        <View style={{flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.8)', position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 99999}}>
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
            boxShadow: '0 12px 40px rgba(0,0,0,0.8), 0 0 25px rgba(16, 185, 129, 0.25)',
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
                    <img 
                      src={tripToRate.chofer.foto_url} 
                      alt="Chofer" 
                      style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover', border: '2px solid #10b981', marginBottom: 8 }}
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
                      style={{ padding: 4, cursor: 'pointer' }}
                    >
                      <Text style={{ 
                        fontSize: 40, 
                        color: star <= estrellas ? '#fbbf24' : 'rgba(255, 255, 255, 0.18)',
                        textShadow: star <= estrellas ? '0 0 16px rgba(251, 191, 36, 0.65)' : 'none'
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
                        borderColor: selected ? '#10b981' : 'rgba(255, 255, 255, 0.1)',
                        cursor: 'pointer'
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
                  boxShadow: '0 4px 20px rgba(16, 185, 129, 0.45)',
                  cursor: 'pointer'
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
                  alignItems: 'center',
                  cursor: 'pointer'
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
    boxShadow: '0 10px 25px rgba(0,0,0,0.5)',
    zIndex: 9999,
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
  mapPlaceholder: {
    flex: 1,
    minHeight: 0,
    justifyContent: 'center',
    alignItems: 'center',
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
    boxShadow: '0 8px 30px rgba(0,0,0,0.6), 0 0 15px rgba(16, 185, 129, 0.25)',
    elevation: 10,
    maxWidth: 440,
    width: '92%',
  },
  statusText: {
    fontWeight: '700',
    fontSize: 16,
    textAlign: 'center',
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
    flexShrink: 0,
    maxHeight: '65%',
    overflow: 'auto',
    width: '100%',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1.5,
    borderTopColor: 'rgba(16, 185, 129, 0.45)',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    boxShadow: '0 -10px 40px rgba(0, 0, 0, 0.7)',
    elevation: 15,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 20,
    letterSpacing: -0.5,
  },
  button: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    boxShadow: '0 4px 20px rgba(16, 185, 129, 0.4)',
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
