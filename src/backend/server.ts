import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { read, write } from '../lib/cache';
import { LoggedOut, type Backend, type Restaurant, type User } from '../lib/types';

const DAY = 86_400_000;
const web = Platform.OS === 'web';

// Your login is kept in the phone's own secure storage.
const saveToken = (t: string | null) => (web ? write('token', t) : t ? SecureStore.setItemAsync('token', t) : SecureStore.deleteItemAsync('token'));
const readToken = () => (web ? read<string>('token') : SecureStore.getItemAsync('token'));

// Talks to the Node server in the server folder.
export function connect(url: string): Backend {
  let token: string | null = null;

  async function call<T>(name: string, args: object = {}): Promise<T> {
    const stop = new AbortController();
    const slow = setTimeout(() => stop.abort(), 20_000);
    try {
      const res = await fetch(`${url}/api/${name}`, {
        method: 'POST', body: JSON.stringify(args), signal: stop.signal,
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      }).catch(() => { throw new Error('Can’t reach SwipeDine. Check your connection.'); });
      const body = await res.json().catch(() => null);
      if (res.status === 401) { token = null; await saveToken(null); throw new LoggedOut(body?.error ?? 'Log in again.'); }
      if (!res.ok) throw new Error(body?.error ?? 'Something went wrong. Try again.');
      return body as T;
    } finally { clearTimeout(slow); }
  }
  const enter = async (name: string, args: object) => {
    token = (await call<{ token: string }>(name, args)).token;
    await saveToken(token);
  };

  return {
    demo: false,
    user: async () => {
      token ??= await readToken();
      if (!token) return null;
      try {
        const u = await call<User>('user');
        write('user', u);
        return u;
      } catch (e) {
        return e instanceof LoggedOut ? null : read<User>('user'); // no signal: still open the app
      }
    },
    signUp: (name, email, password) => enter('signUp', { name, email, password }),
    signIn: (email, password) => enter('signIn', { email, password }),
    sendReset: (email) => call('sendReset', { email }),
    resetPassword: (email, code, password) => enter('resetPassword', { email, code, password }),
    signOut: async () => {
      await call('signOut').catch(() => {});
      token = null;
      await saveToken(null);
    },
    deleteAccount: async () => {
      await call('deleteAccount');
      token = null;
      await saveToken(null);
    },
    state: () => call('state'),
    saveSearch: (loc, filters) => call('saveSearch', { loc, filters }),
    feed: (skip) => call('feed', { skip }),
    swipe: (restaurant, liked) => call('swipe', { restaurant, liked }),
    undo: () => call('undo'),
    reset: () => call('reset'),
    saveProfile: (name, username) => call('saveProfile', { name, username }),
    savePicture: (jpeg) => call('savePicture', { jpeg }),
    // Pictures are saved on the phone until their version number changes.
    picture: async (p) => {
      const saved = await read<{ v: number; jpeg: string }>(`pic:${p.id}`);
      let jpeg = saved?.v === p.photo ? saved!.jpeg : null;
      if (!jpeg) {
        jpeg = await call<string | null>('picture', { id: p.id });
        if (jpeg) write(`pic:${p.id}`, { v: p.photo, jpeg });
      }
      return jpeg && `data:image/jpeg;base64,${jpeg}`;
    },
    addFriend: (username) => call('addFriend', { username }),
    answerFriend: (id, ok) => call('answerFriend', { id, ok }),
    removeFriend: (id) => call('removeFriend', { id }),
    blockUser: (id, report) => call('blockUser', { id, report }),
    pick: (friend, restaurant) => call('pick', { friend, restaurant }),
    suggestTime: (friend, when) => call('suggestTime', { friend, when }),
    acceptTime: (friend, when) => call('acceptTime', { friend, when }),
    cancelDinner: (id) => call('cancelDinner', { id }),
    messages: (friend) => call('messages', { friend }),
    send: (friend, text) => call('send', { friend, text }),
    // Restaurants are saved on the phone for 7 days.
    restaurants: async (ids) => {
      const saved = await Promise.all(ids.map((id) => read<Restaurant>(`r5:${id}`, 7 * DAY)));
      const missing = ids.filter((_, i) => !saved[i]);
      const found = missing.length ? await call<Restaurant[]>('restaurants', { ids: missing }) : [];
      found.forEach((r) => write(`r5:${r.id}`, r));
      return [...saved.filter((r) => r !== null), ...found];
    },
    livePhoto: (r) => call('livePhoto', { restaurant: r.id }),
    liveDetails: (r) => call('liveDetails', { restaurant: r.id }),

    // Keeps a line open so news arrives right away, and reconnects when it drops. Also checks every 30 seconds, just in case.
    watch: (changed) => {
      let ws: WebSocket | null = null, wait = 1000, over = false, retry: ReturnType<typeof setTimeout>;
      const open = () => {
        ws = new WebSocket(`${url.replace(/^http/, 'ws')}/live`);
        ws.onopen = () => token && ws?.send(token);
        ws.onmessage = () => { wait = 1000; changed(); };
        ws.onclose = () => { if (!over) { retry = setTimeout(open, wait); wait = Math.min(wait * 2, 30_000); } };
      };
      open();
      const check = setInterval(changed, 30_000);
      return () => { over = true; clearTimeout(retry); clearInterval(check); ws?.close(); };
    },
  };
}
