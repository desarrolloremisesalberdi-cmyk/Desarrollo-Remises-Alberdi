import { AuthError, AuthForm, PasswordInput } from '../AuthForm';
import { keepSession, restoreSession } from '../session';
import { API_URL } from '../config';
import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, Platform, Switch, Image, ActivityIndicator, Keyboard } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';


async function obtenerUbicacionRealAlLoguear() {
  const fallbackCasilda = { latitude: -33.044167, longitude: -61.168056 };
  try {
    if (Platform.OS === 'web') {
      if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        return await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
            () => resolve(fallbackCasilda),
            { enableHighAccuracy: true, maximumAge: 0, timeout: 6000 }
          );
        });
      }
      return fallbackCasilda;
    }

    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return fallbackCasilda;

    try {
      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      if (current?.coords) {
        return {
          latitude: current.coords.latitude,
          longitude: current.coords.longitude,
        };
      }
    } catch (e) {
      const last = await Location.getLastKnownPositionAsync();
      if (last?.coords) {
        return {
          latitude: last.coords.latitude,
          longitude: last.coords.longitude,
        };
      }
    }
  } catch (err) {
    console.log('No se pudo obtener GPS previo al login:', err);
  }
  return fallbackCasilda;
}

export default function LoginScreen({ navigation }) {
  const [errorMessage, setErrorMessage] = useState('');
  const [dni, setDni] = useState('');
  const [clave, setClave] = useState('');
  const [recordar, setRecordar] = useState(false);
  const [cargandoLogin, setCargandoLogin] = useState(false);
  const [comprobandoSesion, setComprobandoSesion] = useState(true);

  const isDarkMode = true; // Siempre oscuro
  const theme = isDarkMode ? darkTheme : lightTheme;

  useEffect(() => {
    const initAuth = async () => {
      try {
        await AsyncStorage.removeItem('chofer_clave');
        if (Platform.OS === 'web') {
          localStorage.removeItem('chofer_clave');
          localStorage.removeItem('chofer_user');
        }
        const profile = await restoreSession();
        if (profile) {
          navigation.replace('Main', { chofer: profile });
          return;
        }
        const savedDni = await AsyncStorage.getItem('chofer_dni');
        if (savedDni) {
          setDni(savedDni);
          setRecordar(true);
        }
      } catch (e) {
        // Ignorar
      } finally {
        setComprobandoSesion(false);
      }
    };
    initAuth();
  }, []);

  const handleLogin = async () => {
    Keyboard.dismiss();
    setErrorMessage('');
    if (!dni || !clave) {
      setErrorMessage('Por favor ingresá tu DNI y Clave');
      return;
    }

    setCargandoLogin(true);
    try {
      // 1. Obtener coordenadas GPS reales del teléfono antes de registrar la sesión en el mapa
      const gpsCoords = await obtenerUbicacionRealAlLoguear();

      const response = await fetch(`${API_URL}/api/choferes/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dni: dni.trim(),
          clave,
          lat: gpsCoords ? gpsCoords.latitude : undefined,
          lng: gpsCoords ? gpsCoords.longitude : undefined,
        })
      });
      const data = await response.json();
      
      if (data.success && data.session?.token) {
        await keepSession(data.session);
        const choferConGps = {
          ...data.chofer,
          lat: gpsCoords ? gpsCoords.latitude : data.chofer.lat,
          lng: gpsCoords ? gpsCoords.longitude : data.chofer.lng,
        };

        // Guardar sesión activa persistente del chofer (para que llamadas u otras apps no cierren la sesión)

        if (recordar) {
          await AsyncStorage.setItem('chofer_dni', dni.trim());
        } else {
          await AsyncStorage.removeItem('chofer_dni');
          await AsyncStorage.removeItem('chofer_clave');
        }

        navigation.replace('Main', {
          chofer: choferConGps,
          initialLocation: gpsCoords || null,
        });
      } else {
        if (data.error === 'suspended') {
          setErrorMessage('Usuario bloqueado. Comuniquese con el operador.');
        } else {
          setErrorMessage(data.error || 'Error al iniciar sesión');
        }
      }
    } catch (error) {
      setErrorMessage('Error al conectar con el servidor');
    } finally {
      setCargandoLogin(false);
    }
  };

  if (comprobandoSesion) {
    return (
      <View style={{ flex: 1, backgroundColor: '#0b1320', justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#10b981" />
      </View>
    );
  }

  return (
    <AuthForm backgroundColor={theme.bg} contentStyle={styles.container}>
      <View style={{ alignItems: 'center', marginBottom: 24 }}>
        <Image 
          source={require('../../assets/logo-alberdi.png')} 
          style={{ width: 96, height: 96, borderRadius: 48, marginBottom: 14, borderWidth: 2, borderColor: '#10b981' }} 
          resizeMode="cover"
        />
        <Text style={[styles.title, { color: theme.text, marginBottom: 4 }]}>Taxis Alberdi</Text>
        <View style={{ backgroundColor: 'rgba(16, 185, 129, 0.15)', borderColor: 'rgba(16, 185, 129, 0.4)', borderWidth: 1, paddingVertical: 4, paddingHorizontal: 12, borderRadius: 12 }}>
          <Text style={{ color: '#10b981', fontWeight: '800', fontSize: 12, letterSpacing: 0.8 }}>
            PORTAL DEL CHOFER
          </Text>
        </View>
      </View>
      
      <View style={{ backgroundColor: theme.cardBg, borderRadius: 20, padding: 22, borderWidth: 1, borderColor: theme.border }}>
        <Text style={[styles.subtitle, { color: theme.text }]}>Iniciar Turno</Text>
        <TextInput 
          style={[styles.input, { backgroundColor: 'rgba(15, 23, 42, 0.8)', borderColor: theme.border, color: theme.text }]} 
          placeholder="DNI" 
          placeholderTextColor={theme.placeholder}
          keyboardType="numeric" 
          value={dni}
          onChangeText={setDni}
        />
        <PasswordInput 
          style={[styles.input, { backgroundColor: 'rgba(15, 23, 42, 0.8)', borderColor: theme.border, color: theme.text }]} 
          placeholder="Clave (Asignada por Operador)" 
          placeholderTextColor={theme.placeholder}
          iconColor={theme.placeholder} 
          value={clave}
          onChangeText={setClave}
        />
        
        <View style={styles.switchContainer}>
          <Text style={[styles.switchLabel, { color: theme.text }]}>Recordar mis datos</Text>
          <Switch
            value={recordar}
            onValueChange={setRecordar}
            trackColor={{ false: '#334155', true: '#10b981' }}
            thumbColor={recordar ? '#fff' : '#94a3b8'}
          />
        </View>

        <AuthError message={errorMessage} />

        <TouchableOpacity accessibilityRole="button" 
          style={[styles.button, { backgroundColor: '#10b981', opacity: cargandoLogin ? 0.8 : 1 }]}
          onPress={handleLogin}
          disabled={cargandoLogin}
        >
          {cargandoLogin ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ActivityIndicator color="#fff" size="small" />
              <Text style={styles.buttonText}>Obteniendo GPS e Iniciando...</Text>
            </View>
          ) : (
            <Text style={styles.buttonText}>⚡ Entrar a Trabajar</Text>
          )}
        </TouchableOpacity>
        <Text style={styles.passwordHelp}>Para obtener, recuperar o cambiar tu clave, comunicate con el operador.</Text>
      </View>
    </AuthForm>
  );
}

const darkTheme = {
  bg: '#0b1320',
  cardBg: 'rgba(15, 23, 42, 0.94)',
  border: 'rgba(255, 255, 255, 0.08)',
  text: '#f8fafc',
  placeholder: '#64748b',
  accent: '#10b981', // Verde Esmeralda Neón Oficial
};

const lightTheme = {
  bg: '#0b1320',
  cardBg: 'rgba(15, 23, 42, 0.94)',
  border: 'rgba(255, 255, 255, 0.08)',
  text: '#f8fafc',
  placeholder: '#64748b',
  accent: '#10b981',
};

const styles = StyleSheet.create({
  container: {
    padding: 24,
    flexGrow: 1,
    justifyContent: 'center',
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 16,
  },
  input: {
    height: 50,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    marginBottom: 14,
    fontSize: 15,
  },
  button: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 10,
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 5,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  passwordHelp: { color: '#94a3b8', fontSize: 13, textAlign: 'center', marginTop: 16 },
  switchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 10,
    paddingHorizontal: 2,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '600',
  }
});
