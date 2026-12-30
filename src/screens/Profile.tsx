import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { backend } from '../backend';
import { Avatar } from '../components/Avatar';
import { Button, Confirm, Field, H, Note, Page, T, useAction } from '../components/ui';
import { REAL } from '../data';
import { pickPicture } from '../lib/picture';
import type { State, User } from '../lib/types';
import { ResetSwipes } from './Filters';

type P = { user: User; state: State; onState: (s: State) => void; onReset: () => Promise<void>; onSignOut: (deleted: boolean) => Promise<void>; onHow: () => void };

export function Profile({ user, state, onState, onReset, onSignOut, onHow }: P) {
  const { me } = state;
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(me.name);
  const [username, setUsername] = useState(me.username);
  const [sure, setSure] = useState(false);
  const { busy, msg, setMsg, run } = useAction();

  const picture = () => run(async () => { const jpeg = await pickPicture(); if (jpeg) onState(await backend.savePicture(jpeg)); });
  const save = () => run(async () => { onState(await backend.saveProfile(name, username)); setEdit(false); });
  const open = () => { setName(me.name); setUsername(me.username); setMsg(''); setEdit(true); };

  return (
    <Page>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={me.photo === null ? 'Add a profile picture' : 'Change your profile picture'} onPress={picture} disabled={busy}><Avatar p={me} size={132} /></Pressable>
        <View style={{ flexDirection: 'row' }}>
          <Button plain title={me.photo === null ? 'Add a picture' : 'Change picture'} onPress={picture} disabled={busy} style={{ minHeight: 44 }} />
          {me.photo !== null && <Button plain title="Remove" onPress={() => run(async () => onState(await backend.savePicture(null)))} disabled={busy} style={{ minHeight: 44 }} />}
        </View>
        {!edit && <><H style={{ textAlign: 'center' }}>{me.name}</H><Note>@{me.username}</Note></>}
      </View>
      {edit ? (
        <View style={{ gap: 12 }}>
          <Field label="Name" value={name} onChangeText={setName} maxLength={40} autoComplete="name" />
          <Field label="Username" value={username} onChangeText={setUsername} maxLength={21} autoCapitalize="none" autoCorrect={false} />
          <Note style={{ fontSize: 14 }}>Friends add you with this.</Note>
          {!!msg && <T accessibilityLiveRegion="polite">{msg}</T>}
          <Button main title="Save" onPress={save} disabled={busy} />
          <Button plain title="Cancel" onPress={() => { setMsg(''); setEdit(false); }} />
        </View>
      ) : <Button title="Edit name and username" onPress={open} />}
      {!edit && !!msg && <T accessibilityLiveRegion="polite">{msg}</T>}
      <ResetSwipes state={state} onReset={onReset} />
      <View style={{ gap: 10, marginTop: 8 }}>
        <Note style={{ fontSize: 14 }}>Logged in as {user.email}</Note>
        <Button title="How it works" onPress={onHow} />
        <Button title="Log out" onPress={() => run(() => onSignOut(false))} disabled={busy} />
        {sure ? <Confirm text="This deletes your account, picture, friends, chats, swipes and dinners. It can’t be undone." yes="Delete my account" busy={busy} onYes={() => run(() => onSignOut(true))} onNo={() => setSure(false)} />
          : <Button plain title="Delete account" onPress={() => setSure(true)} />}
      </View>
      {backend.demo && <Note style={{ fontSize: 14 }}>Demo mode: your friends are simulated{REAL ? '.' : ', and the restaurants are invented.'}</Note>}
      {REAL && <Pressable accessibilityRole="link" onPress={() => Linking.openURL('https://overturemaps.org')} style={{ minHeight: 44, justifyContent: 'center' }}><Note style={{ fontSize: 14 }}>Restaurant data: Overture Maps Foundation, Foursquare, data.ct.gov, USDA FoodData Central and restaurants’ own websites. Photos: Wikimedia Commons and Flickr. Logos belong to their owners.</Note></Pressable>}
    </Page>
  );
}
