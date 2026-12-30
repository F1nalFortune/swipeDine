import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { backend } from '../backend';
import { Button, C, Chip, Chips, Note, Sheet, T, TownField, TownList } from '../components/ui';
import { CUISINES, REAL } from '../data';
import { dollars } from '../lib/geo';
import type { Filters, Loc, Mode, State } from '../lib/types';

const MODES: [Mode, string][] = [['me', 'Near me'], ['area', 'Pick a town'], ['mid', 'Halfway to a friend']];

// close goes up when the footer is tapped, which saves and closes this page.
export function FilterSheet({ state, close, onClose, onState, onReset }: { state: State; close: number; onClose: () => void; onState: (s: State) => void; onReset: () => Promise<void> }) {
  const [loc, setLoc] = useState<Loc>(state.loc);
  const [f, setF] = useState<Filters>(state.filters);
  const [town, setTown] = useState<'loc' | 'area' | null>(null); // which town is being changed
  const [msg, setMsg] = useState('');
  const set = (p: Partial<Filters>) => setF((o) => ({ ...o, ...p }));
  const friend = state.friends.find((p) => p.id === f.friend) ?? state.friends[0];
  const save = async () => {
    if (JSON.stringify([loc, f]) === JSON.stringify([state.loc, state.filters])) return onClose();
    try { onState(await backend.saveSearch(loc, f)); onClose(); } catch (e) { setMsg((e as Error).message); }
  };
  const latest = useRef(save);
  latest.current = save;
  const start = useRef(close);
  useEffect(() => { if (close !== start.current) latest.current(); }, [close]);

  if (town)
    return (
      <Sheet onClose={() => setTown(null)} title={town === 'loc' ? 'You’re starting from' : 'Town'} action="Cancel">
        <TownList value={(town === 'area' && f.area) || loc} onPick={(l) => { if (town === 'loc') setLoc(l); else set({ area: l }); setTown(null); }} />
      </Sheet>
    );
  return (
    <Sheet onClose={save} title="Your filters" action="Show restaurants">
      <ScrollView contentContainerStyle={{ gap: 22, paddingBottom: 12 }}>
        <Note>These are just for you. Your friends set their own.</Note>
        <TownField label="You’re starting from" value={loc} onPress={() => setTown('loc')} />
        <Chips label="Zone">{MODES.filter(([m]) => m !== 'mid' || state.friends.length).map(([m, t]) => <Chip key={m} title={t} on={f.mode === m} onPress={() => set({ mode: m, area: m === 'area' ? f.area ?? loc : f.area, friend: m === 'mid' ? friend?.id ?? null : f.friend })} />)}</Chips>
        {f.mode === 'area' && f.area && <TownField label="Town" value={f.area} onPress={() => setTown('area')} />}
        {f.mode === 'mid' && state.friends.length > 0 && <Chips label="Which friend?">{state.friends.map((p) => <Chip key={p.id} title={p.name} on={friend?.id === p.id} onPress={() => set({ friend: p.id })} />)}</Chips>}
        <Chips label="Radius">{[5, 10, 15, 25, 50].map((n) => <Chip key={n} title={`${n} miles`} on={f.radius === n} onPress={() => set({ radius: n })} />)}</Chips>
        <Chips label="Restaurant type">
          <Chip title="Anything" on={!f.cuisines.length} onPress={() => set({ cuisines: [] })} />
          {CUISINES.map((c) => <Chip key={c} title={c} on={f.cuisines.includes(c)} onPress={() => set({ cuisines: f.cuisines.includes(c) ? f.cuisines.filter((x) => x !== c) : [...f.cuisines, c] })} />)}
        </Chips>
        <Chips label="Price, up to">{[1, 2, 3, 4].map((n) => <Chip key={n} title={dollars(n)} on={f.max === n} onPress={() => set({ max: n })} />)}</Chips>
        {REAL && f.max < 4 && <Note style={{ fontSize: 14 }}>Places without a known price still show up.</Note>}
        <ResetSwipes state={state} onReset={async () => { await onReset(); onClose(); }} />
        {!!msg && <T accessibilityLiveRegion="polite">{msg}</T>}
      </ScrollView>
    </Sheet>
  );
}

export function ResetSwipes({ state, onReset }: { state: State; onReset: () => Promise<void> }) {
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState('');
  const go = async () => {
    try { await onReset(); setSure(false); setMsg(''); } catch (e) { setMsg((e as Error).message); }
  };
  if (sure)
    return (
      <View style={{ gap: 10, backgroundColor: C.blush, borderRadius: 14, padding: 16 }}>
        <T>This clears your {state.saved} saved {state.saved === 1 ? 'swipe' : 'swipes'} and your open matches. Places you and a friend both picked stay.</T>
        <Button main title="Reset my swipes" onPress={go} />
        <Button plain title="Keep them" onPress={() => setSure(false)} />
        {!!msg && <T accessibilityLiveRegion="polite">{msg}</T>}
      </View>
    );
  return (
    <View style={{ gap: 8 }}>
      <Note style={{ fontSize: 14 }}>{state.saved} {state.saved === 1 ? 'swipe' : 'swipes'} saved. Each one clears after 24 hours.</Note>
      <Button title="Reset swipes" onPress={() => setSure(true)} disabled={!state.saved} />
    </View>
  );
}
