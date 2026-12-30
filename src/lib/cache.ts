import AsyncStorage from '@react-native-async-storage/async-storage';

// Small on-device cache. Holds our own data only: nothing from Google may be saved.
const PREFIX = 'sd:';

export async function read<T>(key: string, maxAgeMs = Infinity): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const { at, value } = JSON.parse(raw);
    return Date.now() - at <= maxAgeMs ? value : null;
  } catch {
    return null;
  }
}

export async function write(key: string, value: unknown) {
  try {
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), value }));
  } catch {}
}

// Forgets everything on logout, except that the intro has been seen.
export async function clear() {
  try {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(PREFIX) && k !== `${PREFIX}intro`));
  } catch {}
}
