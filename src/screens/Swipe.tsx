import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { backend } from '../backend';
import { CardStack, Details } from '../components/CardStack';
import { Button, C, F, H, Icon, Note, T, s } from '../components/ui';
import { searchText } from '../lib/geo';
import type { Restaurant, State } from '../lib/types';
import { FilterSheet, ResetSwipes } from './Filters';

type P = { state: State; onState: (s: State) => void; onFriends: () => void; round: number; onReset: () => Promise<void>; close: number };

// The Swipe tab: your filters, the cards, and what to do when they run out.
export function SwipeScreen({ state, onState, onFriends, round, onReset, close }: P) {
  const [cards, setCards] = useState<Restaurant[]>([]);
  const [empty, setEmpty] = useState(false);
  const [last, setLast] = useState<Restaurant | null>(null);
  const [filters, setFilters] = useState(false);
  const [info, setInfo] = useState(false);
  const [msg, setMsg] = useState('');
  const queue = useRef<Promise<unknown>>(Promise.resolve()); // one server call at a time, in order
  const loading = useRef(false);
  const deck = useRef<Restaurant[]>([]);
  const version = useRef(0);
  const put = (l: Restaurant[]) => { deck.current = l; setCards(l); };

  const fill = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    const v = version.current;
    try {
      await queue.current;
      const ids = await backend.feed(deck.current.map((r) => r.id));
      const found = await backend.restaurants(ids);
      if (v !== version.current) return;
      const fresh = ids.flatMap((id) => found.find((r) => r.id === id) ?? []).filter((r) => !deck.current.some((c) => c.id === r.id));
      put([...deck.current, ...fresh]);
      setEmpty(!fresh.length);
      setMsg('');
    } catch (e) {
      if (v === version.current) setMsg((e as Error).message);
    } finally {
      loading.current = false;
      if (v !== version.current) fill();
    }
  }, []);

  // New filters, or a reset deals a new set of cards.
  const halfway = state.filters.mode === 'mid' ? state.friends.find((p) => p.id === state.filters.friend)?.loc : null;
  const search = JSON.stringify([state.loc, state.filters, halfway]);
  const looking = searchText(state.filters, state.loc, state.friends);
  useEffect(() => {
    version.current++;
    put([]);
    setEmpty(false);
    setLast(null);
    fill();
  }, [search, round, fill]);
  useEffect(() => { if (cards.length < 5 && !empty) fill(); }, [cards.length, empty, fill]);

  useEffect(() => { setInfo(false); }, [close]);

  const send = (job: () => Promise<State>, failed: () => void) => {
    queue.current = queue.current.then(job).then((v) => { setMsg(''); onState(v); }).catch((e: Error) => { failed(); setMsg(e.message); });
  };
  const vote = (liked: boolean) => {
    const r = deck.current[0];
    if (!r) return;
    put(deck.current.slice(1));
    setLast(r);
    const v = version.current;
    send(() => backend.swipe(r.id, liked), () => { if (v === version.current) { put([r, ...deck.current]); setLast(null); } });
  };
  const undo = () => {
    if (!last) return;
    const r = last, v = version.current;
    setLast(null);
    send(async () => { const n = await backend.undo(); if (v === version.current) put([r, ...deck.current]); return n; }, () => {});
  };
  const wider = [5, 10, 15, 25, 50].find((n) => n > state.filters.radius);
  const widen = () => backend.saveSearch(state.loc, { ...state.filters, radius: wider! }).then(onState).catch((e: Error) => setMsg(e.message));

  return (
    <View style={{ flex: 1 }}>
    <View style={[s.column, { flex: 1, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 26, gap: 10 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Filters: ${looking}`} onPress={() => setFilters(true)}
        style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: C.line, borderRadius: 8, paddingHorizontal: 14 }}>
        <T numberOfLines={1} style={{ flex: 1, fontSize: 15 }}>{looking}</T>
        <Icon name="filter" size={22} color={C.wine} />
      </Pressable>
      {!state.friends.length && (
        <Pressable accessibilityRole="button" onPress={onFriends} style={{ minHeight: 44, justifyContent: 'center', backgroundColor: C.blush, borderRadius: 8, paddingHorizontal: 14 }}>
          <T style={{ fontSize: 15, fontFamily: F.bold, color: C.wine }}>Add a friend to start matching</T>
        </Pressable>
      )}
      {!!msg && <T accessibilityLiveRegion="polite">{msg}</T>}
      {cards[0] ? (
        <CardStack r={cards[0]} next={cards[1]} onInfo={() => setInfo(true)}
          canUndo={!!last && !state.matches.some((m) => m.restaurant === last.id)} onVote={vote} onUndo={undo} />
      ) : empty ? (
        <View style={{ flex: 1, justifyContent: 'center', gap: 16, paddingHorizontal: 6 }}>
          <H>That’s everything nearby</H>
          <Note>You’ve seen every place that fits your filters. Your swipes clear after 24 hours.</Note>
          {!!wider && <Button main title={`Search within ${wider} miles`} onPress={widen} />}
          <Button title="Change filters" onPress={() => setFilters(true)} />
          {state.saved > 0 && <ResetSwipes state={state} onReset={onReset} />}
        </View>
      ) : (
        <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
          <Note style={{ textAlign: 'center' }}>{msg ? 'Couldn’t load restaurants.' : 'Finding places…'}</Note>
          {!!msg && <Button title="Try again" onPress={fill} />}
        </View>
      )}
    </View>
      {info && cards[0] && <Details r={cards[0]} from={state.loc} onClose={() => setInfo(false)} />}
      {filters && <FilterSheet state={state} close={close} onClose={() => setFilters(false)} onState={onState} onReset={onReset} />}
    </View>
  );
}

