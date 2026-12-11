import { notify } from '../feedback';
import { AuthError, AuthForm, PasswordInput } from '../AuthForm';
import { API_URL } from '../config';
import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Image, Keyboard } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

const registrationErrors = {
  PASSENGER_EXISTS: 'El DNI o el correo electrónico ya están registrados. Podés iniciar sesión o recuperar tu contraseña.',
  DNI_EXISTS: 'El DNI ya está registrado. Si ya tenés una cuenta, iniciá sesión o recuperá tu contraseña.',
  EMAIL_EXISTS: 'El correo electrónico ya está registrado. Iniciá sesión o recuperá tu contraseña.',
  PHOTO_TOO_LARGE: 'La foto supera los 5 MB. Elegí una imagen más liviana.',
  PHOTO_INVALID: 'No pudimos leer la foto del DNI. Elegí otra imagen JPG, PNG o WebP.',
  INVALID_FIELDS: 'Revisá los datos del formulario e intentá de nuevo.',
  REGISTRATION_UNAVAILABLE: 'El servidor no pudo crear la cuenta. Intentá de nuevo en unos minutos.',
};

export default function RegisterScreen({ navigation }) {
  const [errorMessage, setErrorMessage] = useState('');
  const [form, setForm] = useState({
    nombre: '', apellido: '', dni: '', telefono: '', email: '', clave: '', repetirClave: ''
  });
  const [fotoBase64, setFotoBase64] = useState(null);
  const [fotoUri, setFotoUri] = useState(null);
  const [loading, setLoading] = useState(false);

  const isDarkMode = true; // Siempre oscuro
  const theme = isDarkMode ? darkTheme : lightTheme;

  const handlePickImage = async () => {
    setErrorMessage('');
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        setErrorMessage('Permití el acceso a tus fotos para adjuntar el frente del DNI.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.5,
        base64: true,
      });

      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset?.base64 || asset.base64.length > Math.ceil(5 * 1024 * 1024 / 3) * 4) {
        setFotoUri(null);
        setFotoBase64(null);
        setErrorMessage(asset?.base64 ? registrationErrors.PHOTO_TOO_LARGE : registrationErrors.PHOTO_INVALID);
        return;
      }
      setFotoUri(asset.uri);
      setFotoBase64(`data:image/jpeg;base64,${asset.base64}`);
    } catch {
      setErrorMessage('No pudimos abrir tus fotos. Volvé a intentar o elegí otra imagen.');
    }
  };

  const handleRegister = async () => {
    Keyboard.dismiss();
    setErrorMessage('');
    const nombre = form.nombre.trim();
    const apellido = form.apellido.trim();
    const dni = form.dni.trim();
    const telefono = form.telefono.trim();
    const email = form.email.trim();
    if (!nombre || !apellido || !dni || !telefono || !email || !form.clave) {
      setErrorMessage('Completá todos los campos para crear tu cuenta.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) {
      setErrorMessage('Ingresá un correo electrónico válido.');
      return;
    }
    if (nombre.length > 100 || apellido.length > 100 || dni.length > 20 || telefono.length > 50) {
      setErrorMessage('Revisá el largo del nombre, apellido, DNI o teléfono.');
      return;
    }
    if (form.clave !== form.repetirClave) {
      setErrorMessage('Las contraseñas no coinciden.');
      return;
    }
    if (!fotoBase64) {
      setErrorMessage('Es obligatorio subir una foto de tu DNI.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/users/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre,
          apellido,
          dni,
          telefono,
          email,
          clave: form.clave,
          foto_base64: fotoBase64
        }),
      });

      const data = await response.json().catch(() => null);
      if (response.ok && data?.success === true) {
        notify('success', 'Cuenta creada. Ya podés iniciar sesión.');
        navigation.goBack();
      } else {
        const message = Object.hasOwn(registrationErrors, data?.code) ? registrationErrors[data.code] : null;
        if (message) setErrorMessage(message);
        else if (response.status === 409 || data?.error === 'El DNI o Email ya están registrados.') {
          setErrorMessage(registrationErrors.PASSENGER_EXISTS);
        } else if (response.status === 413) setErrorMessage(registrationErrors.PHOTO_TOO_LARGE);
        else if (data?.error === 'Imagen inválida o superior a 5 MiB.') {
          setErrorMessage('No pudimos usar la foto. Elegí un JPG, PNG o WebP de hasta 5 MB.');
        } else if (response.status === 400) setErrorMessage(registrationErrors.INVALID_FIELDS);
        else setErrorMessage(registrationErrors.REGISTRATION_UNAVAILABLE);
      }
    } catch (error) {
      setErrorMessage('Error de conexión con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthForm backgroundColor={theme.bg} contentStyle={styles.container}>
      <Text style={[styles.title, { color: theme.text }]}>Crear Cuenta</Text>
      
      <TextInput style={[styles.input, { backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }]} placeholder="Nombre" placeholderTextColor={theme.placeholder} value={form.nombre} onChangeText={t => setForm({...form, nombre: t})} />
      <TextInput style={[styles.input, { backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }]} placeholder="Apellido" placeholderTextColor={theme.placeholder} value={form.apellido} onChangeText={t => setForm({...form, apellido: t})} />
      <TextInput style={[styles.input, { backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }]} placeholder="DNI" placeholderTextColor={theme.placeholder} keyboardType="numeric" value={form.dni} onChangeText={t => setForm({...form, dni: t})} />
      <TextInput style={[styles.input, { backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }]} placeholder="Teléfono" placeholderTextColor={theme.placeholder} keyboardType="phone-pad" value={form.telefono} onChangeText={t => setForm({...form, telefono: t})} />
      <TextInput style={[styles.input, { backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }]} placeholder="Correo Electrónico" placeholderTextColor={theme.placeholder} keyboardType="email-address" autoCapitalize="none" value={form.email} onChangeText={t => setForm({...form, email: t})} />
      
      <View style={styles.imagePickerContainer}>
        <Text style={{ color: theme.text, marginBottom: 10, fontSize: 16 }}>Foto del Frente del DNI</Text>
        <TouchableOpacity accessibilityRole="button" style={[styles.imageButton, { borderColor: theme.accent }]} onPress={handlePickImage}>
          {fotoUri ? (
            <Image source={{ uri: fotoUri }} style={styles.imagePreview} />
          ) : (
            <Text style={{ color: theme.accent, fontWeight: 'bold' }}>+ Adjuntar Foto</Text>
          )}
        </TouchableOpacity>
      </View>

      <PasswordInput style={[styles.input, { backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }]} placeholder="Contraseña" placeholderTextColor={theme.placeholder} iconColor={theme.placeholder} value={form.clave} onChangeText={t => setForm({...form, clave: t})} />
      <PasswordInput style={[styles.input, { backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }]} placeholder="Repetir Contraseña" placeholderTextColor={theme.placeholder} iconColor={theme.placeholder} value={form.repetirClave} onChangeText={t => setForm({...form, repetirClave: t})} />

      <AuthError message={errorMessage} />
      <TouchableOpacity accessibilityRole="button" style={[styles.button, { backgroundColor: theme.accent }]} onPress={handleRegister} disabled={loading}>
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Registrarme</Text>}
      </TouchableOpacity>
    </AuthForm>
  );
}

const darkTheme = { bg: '#0f172a', cardBg: 'rgba(30, 41, 59, 0.7)', border: 'rgba(255, 255, 255, 0.1)', text: '#f8fafc', placeholder: '#94a3b8', accent: '#10b981' };
const lightTheme = { bg: '#f1f5f9', cardBg: 'rgba(255, 255, 255, 0.8)', border: 'rgba(0, 0, 0, 0.1)', text: '#0f172a', placeholder: '#64748b', accent: '#10b981' };

const styles = StyleSheet.create({
  container: { padding: 30, paddingBottom: 60 },
  title: { fontSize: 28, fontWeight: '800', textAlign: 'center', marginBottom: 30, marginTop: 20 },
  input: { height: 55, borderWidth: 1, borderRadius: 12, paddingHorizontal: 20, marginBottom: 15, fontSize: 16 },
  imagePickerContainer: { marginBottom: 20, alignItems: 'center' },
  imageButton: { width: '100%', height: 120, borderWidth: 2, borderStyle: 'dashed', borderRadius: 12, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.02)' },
  imagePreview: { width: '100%', height: '100%', borderRadius: 10, resizeMode: 'cover' },
  button: { paddingVertical: 16, borderRadius: 12, alignItems: 'center', marginTop: 20, shadowColor: '#10b981', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 5 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: '700' }
});
