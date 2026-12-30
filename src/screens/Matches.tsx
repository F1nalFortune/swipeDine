import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Avatar } from '../components/Avatar';
import { Details } from '../components/CardStack';
import { Button, C, F, H, Icon, Note, Page, Row, T } from '../components/ui';
import { summary } from '../lib/geo';
import { whenText } from '../lib/plan';
import type { Friend, Restaurant, State } from '../lib/types';

type P = { state: State; places: Map<number, Restaurant>; onChat: (friend: string) => void; onSwipe: () => void; onFriends: () => void };

// The Matches tab: dinners that are set, then every place you and a friend both like.
export function Matches({ state, places, onChat, onSwipe, onFriends }: P) {
  const [info, setInfo] = useState<Restaurant | null>(null);
  const friend = (id: string) => state.friends.find((f) => f.id === id);

  const dinners = state.dinners.filter((d) => d.upcoming).sort((a, b) => a.when.localeCompare(b.when))
    .flatMap((d) => { const r = places.get(d.restaurant), f = friend(d.friend); return r && f ? [{ d, r, f }] : []; });

  // One entry per restaurant, even when several friends like it. The newest match comes first.
  const liked = new Map<number, Friend[]>();
  for (const m of [...state.matches].sort((a, b) => b.at.localeCompare(a.at))) {
    const f = friend(m.friend);
    if (f) liked.set(m.restaurant, [...(liked.get(m.restaurant) ?? []), f]);
  }
  const list = [...liked].flatMap(([id, friends]) => { const r = places.get(id); return r ? [{ r, friends }] : []; });
  const loading = !list.length && !dinners.length && (liked.size > 0 || state.dinners.some((d) => d.upcoming));
  const picks = (f: Friend, r: number) => (f.myPick === r && f.theirPick === r ? 'You both picked this' : f.theirPick === r ? `${f.name}’s favorite` : f.myPick === r ? 'Your favorite' : '');

  return (
    <View style={{ flex: 1 }}>
      <Page>
        <H>Matches</H>
        {loading && <Note>Loading…</Note>}
        {dinners.length > 0 && (
          <View>
            <Note style={{ fontSize: 14, marginBottom: 6 }}>Dinners coming up</Note>
            {dinners.map(({ d, r, f }) => (
              <Pressable key={d.id} accessibilityRole="button" accessibilityLabel={`Dinner at ${r.name} with ${f.name}, ${whenText(d.when)}`} onPress={() => onChat(f.id)}>
                <Row r={r} note={`${whenText(d.when)}, with ${f.name}`}><Icon name="next" size={18} color={C.mute} /></Row>
              </Pressable>
            ))}
          </View>
        )}
        {list.length > 0 && (
          <View>
            <Note style={{ fontSize: 14, marginBottom: 6 }}>Places you both like. They clear after 24 hours.</Note>
            {list.map(({ r, friends }) => (
              <View key={r.id} style={{ paddingBottom: 14 }}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Details about ${r.name}`} onPress={() => setInfo(r)}>
                  <Row r={r} note={summary(r)}><Icon name="next" size={18} color={C.mute} /></Row>
                </Pressable>
                {friends.map((f) => (
                  <View key={f.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 70, paddingTop: 6 }}>
                    <Avatar p={f} size={32} />
                    <View style={{ flex: 1 }}>
                      <T style={{ fontSize: 15 }}>{f.name}</T>
                      {!!picks(f, r.id) && <T style={{ fontSize: 14, lineHeight: 18, color: C.wine, fontFamily: F.bold }}>{picks(f, r.id)}</T>}
                    </View>
                    <Button small title="Plan it" onPress={() => onChat(f.id)} />
                  </View>
                ))}
              </View>
            ))}
          </View>
        )}
        {!loading && !list.length && !dinners.length && (
          <>
            <Note>{state.friends.length ? 'When you and a friend both say yes to a place, it shows up here.' : 'Add a friend first. When you both say yes to a place, it shows up here.'}</Note>
            <Button main title={state.friends.length ? 'Start swiping' : 'Add a friend'} onPress={state.friends.length ? onSwipe : onFriends} />
          </>
        )}
      </Page>
      {info && <Details r={info} from={state.loc} onClose={() => setInfo(null)} />}
    </View>
  );
}
