import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { API_URL } from '../config';
import { apiFetch } from '../session';

const todayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric', month: '2-digit', day: '2-digit',
});

function todayRange() {
  const parts = Object.fromEntries(todayFormatter.formatToParts().map(({ type, value }) => [type, value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return { desde: date, hasta: date, hoy: true };
}

function displayDay(day) {
  return day.split('-').reverse().join('/');
}

function parseDay(value) {
  if (!/^\d{2}\/\d{2}\/[1-9]\d{3}$/.test(value)) return null;
  const iso = value.split('/').reverse().join('-');
  const date = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

function formatEntry(text) {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
}

export function useResumenPeriodo(choferId) {
  const [periodo, setPeriodo] = useState(todayRange);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!choferId) return;
    const controller = new AbortController();
    const { desde, hasta } = periodo;
    const query = new URLSearchParams({ historial: '1', desde, hasta });
    apiFetch(`${API_URL}/api/finanzas/chofer/${choferId}?${query}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('No se pudieron consultar las ganancias.');
        const data = await response.json();
        if (!data.success || !Array.isArray(data.viajes) ||
            data.periodo?.desde !== desde || data.periodo?.hasta !== hasta) {
          throw new Error('No se pudieron consultar las ganancias para estas fechas.');
        }
        if (!controller.signal.aborted) setResult({ periodo, choferId, viajes: data.viajes });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ periodo, choferId, error: 'No se pudieron cargar las ganancias. Volvé a intentar.' });
      });
    return () => controller.abort();
  }, [choferId, periodo]);

  const current = result?.periodo === periodo && result.choferId === choferId ? result : null;
  const viajes = current?.viajes ?? [];
  const completados = viajes.filter(viaje => viaje.estado === 'finalizado');
  const recaudado = completados.reduce((sum, viaje) => sum + Math.round(Number(viaje.monto_calculado || 0) * 100), 0);
  const comision = completados.reduce((sum, viaje) => sum + Math.round(Number(viaje.comision_admin || 0) * 100), 0);

  return {
    periodo,
    etiqueta: periodo.hoy ? `Hoy · ${displayDay(periodo.desde)}` : `${displayDay(periodo.desde)} – ${displayDay(periodo.hasta)}`,
    viajes,
    loading: Boolean(choferId && !current),
    error: current?.error || (!choferId ? 'No se pudo identificar al chofer.' : ''),
    cantidad: completados.length,
    totalRecaudado: recaudado / 100,
    totalComision: comision / 100,
    gananciaNeta: (recaudado - comision) / 100,
    consultar: setPeriodo,
  };
}

function Fecha({ label, value, onChange }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {Platform.OS === 'web' ? (
        <input aria-label={label} type="date" value={parseDay(value) || ''}
          onChange={event => onChange(displayDay(event.target.value))} style={webInputStyle} />
      ) : (
        <TextInput accessibilityLabel={label} placeholder="DD/MM/AAAA" placeholderTextColor="#94a3b8"
          inputMode="numeric" value={value} style={styles.input}
          onChangeText={text => onChange(formatEntry(text))} />
      )}
    </View>
  );
}

export function FiltroResumenPeriodo({ periodo, etiqueta, consultar }) {
  const [desde, setDesde] = useState(() => displayDay(periodo.desde));
  const [hasta, setHasta] = useState(() => displayDay(periodo.hasta));
  const [error, setError] = useState('');
  function mostrarHoy() {
    const today = todayRange();
    setDesde(displayDay(today.desde));
    setHasta(displayDay(today.hasta));
    setError('');
    consultar(today);
  }
  function aplicar() {
    const first = parseDay(desde);
    const last = parseDay(hasta);
    if (!first || !last) return setError('Ingresá dos fechas válidas (DD/MM/AAAA).');
    if (last < first) return setError('La fecha Hasta debe ser igual o posterior a Desde.');
    setError('');
    consultar({ desde: first, hasta: last, hoy: false });
  }
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>Período</Text>
      <Text style={styles.label}>{etiqueta}</Text>
      <View style={styles.fields}>
        <Fecha label="Desde" value={desde} onChange={setDesde} />
        <Fecha label="Hasta" value={hasta} onChange={setHasta} />
      </View>
      <View style={styles.actions}>
        <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={mostrarHoy}>
          <Text style={styles.label}>Hoy</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" style={[styles.button, styles.primary]} onPress={aplicar}>
          <Text style={styles.label}>Aplicar fechas</Text>
        </TouchableOpacity>
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const webInputStyle = { width: '100%', minWidth: 0, colorScheme: 'dark', font: 'inherit', padding: 8,
  background: '#0b1320', color: '#f8fafc', border: '1px solid #475569', borderRadius: 8 };

const styles = StyleSheet.create({
  card: { padding: 14, marginBottom: 16, gap: 8, borderRadius: 14, backgroundColor: '#131e30' },
  title: { color: '#f8fafc', fontSize: 17, fontWeight: '700' },
  label: { color: '#f8fafc', fontWeight: '600' },
  fields: { flexDirection: 'row', gap: 10 },
  field: { flex: 1, minWidth: 0, gap: 4 },
  input: { borderWidth: 1, borderColor: '#475569', borderRadius: 8, padding: 8, minHeight: 44, color: '#f8fafc' },
  actions: { flexDirection: 'row', gap: 10 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 8, backgroundColor: '#334155' },
  primary: { flex: 1, alignItems: 'center', backgroundColor: '#047857' },
  error: { color: '#fda4af' },
});
