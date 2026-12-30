import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Linking, PanResponder, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { backend } from '../backend';
import { directionsUrl, dollars, facts, mapsUrl, mi, miles, summary } from '../lib/geo';
import { picturesOf, sourceOf } from '../lib/pictures';
import type { LiveDetails, Loc, Restaurant } from '../lib/types';
import { RestaurantPhoto } from './RestaurantPhoto';
import { Button, C, F, H, Icon, Note, Sheet, T } from './ui';

const native = process.env.EXPO_OS !== 'web';
type P = { r: Restaurant; next?: Restaurant; canUndo: boolean; onVote: (liked: boolean) => void; onUndo: () => void; onInfo: () => void };

// The card stack and its three buttons.
export function CardStack({ r, next, canUndo, onVote, onUndo, onInfo }: P) {
  const { width } = useWindowDimensions();
  const busy = useRef(false);
  const x = useRef(new Animated.Value(0)).current;

  const vote = (liked: boolean) => {
    if (busy.current) return;
    busy.current = true;
    Animated.timing(x, { toValue: (liked ? 1 : -1) * Math.min(width, 700) * 1.2, duration: 180, useNativeDriver: native }).start(() => {
      busy.current = false;
      x.setValue(0);
      latest.current.onVote(liked);
    });
  };
  const latest = useRef({ vote, onVote });
  latest.current = { vote, onVote };
  const back = () => Animated.spring(x, { toValue: 0, useNativeDriver: native }).start();
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => !busy.current && Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderMove: (_e, g) => x.setValue(g.dx),
    onPanResponderRelease: (_e, g) => (Math.abs(g.dx) > 90 || Math.abs(g.vx) > 0.8 ? latest.current.vote(g.dx > 0) : back()),
    onPanResponderTerminate: back,
  }), []);
  const fade = (range: number[], out: number[]) => x.interpolate({ inputRange: range, outputRange: out, extrapolate: 'clamp' });

  const card = (p: Restaurant, top: boolean) => (
    <View style={{ flex: 1 }}>
      <RestaurantPhoto r={p} live={top} />
      <View style={st.over} pointerEvents="none">
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
          <Defs><LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#1a0810" stopOpacity="0" /><Stop offset="0.5" stopColor="#1a0810" stopOpacity="0.85" /><Stop offset="1" stopColor="#1a0810" stopOpacity="0.97" /></LinearGradient></Defs>
          <Rect width="100%" height="100%" fill="url(#shade)" />
        </Svg>
        <H style={{ color: C.white, fontSize: 36, lineHeight: 40 }}>{p.name}</H>
        <T numberOfLines={1} style={{ color: C.white }}>{summary(p, true)}</T>
        {p.menu.length > 0 && <T numberOfLines={2} style={{ color: C.white, fontSize: 15, lineHeight: 21, marginTop: 4 }}>{p.menu.slice(0, 4).map((m) => m.name).join('  ·  ')}</T>}
        {!!facts(p) && <T style={{ color: C.white, fontSize: 15 }}>{facts(p)}</T>}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, gap: 12 }}>
      <View style={{ flex: 1 }}>
        {next && <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{card(next, false)}</View>}
        <Animated.View key={r.id} {...pan.panHandlers} style={[StyleSheet.absoluteFill, { transform: [{ translateX: x }, { rotate: x.interpolate({ inputRange: [-400, 400], outputRange: ['-9deg', '9deg'] }) }] }]}>
          {card(r, true)}
          <View style={st.more}>
            <Pressable accessibilityRole="button" accessibilityLabel={`More about ${r.name}`} onPress={onInfo} style={st.link}><T style={st.linkText}>Details</T></Pressable>
            {!!(r.menuUrl ?? r.website) && <Pressable accessibilityRole="link" accessibilityLabel={`${r.menuUrl ? 'Menu' : 'Website'} for ${r.name}`} onPress={() => { Linking.openURL((r.menuUrl ?? r.website)!).catch(() => {}); }} style={st.link}><T style={st.linkText}>{r.menuUrl ? 'Menu' : 'Website'}</T></Pressable>}
          </View>
          <Animated.View pointerEvents="none" style={[st.stamp, { left: 18, backgroundColor: C.wine, opacity: fade([20, 100], [0, 1]) }]}><T style={st.stampText}>Yes</T></Animated.View>
          <Animated.View pointerEvents="none" style={[st.stamp, { right: 18, backgroundColor: C.ink, opacity: fade([-100, -20], [1, 0]) }]}><T style={st.stampText}>Pass</T></Animated.View>
        </Animated.View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 22 }}>
        <Round label="Pass" icon="pass" onPress={() => vote(false)} />
        <Round label="Undo last swipe" icon="undo" small disabled={!canUndo} onPress={() => !busy.current && onUndo()} />
        <Round label="Yes" icon="yes" main onPress={() => vote(true)} />
      </View>
    </View>
  );
}

// Everything about one restaurant. Live Google details replace the sample ones when the server has a Google key.
export function Details({ r, from, onClose }: { r: Restaurant; from: Loc; onClose: () => void }) {
  const [g, setG] = useState<LiveDetails | null>(null);
  useEffect(() => {
    let on = true;
    setG(null);
    backend.liveDetails(r).then((d) => on && setG(d)).catch(() => {});
    return () => { on = false; };
  }, [r.id]);
  const all = g ? { rating: g.rating ?? r.rating, ratingCount: g.rating ? g.ratingCount : r.ratingCount, price: g.price ?? r.price, hours: g.hours ?? r.hours } : r;
  const made = (k: 'rating' | 'price' | 'hours') => (!g?.[k] && r.sample.includes(k) ? ' (sample)' : '');
  const links: [string, string][] = [
    ...(r.menuUrl ? [['Full menu', r.menuUrl] as [string, string]] : []),
    ['Photos and reviews', mapsUrl(r)],
    ...(r.website ? [['Website', r.website] as [string, string]] : []),
    ...(r.phone ? [['Call', `tel:${r.phone.replace(/\D/g, '')}`] as [string, string]] : []),
    ...(r.social ? [[/instagram/i.test(r.social) ? 'Instagram' : 'Facebook', r.social] as [string, string]] : []),
    ['Directions', directionsUrl(r)],
  ];
  return (
    <Sheet onClose={onClose} title={r.name} action="Back">
      <ScrollView contentContainerStyle={{ gap: 18, paddingBottom: 8 }}>
        {picturesOf(r).length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0 }}>
            {picturesOf(r).map((p) => <Image key={p.url} source={sourceOf(p)} cachePolicy="disk" contentFit={p.kind === 'logo' ? 'contain' : 'cover'} contentPosition={{ top: '50%', left: `${p.focus ?? 50}%` }} accessibilityLabel={`Picture of ${r.name}`} style={{ width: 210, height: 150, borderRadius: 10, borderWidth: 1, borderColor: C.line }} />)}
          </ScrollView>
        )}
        {picturesOf(r)[0]?.kind === 'art' && <Note style={{ fontSize: 14, lineHeight: 20 }}>AI illustration inspired by the cuisine. It doesn’t show this restaurant, its food or its staff.</Note>}
        <View>
          <Note>{summary(r)}</Note>
          {!!r.address && <Note>{r.address}</Note>}
          <Note>{mi(miles(from, r))} from {from.town}</Note>
          {r.servesAlcohol && <Note>Serves alcohol</Note>}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {links.map(([title, url]) => <Button key={title} small title={title} onPress={() => { Linking.openURL(url).catch(() => {}); }} />)}
        </View>
        {!!r.vibe && <View><Note style={{ fontSize: 14 }}>Go here for</Note><T style={{ fontFamily: F.serif, fontSize: 25, lineHeight: 32 }}>{r.vibe}</T></View>}
        {(!!all.rating || !!g?.price || !!made('price')) && (
          <View>
            {!!all.rating && <T>★ {all.rating.toFixed(1)} from {(all.ratingCount ?? 0).toLocaleString('en-US')} ratings{made('rating')}</T>}
            {!!all.price && (!!g?.price || !!made('price')) && <T>{dollars(all.price)}{made('price')}</T>}
          </View>
        )}
        {r.menu.length > 0 && <View><Note style={{ fontSize: 14, marginBottom: 6 }}>On the menu{r.menuBy ? `, from ${r.menuBy}` : ''}</Note>{r.menu.map((m) => <View key={m.name} style={st.dish}><T style={{ flex: 1 }}>{m.name}</T>{m.price !== null && <T>${Number.isInteger(m.price) ? m.price : m.price.toFixed(2)}</T>}</View>)}{r.menu.some((m) => m.price !== null) && <Note style={{ fontSize: 14 }}>Prices may have changed.</Note>}</View>}
        {!!all.hours && <View><Note style={{ fontSize: 14 }}>Hours{made('hours')}</Note>{all.hours.map((h) => <T key={h} style={{ fontSize: 15 }}>{h}</T>)}</View>}
        {!!g && <Pressable accessibilityRole="link" onPress={() => g.link && Linking.openURL(g.link)} style={{ minHeight: 44, justifyContent: 'center' }}><Note style={{ fontSize: 14 }}>Ratings and hours: Google Maps</Note></Pressable>}
      </ScrollView>
    </Sheet>
  );
}

const Round = ({ label, icon, onPress, main, small, disabled }: { label: string; icon: 'pass' | 'undo' | 'yes'; onPress: () => void; main?: boolean; small?: boolean; disabled?: boolean }) => {
  const size = small ? 46 : 62;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: main ? C.wine : C.edge, backgroundColor: main ? C.wine : C.white, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : pressed ? 0.75 : 1 })}>
      <Icon name={icon} size={small ? 21 : 27} color={main ? C.white : C.ink} width={2} />
    </Pressable>
  );
};

const st = StyleSheet.create({
  over: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 18, paddingTop: 80, paddingBottom: 60, borderBottomLeftRadius: 14, borderBottomRightRadius: 14, overflow: 'hidden' },
  more: { position: 'absolute', left: 18, bottom: 10, flexDirection: 'row', gap: 8 },
  link: { minHeight: 44, justifyContent: 'center', paddingRight: 16 },
  linkText: { color: C.white, fontFamily: F.bold, fontSize: 15 },
  dish: { flexDirection: 'row', gap: 10, paddingVertical: 9, borderTopWidth: 1, borderColor: C.line },
  stamp: { position: 'absolute', top: 20, borderRadius: 8, paddingHorizontal: 18, paddingVertical: 6 },
  stampText: { fontFamily: F.serif, fontSize: 28, lineHeight: 34, color: C.white },
});
