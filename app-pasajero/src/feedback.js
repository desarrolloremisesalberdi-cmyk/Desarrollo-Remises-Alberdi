import React, { useEffect, useSyncExternalStore } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const variants = {
  success: ['✓', 'Éxito', '#34d399'],
  error: ['×', 'Error', '#f87171'],
  warning: ['!', 'Advertencia', '#fbbf24'],
  info: ['i', 'Información', '#60a5fa'],
};

let snapshot = { notices: [], dialog: null };
const listeners = new Set();
const subscribe = listener => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => snapshot;

function update(changes) {
  snapshot = { ...snapshot, ...changes };
  listeners.forEach(listener => listener());
}

function dismiss(notice) {
  update({ notices: snapshot.notices.filter(item => item !== notice) });
}

export function notify(type, message, title = variants[type][1]) {
  if (snapshot.notices.some(item => item.type === type && item.message === message)) return;
  const notice = { type, message, title };
  update({ notices: [...snapshot.notices, notice] });
}

export function showConfirmation(title, message, actions) {
  if (snapshot.dialog) return false;
  update({ dialog: { title, message, actions } });
  return true;
}

export function confirmAction(message, action = 'Confirmar') {
  return new Promise(resolve => {
    const shown = showConfirmation('Confirmar acción', message, [
      { text: 'Volver', style: 'cancel', onPress: () => resolve(false) },
      { text: action, onPress: () => resolve(true) },
    ]);
    if (!shown) resolve(false);
  });
}

function choose(action) {
  if (!snapshot.dialog) return;
  update({ dialog: null });
  action?.onPress?.();
}

export function FeedbackHost() {
  const { notices, dialog } = useSyncExternalStore(subscribe, getSnapshot);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // Keep critical notices queued until the user can dismiss them.
  const notice = notices.find(item => item.type === 'error') ?? notices[0];
  useEffect(() => {
    if (!notice || notice.type === 'error') return;
    const timeout = setTimeout(() => dismiss(notice), notice.type === 'success' ? 5000 : 8000);
    return () => clearTimeout(timeout);
  }, [notice]);
  const [icon, , color] = notice ? variants[notice.type] : variants.info;
  return (
    <>
      {notice && (
        <View pointerEvents="box-none" style={[styles.overlay, { top: insets.top + 50, right: insets.right + 12, width: Math.min(360, width - insets.left - insets.right - 24) }]}>
          <View style={[styles.toast, { borderLeftColor: color }]}>
            <Text style={[styles.title, { color }]} accessible={false}>{icon}</Text>
            <View style={styles.copy} accessibilityLiveRegion={notice.type === 'error' ? 'assertive' : 'polite'}>
              <Text style={[styles.title, { color }]}>{notice.title}</Text>
              <Text style={styles.text}>{notice.message}</Text>
            </View>
            <Pressable style={styles.button} onPress={() => dismiss(notice)} accessibilityRole="button" accessibilityLabel="Cerrar notificación">
              <Text style={styles.text}>×</Text>
            </Pressable>
          </View>
        </View>
      )}
      {dialog && (
        <Modal transparent animationType="fade" onRequestClose={() => choose(dialog.actions.find(action => action.style === 'cancel'))}>
          <View style={styles.backdrop}>
            <View style={styles.dialog} accessibilityViewIsModal>
              <Text accessibilityRole="header" style={[styles.title, { color: '#fbbf24' }]}>!  {dialog.title}</Text>
              <Text style={styles.text}>{dialog.message}</Text>
              <View style={styles.actions}>
                {[...dialog.actions].sort((a, b) => Number(b.style === 'cancel') - Number(a.style === 'cancel')).map(action => (
                  <Pressable key={action.text} accessibilityRole="button" style={[styles.button, action.style !== 'cancel' && styles.confirm]} onPress={() => choose(action)}>
                    <Text style={action.style === 'cancel' ? styles.text : styles.confirmText}>{action.text}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', zIndex: 1000 },
  toast: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: '#0f172a', borderColor: '#334155', borderWidth: 1, borderLeftWidth: 4, borderRadius: 12, padding: 10, elevation: 5 },
  copy: { flex: 1 },
  title: { fontSize: 15, fontWeight: '800' },
  text: { color: '#f1f5f9', fontSize: 14, lineHeight: 20 },
  button: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1e293b', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  confirm: { backgroundColor: '#fbbf24' },
  confirmText: { color: '#111827', fontWeight: '700' },
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(3, 7, 18, 0.65)', padding: 16 },
  dialog: { width: '100%', maxWidth: 440, backgroundColor: '#0f172a', borderColor: '#475569', borderWidth: 1, borderRadius: 16, padding: 18, gap: 12 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8 },
});
