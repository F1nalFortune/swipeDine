import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import { backend } from '../backend';
import { Avatar } from '../components/Avatar';
import { Details } from '../components/CardStack';
import { Button, C, Confirm, F, H, Icon, Note, Row, Sheet, T, s, useAction, useBack } from '../components/ui';
import { directionsUrl, summary } from '../lib/geo';
import { planWith, whenSaid, whenText } from '../lib/plan';
import type { Friend, Message, Restaurant, State } from '../lib/types';
import { Times } from './Times';

type P = { friend: Friend; state: State; places: Map<number, Restaurant>; onState: (s: State) => void; onBack: () => void; onSwipe: () => void };
type Open = 'places' | 'times' | 'dinner' | 'about' | null;

// One friend: a bar with the next step in your plan, and the chat below it.
export function FriendScreen({ friend, state, places, onState, onBack, onSwipe }: P) {
  const [chat, setChat] = useState<Message[] | null>(null);
  const [text, setText] = useState('');
  const [open, setOpen] = useState<Open>(null);
  const [info, setInfo] = useState<Restaurant | null>(null);
  const [ask, setAsk] = useState<'remove' | 'block' | 'cancel' | null>(null);
  const { busy, msg, setMsg, run } = useAction();
  const scroll = useRef<ScrollViewInstance>(null);
  const asked = useRef(0);
  const close = useCallback(() => { setOpen(null); setAsk(null); }, []);
  useBack(onBack);

  // Loads the chat now, and again whenever something changes. The newest answer wins.
  useEffect(() => {
    const n = ++asked.current;
    backend.messages(friend.id).then((l) => {
      if (n !== asked.current) return;
      setChat(l);
      if (friend.unread) onState({ ...state, friends: state.friends.map((f) => (f.id === friend.id ? { ...f, unread: 0 } : f)) }); // they've been read now
    }).catch((e: Error) => { if (n === asked.current) setMsg(e.message); });
  }, [state, friend.id]);
  useEffect(() => () => { asked.current = -1; }, []);

  const { name } = friend;
  const plan = planWith(friend, state);
  const called = (id: number) => places.get(id)?.name ?? 'a restaurant';
  const act = (job: () => Promise<State>) => run(async () => { onState(await job()); close(); });
  const pick = (r: number) => act(() => backend.pick(friend.id, r));
  const leave = (job: () => Promise<State>) => run(async () => { const v = await job(); onBack(); onState(v); });
  const send = () => run(async () => {
    const body = text.trim();
    if (!body) return;
    const l = await backend.send(friend.id, body);
    asked.current++;
    setChat(l);
    setText('');
  });

  const matches = state.matches.filter((m) => m.friend === friend.id);
  const list = matches.flatMap((m) => places.get(m.restaurant) ?? []);
  const dinner = plan.step === 'set' ? plan.dinner : null;
  const dinnerPlace = dinner && places.get(dinner.restaurant);
  const past = state.dinners.filter((d) => d.friend === friend.id && d.id !== dinner?.id).flatMap((d) => { const r = places.get(d.restaurant); return r ? [{ d, r }] : []; });

  const see = <Button key="see" small title={matches.length > 1 ? `See all ${matches.length}` : 'See it'} onPress={() => setOpen('places')} />;
  const go = (title: string, onPress: () => void) => <Button key={title} main small title={title} disabled={busy} onPress={onPress} />;
  const [line, buttons] = ((): [string, ReactNode] => {
    switch (plan.step) {
      case 'none': return [`When you and ${name} both say yes to a place, it shows up here.`, go('Keep swiping', onSwipe)];
      case 'choose': return plan.count === 1 ? [`You both like ${called(matches[0].restaurant)}.`, [go('Let’s go here', () => pick(matches[0].restaurant)), see]] : [`You matched on ${plan.count} places.`, go('Pick your favorite', () => setOpen('places'))];
      case 'theirs': return [`${name} picked ${called(plan.pick)}.`, [go('Me too', () => pick(plan.pick)), see]];
      case 'waiting': return [`You picked ${called(plan.pick)}. Waiting for ${name} to pick.`, see];
      case 'differ': return [`You picked ${called(plan.mine)}. ${name} picked ${called(plan.theirs)}.`, [go(`Go with ${name}’s`, () => pick(plan.theirs)), see]];
      case 'time': return [`You both picked ${called(plan.pick)}.`, [go('Suggest a time', () => setOpen('times')), see]];
      case 'asked': return [`You suggested ${called(plan.pick)}, ${whenSaid(plan.when)}.`, <Button key="t" small title="Change the time" onPress={() => setOpen('times')} />];
      case 'answer': return [`${name} suggested ${called(plan.pick)}, ${whenSaid(plan.when)}.`, [go('That works', () => act(() => backend.acceptTime(friend.id, plan.when))), <Button key="t" small title="Another time" onPress={() => setOpen('times')} />]];
      case 'set': return [`Dinner is set: ${called(plan.dinner.restaurant)}, ${whenSaid(plan.dinner.when)}.`, [<Button key="d" main small title="Dinner details" onPress={() => setOpen('dinner')} />, ...(matches.length ? [<Button key="m" small title="Other matches" onPress={() => setOpen('places')} />] : [])]];
    }
  })();

  const you = (m: Message) => (m.mine ? 'You' : name);
  const note = (m: Message) =>
    m.kind === 'pick' ? `${you(m)} picked ${m.text}` : m.kind === 'time' ? `${you(m)} suggested ${whenSaid(m.when!)}`
      : m.kind === 'set' ? `Dinner is set: ${m.text}, ${whenSaid(m.when!)}` : `${you(m)} called off dinner at ${m.text}`;

  return (
    <View style={{ flex: 1 }}>
      <View style={[s.column, { flex: 1 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingVertical: 6 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="All friends" onPress={onBack} style={sq}><Icon name="back" /></Pressable>
          <Avatar p={friend} size={42} />
          <View style={{ flex: 1 }}><H style={{ fontSize: 25, lineHeight: 30 }}>{name}</H></View>
          <Pressable accessibilityRole="button" accessibilityLabel={`More about ${name}`} onPress={() => setOpen('about')} style={sq}><Icon name="more" width={3} /></Pressable>
        </View>

        <View style={{ backgroundColor: C.blush, paddingHorizontal: 18, paddingVertical: 14, gap: 12 }}>
          <T accessibilityLiveRegion="polite" style={{ fontFamily: F.bold }}>{line}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{buttons}</View>
        </View>

        <ScrollView ref={scroll} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 16, paddingVertical: 14, gap: 8 }}>
          {chat === null ? <Note style={{ textAlign: 'center' }}>{msg ? '' : 'Loading…'}</Note> : !chat.length && <Note style={{ textAlign: 'center' }}>Say hi to {name}.</Note>}
          {chat?.map((m) => m.kind === 'text' ? (
            <View key={m.id} accessible accessibilityLabel={`${you(m)}: ${m.text}`} style={{ maxWidth: '82%', alignSelf: m.mine ? 'flex-end' : 'flex-start', backgroundColor: m.mine ? C.wine : '#f3eef0', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8 }}>
              <T style={m.mine && { color: C.white }}>{m.text}</T>
            </View>
          ) : <Note key={m.id} style={{ textAlign: 'center', fontSize: 14, lineHeight: 20, paddingVertical: 4 }}>{note(m)}</Note>)}
        </ScrollView>

        {!!msg && <T accessibilityLiveRegion="polite" style={{ paddingHorizontal: 16, paddingBottom: 6 }}>{msg}</T>}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingBottom: 24 }}>
          <TextInput accessibilityLabel={`Message ${name}`} placeholder={`Message ${name}`} placeholderTextColor={C.mute} value={text} onChangeText={setText} maxLength={1000}
            onSubmitEditing={send} returnKeyType="send" submitBehavior="submit" style={[s.input, { flex: 1, minHeight: 48, borderRadius: 24, paddingHorizontal: 18 }]} />
          <Pressable accessibilityRole="button" accessibilityLabel="Send" accessibilityState={{ disabled: busy || !text.trim() }} disabled={busy || !text.trim()} onPress={send}
            style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.wine, alignItems: 'center', justifyContent: 'center', opacity: busy || !text.trim() ? 0.4 : 1 }}><Icon name="send" color={C.white} width={2} /></Pressable>
        </View>
      </View>

      {open === 'places' && (
        <Sheet onClose={close} title="Pick your favorite" action="Back to chat">
          <ScrollView>
            <Note style={{ marginBottom: 12 }}>You and {name} each pick one. If you pick different places, sort it out in the chat.</Note>
            {list.map((r) => {
              const mine = friend.myPick === r.id, theirs = friend.theirPick === r.id;
              return (
                <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={`Details about ${r.name}`} onPress={() => setInfo(r)}>
                  <Row r={r} note={`${summary(r)}${theirs ? `\n${name}’s favorite` : ''}`}>
                    <Button small main={mine} title={mine ? 'Picked' : 'Pick'} disabled={busy} onPress={() => pick(r.id)} />
                  </Row>
                </Pressable>
              );
            })}
            {!!msg && <T accessibilityLiveRegion="polite">{msg}</T>}
          </ScrollView>
        </Sheet>
      )}
      {open === 'times' && <Times name={name} busy={busy} onClose={close} onPick={(when) => act(() => backend.suggestTime(friend.id, when))} />}
      {open === 'dinner' && dinner && dinnerPlace && (
        <Sheet onClose={close} title={dinnerPlace.name} action="Back to chat">
          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <T style={{ fontFamily: F.serif, fontSize: 25, lineHeight: 32 }}>{whenText(dinner.when)}</T>
            <View><Note>{summary(dinnerPlace)}</Note>{!!dinnerPlace.address && <Note>{dinnerPlace.address}</Note>}</View>
            <Note>SwipeDine doesn’t book a table for you.</Note>
            {!!dinnerPlace.website && <Button title="Reserve on their website" onPress={() => Linking.openURL(dinnerPlace.website!)} />}
            <Button title="Get directions" onPress={() => Linking.openURL(directionsUrl(dinnerPlace))} />
            <Button title="About this place" onPress={() => setInfo(dinnerPlace)} />
            {ask === 'cancel' ? <Confirm text={`Call off dinner? ${name} will see it in the chat.`} yes="Call it off" busy={busy} onYes={() => act(() => backend.cancelDinner(dinner.id))} onNo={() => setAsk(null)} />
              : <Button plain title="Call off dinner" onPress={() => setAsk('cancel')} />}
          </ScrollView>
        </Sheet>
      )}
      {open === 'about' && (
        <Sheet onClose={close} title={name} action="Back to chat">
          <ScrollView contentContainerStyle={{ gap: 14, flexGrow: 1 }}>
            <View style={{ alignItems: 'center', gap: 10 }}><Avatar p={friend} size={120} /><Note>@{friend.username}, {friend.loc.town}</Note></View>
            {past.length > 0 && <View><Note style={{ fontSize: 14, marginBottom: 6 }}>Dinners together</Note>{past.map(({ d, r }) => <Row key={d.id} r={r} note={whenText(d.when)} />)}</View>}
            {!!msg && <T accessibilityLiveRegion="polite">{msg}</T>}
            <View style={{ marginTop: 'auto' }}>
              {ask === 'remove' ? <Confirm text={`Remove ${name} from your friends? This also deletes your chat and dinners together.`} yes="Remove friend" busy={busy} onYes={() => leave(() => backend.removeFriend(friend.id))} onNo={() => setAsk(null)} />
                : ask === 'block' ? <Confirm text={`Block ${name}? They won’t be able to find you or message you, and they won’t be told.`} yes="Block" busy={busy} onYes={() => leave(() => backend.blockUser(friend.id, false))} onNo={() => setAsk(null)}>
                    <Button title="Block and report" disabled={busy} onPress={() => leave(() => backend.blockUser(friend.id, true))} />
                    <Note style={{ fontSize: 14 }}>Reporting keeps the chat so SwipeDine can review it.</Note>
                  </Confirm>
                : <View style={{ flexDirection: 'row', justifyContent: 'center' }}><Button plain title="Remove friend" onPress={() => setAsk('remove')} /><Button plain title="Block" onPress={() => setAsk('block')} /></View>}
            </View>
          </ScrollView>
        </Sheet>
      )}
      {info && <Details r={info} from={state.loc} onClose={() => setInfo(null)} />}
    </View>
  );
}

const sq = { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } as const;
