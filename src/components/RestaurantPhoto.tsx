import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { backend } from '../backend';
import { picturesOf, sourceOf } from '../lib/pictures';
import type { LivePhoto, Restaurant } from '../lib/types';
import { C, F } from './ui';

// Order: a real picture, then our labeled illustration, then a live Google photo (never saved), then just the name.
export function RestaurantPhoto({ r, live }: { r: Restaurant; live: boolean }) {
  const [g, setG] = useState<LivePhoto | null>(null);
  const [bad, setBad] = useState(0); // how many of our pictures didn't load
  const p = picturesOf(r)[bad];
  useEffect(() => {
    let on = true;
    if (live && !p) backend.livePhoto(r).then((x) => on && setG(x)).catch(() => {});
    return () => { on = false; };
  }, [r.id, live, !p]);
  const by = p ? p.by && { text: p.kind === 'art' ? p.by : `${p.kind === 'logo' ? 'Logo' : 'Photo'}: ${p.by}`, link: p.link } : g && { text: `Photo: ${g.author} · Google Maps`, link: g.link };

  return (
    <View style={[st.box, { backgroundColor: p?.kind === 'logo' ? C.white : p ? '#1a0810' : C.blush }]}>
      {p ? (
        <Image key={p.url} source={sourceOf(p)} cachePolicy="disk" contentFit={p.kind === 'logo' ? 'contain' : 'cover'} onError={() => setBad((n) => n + 1)} contentPosition={{ top: '50%', left: `${p.focus ?? 50}%` }} style={p.kind === 'logo' ? st.logo : p.wide ? st.wide : StyleSheet.absoluteFill} accessibilityLabel={p.kind === 'art' ? 'Illustration, not the real restaurant' : `${p.kind === 'logo' ? 'Logo' : 'Photo'} of ${r.name}`} />
      ) : g ? <Image source={g.url} cachePolicy="none" contentFit="cover" style={StyleSheet.absoluteFill} accessibilityLabel={`Photo of ${r.name}`} /> : <Text accessibilityElementsHidden importantForAccessibility="no" style={st.name}>{r.name}</Text>}
      {!!by && (
        <Pressable disabled={!by.link} accessibilityRole={by.link ? 'link' : 'text'} onPress={() => by.link && Linking.openURL(by.link)} style={st.credit}><Text style={st.creditText}>{by.text}</Text></Pressable>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  box: { flex: 1, minHeight: 0, borderRadius: 14, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  logo: { position: 'absolute', left: '14%', right: '14%', top: '10%', height: '42%' },
  wide: { position: 'absolute', left: 0, right: 0, top: 0, height: '66%' },
  name: { fontFamily: F.serif, fontSize: 44, lineHeight: 48, letterSpacing: -0.8, color: C.wine, paddingHorizontal: 18, paddingTop: 48 },
  credit: { position: 'absolute', left: 12, top: 12, backgroundColor: '#000a', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5 },
  creditText: { fontFamily: F.body, fontSize: 12, color: '#fff' },
});
