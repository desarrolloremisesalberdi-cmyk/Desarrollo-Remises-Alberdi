import { AuthError, AuthForm, PasswordInput } from '../AuthForm';
import { API_URL } from '../config';
import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Keyboard, Platform } from 'react-native';


export default function ResetPasswordScreen({ route, navigation }) {
  const [errorMessage, setErrorMessage] = useState('');
  const email = route.params?.email || '';
  const initialToken = route.params?.token || '';
  const [token, setToken] = useState(initialToken);
  const [nuevaClave, setNuevaClave] = useState('');
  const [loading, setLoading] = useState(false);
  const isDarkMode = true; // Siempre oscuro
  const theme = isDarkMode ? darkTheme : lightTheme;

  const handleReset = async () => {
    Keyboard.dismiss();
    setErrorMessage('');
    if (!token || !token.trim()) {
      setErrorMessage('Por favor ingresa el código de 6 dígitos.');
      return;
    }
    if (!nuevaClave || nuevaClave.trim().length < 4) {
      setErrorMessage('Por favor ingresa una nueva contraseña de al menos 4 caracteres.');
      return;
    }

    setLoading(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    try {
      const response = await fetch(`${API_URL}/api/users/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), token: token.trim(), nueva_clave: nuevaClave.trim() }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      const data = await response.json();
      if (data.success) {
        const showSuccess = () => Alert.alert(
          '¡Éxito!',
          'Contraseña actualizada correctamente. Ya puedes iniciar sesión con tu nueva clave.',
          [
            {
              text: 'Iniciar Sesión',
              onPress: () => navigation.reset({ index: 0, routes: [{ name: 'Login' }] })
            }
          ]
        );
        if (Platform.OS === 'web') {
          window.alert('Contraseña actualizada correctamente. Ya puedes iniciar sesión con tu nueva clave.');
          navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
        } else {
          showSuccess();
        }
      } else {
        setErrorMessage(data.error || 'El código es incorrecto o ha vencido.');
      }
    } catch (error) {
      clearTimeout(timeoutId);
      setErrorMessage('No pudimos comunicarnos con el servidor. Revisa tu conexión a internet.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthForm backgroundColor={theme.bg} contentStyle={styles.container}>
      <Text style={[styles.title, { color: theme.text }]}>Nueva Contraseña</Text>
      <Text style={[styles.subtitle, { color: theme.placeholder }]}>
        Ingresa el código de 6 dígitos que enviamos a {email}
      </Text>

      <TextInput 
        style={[styles.input, { backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }]}
        placeholder="Código de recuperación"
        placeholderTextColor={theme.placeholder}
        keyboardType="numeric"
        value={token}
        onChangeText={setToken}
      />

      <PasswordInput 
        style={[styles.input, { backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }]}
        placeholder="Nueva Contraseña"
        placeholderTextColor={theme.placeholder}
        iconColor={theme.placeholder}
        value={nuevaClave}
        onChangeText={setNuevaClave}
      />

      <AuthError message={errorMessage} />

      <TouchableOpacity accessibilityRole="button" 
        style={[styles.button, { backgroundColor: theme.accent }]}
        onPress={handleReset}
        disabled={loading}
      >
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Actualizar Contraseña</Text>}
      </TouchableOpacity>
    </AuthForm>
  );
}

const darkTheme = { bg: '#0f172a', cardBg: 'rgba(30, 41, 59, 0.7)', border: 'rgba(255, 255, 255, 0.1)', text: '#f8fafc', placeholder: '#94a3b8', accent: '#10b981' };
const lightTheme = { bg: '#f1f5f9', cardBg: 'rgba(255, 255, 255, 0.8)', border: 'rgba(0, 0, 0, 0.1)', text: '#0f172a', placeholder: '#64748b', accent: '#10b981' };

const styles = StyleSheet.create({
  container: { padding: 30, justifyContent: 'center' },
  title: { fontSize: 28, fontWeight: '800', textAlign: 'center', marginBottom: 10 },
  subtitle: { fontSize: 15, textAlign: 'center', marginBottom: 30, lineHeight: 22 },
  input: { height: 55, borderWidth: 1, borderRadius: 12, paddingHorizontal: 20, marginBottom: 20, fontSize: 16 },
  button: { paddingVertical: 16, borderRadius: 12, alignItems: 'center', marginTop: 10, shadowColor: '#10b981', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 5 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: '700' }
});
