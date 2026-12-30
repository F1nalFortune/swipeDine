import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { demo } from './demo';
import { connect } from './server';

// "npm run live" uses the server on this computer. Once your server is online, put its address in .env instead.
function address() {
  if (process.env.EXPO_PUBLIC_SERVER !== 'local') return process.env.EXPO_PUBLIC_SERVER;
  const host = Platform.OS === 'web' ? window.location.hostname : Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:4000`;
}
const url = address();

// With no server, the app runs in demo mode.
export const backend = url ? connect(url.replace(/\/+$/, '')) : demo;
