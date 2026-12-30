import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { read, write } from '../lib/cache';
import type { Backend, Dinner, Restaurant, State } from '../lib/types';

const DAY = 86_400_000;
const jpegUrl = (base64: string) => `data:image/jpeg;base64,${base64}`;

export function connect(url: string, key: string): Backend {
  const sb = createClient(url, key, {
    auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
  });
  const call = async <T = State,>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
    const { data, error } = await sb.rpc(name, args);
    if (error) throw new Error(error.message);
    return data as T;
  };

  return {
    demo: false,
    user: async () => {
      const { data } = await sb.auth.getSession();
      const u = data.session?.user;
      return u ? { id: u.id, email: u.email ?? '' } : null;
    },
    signUp: async (name, email, password) => {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name } } });
      if (error) throw new Error(error.message);
      return data.session ? 'in' : 'confirm';
    },
    signIn: async (email, password) => {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message);
    },
    sendReset: async (email) => {
      const { error } = await sb.auth.resetPasswordForEmail(email);
      if (error) throw new Error(error.message);
    },
    resetPassword: async (email, token, password) => {
      const { error } = await sb.auth.verifyOtp({ email, token, type: 'recovery' });
      if (error) throw new Error('That code didn’t work. Check it, or ask for a new one.');
      const { error: e2 } = await sb.auth.updateUser({ password });
      if (e2) throw new Error(e2.message);
    },
    signOut: async () => {
      await sb.auth.signOut({ scope: 'local' });
    },
    deleteAccount: async () => {
      await call<null>('delete_account');
      await sb.auth.signOut({ scope: 'local' });
    },
    state: () => call('get_state'),
    saveSearch: (loc, filters) => call('save_search', { p_loc: loc, p_filters: filters }),
    feed: (skip) => call<number[]>('feed', { p_skip: skip }),
    swipe: (r, liked) => call('swipe', { p_restaurant: r, p_liked: liked }),
    undo: () => call('undo_swipe'),
    reset: () => call('reset_swipes'),
    agree: (match, ok) => call('agree', { p_match: match, p_ok: ok }),
    saveProfile: (name, username) => call('save_profile', { p_name: name, p_username: username }),
    savePicture: (jpeg) => call('save_picture', { p_jpeg: jpeg }),
    addFriend: (username) => call('add_friend', { p_username: username }),
    answerFriend: (id, ok) => call('answer_friend', { p_user: id, p_ok: ok }),
    removeFriend: (id) => call('remove_friend', { p_user: id }),
    blockUser: (id, report) => call('block_user', { p_user: id, p_report: report }),
    dinnersWith: (id) => call<Dinner[]>('dinners_with', { p_friend: id }),

    // A picture only changes when its version number does, so each one is downloaded once.
    picture: async (p) => {
      if (p.photo === null) return null;
      const key = `pic:${p.id}`;
      const saved = await read<{ photo: number; url: string }>(key);
      if (saved?.photo === p.photo) return saved.url;
      const jpeg = await call<string | null>('get_picture', { p_user: p.id });
      if (!jpeg) return null;
      await write(key, { photo: p.photo, url: jpegUrl(jpeg) });
      return jpegUrl(jpeg);
    },

    // Restaurant details are ours, so keep them on the phone for a week.
    restaurants: async (ids) => {
      const have = await Promise.all(ids.map((id) => read<Restaurant>(`r:${id}`, 7 * DAY)));
      const missing = ids.filter((_, i) => !have[i]);
      let fresh: Restaurant[] = [];
      if (missing.length) {
        const { data, error } = await sb
          .from('restaurants')
          .select('id,name,cuisine,town,lat,lng,price,vibe,menu,address,serves_alcohol,website,photo_url,google_place_id')
          .in('id', missing);
        if (error) throw new Error(error.message);
        fresh = data as Restaurant[];
        await Promise.all(fresh.map((r) => write(`r:${r.id}`, r)));
      }
      return [...(have.filter(Boolean) as Restaurant[]), ...fresh];
    },

    livePhoto: async (r) => {
      if (!r.google_place_id) return null;
      const { data, error } = await sb.functions.invoke('place-photo', { body: { restaurantId: r.id } });
      return error ? null : (data?.photo ?? null);
    },

    watch: (id, changed) => {
      const ch = sb
        .channel(`wake-${id}-${Math.random().toString(36).slice(2)}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'wakes', filter: `user_id=eq.${id}` }, changed)
        .subscribe();
      const poll = setInterval(changed, 15_000); // in case the live connection drops
      return () => {
        clearInterval(poll);
        sb.removeChannel(ch);
      };
    },
  };
}
