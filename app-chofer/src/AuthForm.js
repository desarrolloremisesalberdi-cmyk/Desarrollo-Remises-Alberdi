import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

export function AuthForm({ backgroundColor, contentStyle, children }) {
  const scroll = useRef(null);
  const [viewportHeight, setViewportHeight] = useState(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const update = () => {
      const node = scroll.current?.getScrollableNode();
      if (!node) return;
      const focused = document.activeElement;
      const keyboardOpen = viewport.scale === 1 && viewport.height < window.innerHeight;
      setViewportHeight(keyboardOpen ? Math.max(0, viewport.height + viewport.offsetTop - node.getBoundingClientRect().top) : null);
      if (keyboardOpen && node.contains(focused)) {
        requestAnimationFrame(() => {
          if (document.activeElement === focused) focused.scrollIntoView({ block: 'nearest' });
        });
      }
    };
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    update();
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);

  return (
    <ScrollView
      ref={scroll}
      style={[styles.scroll, { backgroundColor, maxHeight: viewportHeight ?? undefined }]}
      contentContainerStyle={[styles.content, contentStyle]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {children}
    </ScrollView>
  );
}

export function PasswordInput({ style, iconColor, placeholder, ...props }) {
  const [visible, setVisible] = useState(false);
  const { marginBottom, ...inputStyle } = StyleSheet.flatten(style);

  return (
    <View style={{ marginBottom }}>
      <TextInput
        {...props}
        style={[inputStyle, styles.password]}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        secureTextEntry={!visible}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={visible ? 'Ocultar ' + placeholder.toLowerCase() : 'Mostrar ' + placeholder.toLowerCase()}
        onPress={() => setVisible(previous => !previous)}
        onMouseDown={Platform.OS === 'web' ? event => event.preventDefault() : undefined}
        style={styles.toggle}
      >
        <View style={[styles.eye, { borderColor: iconColor }]}>
          <View style={[styles.pupil, { backgroundColor: iconColor }]} />
        </View>
        {visible && <View style={[styles.slash, { backgroundColor: iconColor }]} />}
      </Pressable>
    </View>
  );
}

export function AuthError({ message }) {
  if (!message) return null;
  return <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{message}</Text>;
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 480, alignSelf: 'center' },
  password: { paddingRight: 54 },
  toggle: { position: 'absolute', right: 3, top: 0, bottom: 0, width: 48, alignItems: 'center', justifyContent: 'center' },
  eye: { width: 16, height: 16, borderWidth: 1.5, borderTopLeftRadius: 11, borderBottomRightRadius: 11, transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center' },
  pupil: { width: 5, height: 5, borderRadius: 3 },
  slash: { position: 'absolute', width: 24, height: 2, transform: [{ rotate: '-45deg' }] },
  error: { color: '#fca5a5', fontSize: 14, marginTop: 8, marginBottom: 4 },
});
