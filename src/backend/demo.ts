import { PLACES, TOWNS } from '../data';
import { clear, read, write } from '../lib/cache';
import { center, fits, shuffle } from '../lib/geo';
import { whenSaid } from '../lib/plan';
import type { Backend, Dinner, Filters, Friend, Loc, Match, Message, Person, State } from '../lib/types';

// Demo mode: everything stays on this phone, and passwords are neither checked nor saved.
// Friends are simulated: each already likes some restaurants, picks a favorite, and answers in the chat.
const DAY = 86_400_000;
const town = (name: string, or: number) => TOWNS.find((t) => t.town === name) ?? TOWNS[or % TOWNS.length];
const person = (name: string, t: Loc): Friend => ({ id: `demo-${name.toLowerCase()}`, name, username: name.toLowerCase(), photo: null, loc: t, unread: 0, myPick: null, theirPick: null, time: null });
const taste = (friend: string, r: number) => [...friend].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, r % 9973);
const likes = (friend: string, r: number) => taste(friend, r) % 10 < 2;
const placeName = (r: number) => PLACES.find((p) => p.id === r)?.name ?? 'A restaurant';

type Saved = {
  me: Person;
  picture: string | null;
  loc: Loc;
  filters: Filters;
  friends: Friend[];
  asks: Friend[];
  sent: Friend[];
  swipes: { r: number; liked: boolean; at: number }[];
  matches: Match[];
  dinners: Omit<Dinner, 'upcoming'>[];
  chats: Record<string, Message[]>;
};
const fresh = (): Saved => ({
  me: { id: 'me', name: 'You', username: 'you', photo: null }, picture: null, loc: town('Stamford', 0),
  filters: { mode: 'me', radius: 15, max: 4, cuisines: [], area: null, friend: null },
  friends: [person('Alex', town('Norwalk', 1)), person('Jordan', town('Greenwich', 2))], asks: [person('Riley', town('Darien', 3))], sent: [],
  swipes: [], matches: [], dinners: [], chats: {},
});
let d = fresh();
let changed = () => {};
let timers: ReturnType<typeof setTimeout>[] = [];

const stop = () => {
  timers.forEach(clearTimeout);
  timers = [];
};
const later = (ms: number, f: () => void) => {
  timers.push(setTimeout(() => { f(); changed(); }, ms));
};
const plain = ({ id, name, username, photo }: Person): Person => ({ id, name, username, photo });
const snap = (): State => {
  const now = Date.now();
  d.swipes = d.swipes.filter((s) => now - s.at < DAY);
  d.matches = d.matches.filter((m) => PLACES.some((r) => r.id === m.restaurant) && (now - Date.parse(m.at) < DAY || agreed(m)));
  const open = (f: Friend, r: number | null) => (r !== null && d.matches.some((m) => m.friend === f.id && m.restaurant === r) ? r : null);
  for (const f of d.friends) {
    f.myPick = open(f, f.myPick);
    f.theirPick = open(f, f.theirPick);
    if (f.time && Date.parse(f.time.when) < now) f.time = null;
  }
  write('demo-v4', d);
  return structuredCopy({
    me: d.me, loc: d.loc, filters: d.filters, saved: d.swipes.length,
    friends: [...d.friends].sort((a, b) => a.name.localeCompare(b.name)), asks: d.asks.map(plain), sent: d.sent.map(plain), matches: d.matches,
    dinners: d.dinners.map((x) => ({ ...x, upcoming: Date.parse(x.when) > now - 3 * 3_600_000 })),
  });
};
const structuredCopy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const agreed = (m: Match) => d.friends.some((f) => f.id === m.friend && f.myPick === m.restaurant && f.theirPick === m.restaurant);
const findMatches = () => {
  for (const s of d.swipes)
    for (const f of d.friends)
      if (s.liked && likes(f.id, s.r) && !d.matches.some((m) => m.restaurant === s.r && m.friend === f.id))
        d.matches.unshift({ id: `${f.id}|${s.r}`, friend: f.id, restaurant: s.r, at: new Date().toISOString() });
};

let count = Date.now();
const say = (friend: string, mine: boolean, kind: Message['kind'], text = '', when: string | null = null) => {
  (d.chats[friend] ??= []).push({ id: String(++count), mine, kind, text, when, at: new Date().toISOString() });
  const f = d.friends.find((p) => p.id === friend);
  if (f && !mine && kind === 'text') f.unread++;
};
const the = (id: string) => {
  const f = d.friends.find((p) => p.id === id);
  if (!f) throw new Error('You’re not friends anymore.');
  return f;
};
const set = (f: Friend, mine: boolean) => {
  if (f.myPick === null || !f.time) return;
  const r = f.myPick, { when } = f.time;
  d.dinners.unshift({ id: String(++count), friend: f.id, restaurant: r, when });
  d.matches = d.matches.filter((m) => m.friend !== f.id || m.restaurant !== r);
  f.myPick = f.theirPick = f.time = null;
  say(f.id, mine, 'set', placeName(r), when);
};
// The simulated friend goes with your pick.
const giveIn = (f: Friend, words: string) => {
  if (f.myPick === null || f.theirPick === f.myPick) return;
  f.theirPick = f.myPick;
  say(f.id, false, 'pick', placeName(f.myPick));
  say(f.id, false, 'text', words);
};
const begin = async (name: string, email: string) => {
  stop();
  d = fresh();
  d.me = { id: 'me', name, username: `${name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'diner'}${1000 + Math.floor(Math.random() * 9000)}`, photo: null };
  await write('demo-email', email);
  await write('demo-v4', d);
};

export const demo: Backend = {
  demo: true,
  user: async () => {
    const email = await read<string>('demo-email');
    const saved = await read<Saved>('demo-v4');
    if (email === null || !saved) return null;
    d = { ...fresh(), ...saved };
    return { id: 'me', email };
  },
  signUp: (name, email) => begin(name.trim() || 'You', email),
  signIn: (email) => {
    const n = email.split('@')[0] || 'You';
    return begin(n[0].toUpperCase() + n.slice(1), email);
  },
  sendReset: async () => {},
  resetPassword: (email) => demo.signIn(email, ''),
  signOut: async () => {
    stop();
    d = fresh();
    await clear();
  },
  deleteAccount: () => demo.signOut(),
  state: async () => snap(),
  saveProfile: async (name, username) => {
    const u = username.trim().replace(/^@/, '').toLowerCase();
    if (!name.trim()) throw new Error('Add your name.');
    if (!/^[a-z0-9_]{3,20}$/.test(u)) throw new Error('Usernames need 3 to 20 letters, numbers or underscores.');
    if ([...d.friends, ...d.asks, ...d.sent].some((p) => p.username === u)) throw new Error('That username is taken.');
    d.me = { ...d.me, name: name.trim(), username: u };
    return snap();
  },
  savePicture: async (jpeg) => {
    d.picture = jpeg && `data:image/jpeg;base64,${jpeg}`;
    d.me = { ...d.me, photo: jpeg ? Date.now() : null };
    return snap();
  },
  picture: async (p) => (p.id === 'me' ? d.picture : null),
  saveSearch: async (loc, filters) => {
    d.loc = loc;
    d.filters = filters;
    return snap();
  },
  feed: async (skip) => {
    snap();
    const c = center(d.filters, d.loc, d.friends.find((f) => f.id === d.filters.friend)?.loc ?? null);
    const seen = new Set([...skip, ...d.swipes.map((s) => s.r)]);
    return PLACES.filter((r) => !seen.has(r.id) && fits(r, c, d.filters)).map((r) => [shuffle(r), r.id]).sort((a, b) => a[0] - b[0]).slice(0, 15).map((x) => x[1]);
  },
  swipe: async (r, liked) => {
    d.swipes.push({ r, liked, at: Date.now() });
    findMatches();
    return snap();
  },
  undo: async () => {
    const last = d.swipes[d.swipes.length - 1];
    if (last && d.matches.some((m) => m.restaurant === last.r)) throw new Error('You already matched on that one.');
    d.swipes.pop();
    return snap();
  },
  reset: async () => {
    d.swipes = [];
    d.matches = d.matches.filter(agreed);
    return snap();
  },
  addFriend: async (username) => {
    const u = username.trim().replace(/^@/, '').toLowerCase();
    if (u === d.me.username) throw new Error('That’s you. Enter a friend’s username.');
    if (d.friends.some((p) => p.username === u)) throw new Error('You’re already friends.');
    if (!/^[a-z0-9_]{3,20}$/.test(u)) throw new Error('No one has that username. Check the spelling.');
    const asked = d.asks.find((p) => p.username === u);
    if (asked) return demo.answerFriend(asked.id, true);
    if (!d.sent.some((p) => p.username === u)) {
      const p = { ...person(u[0].toUpperCase() + u.slice(1), town('Westport', 4)), id: `demo-${u}`, username: u };
      d.sent.push(p);
      later(3000, () => { // in the demo, everyone accepts
        if (!d.sent.includes(p)) return;
        d.sent = d.sent.filter((x) => x !== p);
        d.friends.push(p);
        findMatches();
      });
    }
    return snap();
  },
  answerFriend: async (id, ok) => {
    const p = d.asks.find((x) => x.id === id);
    if (!p) throw new Error('That request is no longer there.');
    d.asks = d.asks.filter((x) => x !== p);
    if (ok) {
      d.friends.push(p);
      findMatches();
    }
    return snap();
  },
  removeFriend: async (id) => {
    d.friends = d.friends.filter((p) => p.id !== id);
    d.sent = d.sent.filter((p) => p.id !== id);
    d.matches = d.matches.filter((m) => m.friend !== id);
    d.dinners = d.dinners.filter((x) => x.friend !== id);
    delete d.chats[id];
    return snap();
  },
  blockUser: (id) => demo.removeFriend(id),

  // Your friend picks a favorite too. If it's not the same as yours, they come around once you say something.
  pick: async (id, r) => {
    const f = the(id);
    if (!d.matches.some((m) => m.friend === id && m.restaurant === r)) throw new Error('That match has expired.');
    if (f.myPick === r) return snap();
    f.myPick = r;
    f.time = null;
    say(id, true, 'pick', placeName(r));
    if (f.theirPick === null)
      later(1800, () => {
        if (!d.friends.includes(f) || f.myPick === null || f.theirPick !== null) return;
        const fave = d.matches.filter((m) => m.friend === id).sort((a, b) => taste(id, a.restaurant) - taste(id, b.restaurant))[0].restaurant;
        if (fave === f.myPick) return giveIn(f, 'Same here! When are you free?');
        f.theirPick = fave;
        say(id, false, 'pick', placeName(fave));
        say(id, false, 'text', `I was thinking ${placeName(fave)}, but I’m easy. What do you think?`);
      });
    return snap();
  },
  suggestTime: async (id, when) => {
    const f = the(id);
    if (f.myPick === null || f.myPick !== f.theirPick) throw new Error('Pick the same place first.');
    if (Date.parse(when) < Date.now()) throw new Error('Choose a time that hasn’t passed.');
    f.time = { when, mine: true };
    say(id, true, 'time', '', when);
    later(2000, () => {
      if (!d.friends.includes(f) || f.time?.when !== when || !f.time.mine) return;
      const t = new Date(when);
      if (t.getHours() >= 17) return set(f, false);
      t.setHours(19, 0, 0, 0); // your friend is busy during the day
      f.time = { when: t.toISOString(), mine: false };
      say(id, false, 'time', '', t.toISOString());
      say(id, false, 'text', `I’m working then. Does ${whenSaid(t.toISOString())} work?`);
    });
    return snap();
  },
  acceptTime: async (id, when) => {
    const f = the(id);
    if (!f.time || f.time.mine || f.time.when !== when) throw new Error('That time changed. Take another look.');
    set(f, true);
    return snap();
  },
  cancelDinner: async (id) => {
    const x = d.dinners.find((y) => y.id === id);
    if (x) say(x.friend, true, 'cancel', placeName(x.restaurant), x.when);
    d.dinners = d.dinners.filter((y) => y !== x);
    return snap();
  },
  messages: async (id) => {
    the(id).unread = 0;
    return structuredCopy(d.chats[id] ?? []);
  },
  send: async (id, text) => {
    const f = the(id);
    say(id, true, 'text', text.trim());
    later(1800, () => {
      if (!d.friends.includes(f)) return;
      if (f.myPick !== null && f.theirPick !== null && f.myPick !== f.theirPick) giveIn(f, `Okay, ${placeName(f.myPick)} it is. When are you free?`);
      else say(id, false, 'text', f.myPick !== null && !f.time ? 'Sounds good. Suggest a time?' : 'Sounds good!');
    });
    snap();
    return demo.messages(id);
  },
  restaurants: async (ids) => PLACES.filter((r) => ids.includes(r.id)),
  livePhoto: async () => null,
  liveDetails: async () => null,
  watch: (cb) => {
    changed = cb;
    return () => { changed = () => {}; };
  },
};
