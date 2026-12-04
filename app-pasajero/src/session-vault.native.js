import * as SecureStore from 'expo-secure-store';

const key = 'alberdi.pasajero.session.v1';
export const readVault = () => SecureStore.getItemAsync(key);
export const writeVault = token => SecureStore.setItemAsync(key, token, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
export const eraseVault = () => SecureStore.deleteItemAsync(key);
