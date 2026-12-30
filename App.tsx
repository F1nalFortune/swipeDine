import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Newsreader_500Medium } from '@expo-google-fonts/newsreader/500Medium';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { backend } from './src/backend';
import { Avatar } from './src/components/Avatar';
import { Button, C, Footer, H, NavBar, Note, Page, type Tab } from './src/components/ui';
import { clear, read, write } from './src/lib/cache';
import { needsYou } from './src/lib/plan';
import { LoggedOut, type Restaurant, type State, type User } from './src/lib/types';
import { FriendScreen } from './src/screens/Friend';
import { Friends } from './src/screens/Friends';
import { Intro } from './src/screens/Intro';
import { MatchPopup, type Pop } from './src/screens/MatchPopup';
import { Matches } from './src/screens/Matches';
import { Profile } from './src/screens/Profile';
import { SwipeScreen } from './src/screens/Swipe';
import { Welcome } from './src/screens/Welcome';

// Things worth a pop-up: new matches, and dinners you just agreed on.
const news = (v: State) => [...v.matches.map((m) => m.id + m.at), ...v.dinners.filter((d) => d.upcoming).map((d) => d.id)];

export default function App() {
  const [fonts, fontError] = useFonts({ Figtree_400Regular, Figtree_600SemiBold, Newsreader_500Medium });
  const [ready, setReady] = useState(false);
  const [intro, setIntro] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('swipe');
  const [taps, setTaps] = useState(0); // goes up on every footer tap, which closes anything open on the Swipe tab
  const [friendId, setFriendId] = useState<string | null>(null); // the friend whose chat is open
  const [round, setRound] = useState(0); // goes up on reset, which deals new cards
  const [places, setPlaces] = useState(new Map<number, Restaurant>());
  const [pops, setPops] = useState<string[]>([]);
  const [viewed, setViewed] = useState(''); // when the newest match you've seen on the Matches tab was made
  const seen = useRef<Set<string> | null>(null); // pop-ups already shown, or null right after logging in
  const session = useRef(0);
  const shown = useRef(0);

  // Takes in fresh state and queues a pop-up for anything new.
  const show = useCallback((v: State) => {
    shown.current++;
    setState(v);
    setError('');
    if (!backend.demo) write('state-v3', v);
    const old = seen.current;
    const fresh = news(v).filter((k) => !old?.has(k));
    if (!old || fresh.length) {
      seen.current = new Set([...(old ?? []), ...fresh].slice(-300));
      write('seen', [...seen.current]);
      if (old) setPops((p) => [...p, ...fresh]); // what was there before you logged in isn't news
    }
  }, []);

  const leave = useCallback(async () => {
    session.current++;
    await clear();
    seen.current = null;
    setPops([]);
    setViewed('');
    setPlaces(new Map());
    setState(null);
    setTab('swipe');
    setFriendId(null);
    setUser(null);
  }, []);

  const refresh = useCallback(async () => {
    const mine = session.current;
    try {
      for (let i = 0; i < 4; i++) {
        const before = shown.current;
        const v = await backend.state();
        if (mine !== session.current) return;
        if (before === shown.current) return show(v); // otherwise something changed while loading, so look again
      }
    } catch (e) {
      if (mine !== session.current) return;
      if (e instanceof LoggedOut) leave();
      else setError((e as Error).message);
    }
  }, [show, leave]);

  const load = useCallback(async () => {
    const u = await backend.user().catch(() => null);
    if (u) {
      const before = await read<string[]>('seen');
      seen.current = before && new Set(before);
      setViewed((await read<string>('viewed')) ?? '');
      const saved = backend.demo ? null : await read<State>('state-v3', 86_400_000);
      if (saved) setState(saved); // shows straight away, then refreshes
      refresh();
    } else setIntro(!(await read('intro')));
    setUser(u);
    setReady(true);
  }, [refresh]);
  useEffect(() => { load(); }, [load]);
  const closeIntro = () => { write('intro', true); setIntro(false); };

  // Live updates from friends, plus a refresh whenever the app is opened again.
  useEffect(() => {
    if (!user) return;
    const stop = backend.watch(refresh);
    const sub = AppState.addEventListener('change', (a) => { if (a === 'active') refresh(); });
    return () => { stop(); sub.remove(); };
  }, [user, refresh]);

  // Keeps the details of every restaurant you've matched on or eaten at.
  const wanted = state ? [...new Set([...state.matches, ...state.dinners].map((x) => x.restaurant))].sort().join() : '';
  useEffect(() => {
    if (!wanted) return;
    let on = true;
    backend.restaurants(wanted.split(',').map(Number)).then((l) => on && setPlaces((p) => new Map([...p, ...l.map((r) => [r.id, r] as const)]))).catch(() => {});
    return () => { on = false; };
  }, [wanted]);

  // Opening the Matches tab clears its badge.
  const newest = state?.matches.reduce((a, m) => (m.at > a ? m.at : a), '') ?? '';
  useEffect(() => { if (tab === 'matches' && newest > viewed) { setViewed(newest); write('viewed', newest); } }, [tab, newest, viewed]);

  const reset = useCallback(async () => { show(await backend.reset()); setRound((n) => n + 1); }, [show]);
  const signOut = async (deleted: boolean) => {
    if (deleted) await backend.deleteAccount();
    else await backend.signOut();
    await leave();
  };

  if (!ready || !(fonts || fontError)) return <View style={{ flex: 1, backgroundColor: C.white }} />;

  // One pop-up at a time: a dinner that was just set, or else your newest matches together.
  const pop = ((): Pop | null => {
    if (!state) return null;
    const friend = (id: string) => state.friends.filter((f) => f.id === id);
    const dinner = state.dinners.find((d) => pops.includes(d.id));
    const at = dinner && places.get(dinner.restaurant);
    if (dinner && at && friend(dinner.friend).length) return { r: at, friends: friend(dinner.friend), dinner, more: 0 };
    const hits = state.matches.filter((m) => pops.includes(m.id + m.at) && friend(m.friend).length);
    const r = hits[0] && places.get(hits[0].restaurant);
    if (!r) return null;
    const same = hits.filter((m) => m.restaurant === r.id);
    return { r, friends: same.flatMap((m) => friend(m.friend)), more: hits.length - same.length };
  })();
  const closePop = () => setPops((p) => (pop?.dinner ? p.filter((k) => k !== pop.dinner!.id) : []));
  const friend = state?.friends.find((p) => p.id === friendId);
  const badges = state ? { friends: state.asks.length + state.friends.filter((f) => needsYou(f, state)).length, matches: new Set(state.matches.filter((m) => m.at > viewed).map((m) => m.restaurant)).size } : {};
  const go = (t: Tab) => { setPops([]); setIntro(false); setFriendId(null); setTab(t); setTaps((n) => n + 1); };
  const openChat = (id: string) => { setPops([]); setTab('friends'); setFriendId(id); };

  if (!user)
    return (
      <SafeAreaProvider>
        <StatusBar style={intro ? 'dark' : 'light'} />
        {intro ? <Intro onDone={closeIntro} /> : <Welcome onDone={load} onHow={() => setIntro(true)} />}
      </SafeAreaProvider>
    );

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <View style={{ flex: 1, backgroundColor: C.white }}>
        <NavBar picture={state && <Avatar p={state.me} size={34} />} onHome={() => go('swipe')} onProfile={() => go('profile')} />
        {/* Everything opens inside this box, so the top bar and footer are always there. */}
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1, overflow: 'hidden' }}>
          {!state ? (
            <Page center>{error ? <><H>Couldn’t connect</H><Note>{error}</Note><Button main title="Try again" onPress={refresh} /></> : <Note style={{ textAlign: 'center' }}>Loading…</Note>}</Page>
          ) : (
            <>
              {/* Stays loaded behind the other tabs, so your cards are where you left them. */}
              <View style={{ flex: 1, display: tab === 'swipe' ? 'flex' : 'none' }}>
                <SwipeScreen state={state} onState={show} onFriends={() => go('friends')} round={round} onReset={reset} close={taps} />
              </View>
              {tab === 'friends' && (friend
                ? <FriendScreen key={friend.id} friend={friend} state={state} places={places} onState={show} onBack={() => setFriendId(null)} onSwipe={() => go('swipe')} />
                : <Friends state={state} onState={show} onOpen={setFriendId} />)}
              {tab === 'matches' && <Matches key={taps} state={state} places={places} onChat={openChat} onSwipe={() => go('swipe')} onFriends={() => go('friends')} />}
              {tab === 'profile' && (intro
                ? <Intro inApp onDone={closeIntro} />
                : <Profile user={user} state={state} onState={show} onReset={reset} onSignOut={signOut} onHow={() => setIntro(true)} />)}
              {pop && <MatchPopup pop={pop} state={state} onChat={openChat} onClose={closePop} />}
            </>
          )}
        </KeyboardAvoidingView>
        <Footer tab={tab} onTab={go} badges={badges} />
      </View>
    </SafeAreaProvider>
  );
}
