import { StyleSheet, View } from 'react-native';
import { Avatar } from '../components/Avatar';
import { Button, C, Distance, H, Page, T, Thumb, useBack } from '../components/ui';
import { summary } from '../lib/geo';
import { whenSaid } from '../lib/plan';
import type { Dinner, Friend, Restaurant, State } from '../lib/types';

const names = (l: string[]) => (l.length < 2 ? l[0] : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
export type Pop = { r: Restaurant; friends: Friend[]; dinner?: Dinner; more: number };

// Shows when you match, and again when dinner is set. The top bar and footer stay visible.
export function MatchPopup({ pop, state, onChat, onClose }: { pop: Pop; state: State; onChat: (friend: string) => void; onClose: () => void }) {
  const { r, friends, dinner, more } = pop;
  const white = { color: C.white };
  useBack(onClose);
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { zIndex: 3 }]}>
      <Page center color={C.wine}>
        <View style={{ flexDirection: 'row', gap: 8 }}>{[state.me, ...friends].slice(0, 5).map((p) => <Avatar key={p.id} p={p} size={52} />)}</View>
        <H style={[white, { fontSize: 46, lineHeight: 50 }]}>{dinner ? 'Dinner is set' : 'It’s a match'}</H>
        <T style={white}>{dinner ? `You and ${friends[0].name}, ${whenSaid(dinner.when)}.` : `You and ${names(friends.map((f) => f.name))} ${friends.length === 1 ? 'both' : 'all'} like this one.${more ? ` You have ${more} more new ${more === 1 ? 'match' : 'matches'}, too.` : ''}`}</T>
        <View style={{ alignItems: 'center' }}><Thumb r={r} width={240} height={180} radius={14} /></View>
        <View style={{ gap: 4 }}><H style={[white, { fontSize: 32, lineHeight: 37 }]}>{r.name}</H><T style={white}>{summary(r)}</T></View>
        {friends.length === 1 && <Distance light r={r} a={{ name: 'You', loc: state.loc }} b={friends[0]} />}
        {friends.map((f) => <Button key={f.id} light title={dinner ? 'Open the chat' : `Plan it with ${f.name}`} onPress={() => onChat(f.id)} />)}
        <Button main title={dinner ? 'Done' : 'Keep swiping'} onPress={onClose} style={{ borderColor: '#ffffff80' }} />
      </Page>
    </View>
  );
}
