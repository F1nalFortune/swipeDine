import { useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';
import { backend } from '../backend';
import { Avatar } from '../components/Avatar';
import { Button, C, F, Field, H, Icon, Note, Page, T, s, useAction } from '../components/ui';
import { headline, needsYou } from '../lib/plan';
import type { Person, State } from '../lib/types';

export function Friends({ state, onState, onOpen }: { state: State; onState: (s: State) => void; onOpen: (id: string) => void }) {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const { busy, msg, run } = useAction();
  const web = Platform.OS === 'web';

  const add = () => run(async () => {
    setNote('');
    const v = await backend.addFriend(name);
    const u = name.trim().replace(/^@/, '').toLowerCase();
    setNote(v.friends.some((p) => p.username === u) ? 'You’re friends now.' : 'Request sent.');
    setName('');
    onState(v);
  });
  const invite = async () => {
    const message = `Let’s find somewhere to eat. Add me on SwipeDine: @${state.me.username}`;
    try {
      if (web) { await navigator.clipboard.writeText(message); setNote('Copied. Paste it to a friend.'); } else await Share.share({ message });
    } catch {}
  };
  const line = (p: Person) => <><Avatar p={p} /><View style={{ flex: 1 }}><T style={{ fontFamily: F.serif, fontSize: 21 }}>{p.name}</T><Note style={{ fontSize: 14, lineHeight: 20 }}>@{p.username}</Note></View></>;

  return (
    <Page>
      <H>Friends</H>
      {state.asks.length > 0 && (
        <View style={{ borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, gap: 14 }}>
          {state.asks.map((p) => (
            <View key={p.id} style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>{line(p)}</View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button main title="Accept" style={{ flex: 1 }} disabled={busy} onPress={() => run(async () => onState(await backend.answerFriend(p.id, true)))} />
                <Button title="Decline" style={{ flex: 1 }} disabled={busy} onPress={() => run(async () => onState(await backend.answerFriend(p.id, false)))} />
              </View>
            </View>
          ))}
        </View>
      )}
      {state.friends.length ? (
        <View>
          {state.friends.map((p) => {
            const now = needsYou(p, state);
            return (
              <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`${p.name}, ${headline(p, state)}`} onPress={() => onOpen(p.id)} style={s.row}>
                <Avatar p={p} size={56} />
                <View style={{ flex: 1 }}>
                  <T style={{ fontFamily: F.serif, fontSize: 22 }}>{p.name}</T>
                  <T style={{ fontSize: 15, color: now ? C.wine : C.mute, fontFamily: now ? F.bold : F.body }}>{headline(p, state)}</T>
                </View>
                <Icon name="next" size={18} color={C.mute} />
              </Pressable>
            );
          })}
        </View>
      ) : <Note>Add a friend and you’ll see every place you both like.</Note>}

      <View style={{ gap: 10, marginTop: 8 }}>
        <Field label="Add a friend by username" value={name} onChangeText={setName} autoCapitalize="none" autoCorrect={false} maxLength={21} placeholder="@username" onSubmitEditing={() => name.trim() && add()} />
        {!!(msg || note) && <T accessibilityLiveRegion="polite">{msg || note}</T>}
        <Button main title="Send request" onPress={add} disabled={busy || !name.trim()} />
        <Button title={`Share my username, @${state.me.username}`} onPress={invite} />
      </View>
      {state.sent.length > 0 && (
        <View>
          <Note style={{ fontSize: 14, marginBottom: 6 }}>Waiting for an answer</Note>
          {state.sent.map((p) => <View key={p.id} style={s.row}>{line(p)}<Button plain title="Cancel" disabled={busy} onPress={() => run(async () => onState(await backend.removeFriend(p.id)))} /></View>)}
        </View>
      )}
    </Page>
  );
}
