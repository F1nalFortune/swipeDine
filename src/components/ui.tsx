import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import Svg, { Path, SvgXml } from 'react-native-svg';
import { DISH } from '../data/dishes';
import { TOWNS } from '../data';
import { mi, miles, summary } from '../lib/geo';
import { picturesOf, sourceOf } from '../lib/pictures';
import type { Loc, Restaurant } from '../lib/types';

export const C = { wine: '#7a1737', blush: '#f7e8ea', ink: '#1a1216', mute: '#6d5d63', line: '#e6dcdf', edge: '#b9a9ae', white: '#fff' };
export const F = { serif: 'Newsreader_500Medium', body: 'Figtree_400Regular', bold: 'Figtree_600SemiBold' };
const R = 8; // corner radius

export const T = ({ children, style, ...p }: { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number; accessibilityLiveRegion?: 'polite' }) => (
  <Text {...p} style={[s.text, style]}>{children}</Text>
);
export const H = ({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) => <Text accessibilityRole="header" style={[s.h, style]}>{children}</Text>;
export const Note = ({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) => <T style={[{ color: C.mute }, style]}>{children}</T>;

export function Button({ title, onPress, main, light, plain, small, disabled, style }: { title: string; onPress: () => void; main?: boolean; light?: boolean; plain?: boolean; small?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [s.btn, main && s.main, light && s.light, plain && s.plain, small && s.small, { opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }, style]}>
      <Text style={[s.btnText, main && { color: C.white }, light && { color: C.wine }, plain && { color: C.wine }]}>{title}</Text>
    </Pressable>
  );
}

export const Chip = ({ title, on, onPress }: { title: string; on: boolean; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[s.chip, on && { backgroundColor: C.wine, borderColor: C.wine }]}>
    <Text style={[s.text, { fontSize: 15 }, on && { color: C.white }]}>{title}</Text>
  </Pressable>
);
export const Chips = ({ label, children }: { label: string; children: ReactNode }) => (
  <View style={{ gap: 8 }}>
    <Note style={s.label}>{label}</Note>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
  </View>
);

export const Field = ({ label, ...p }: { label: string } & TextInputProps) => (
  <View style={{ gap: 6 }}>
    <Note style={s.label}>{label}</Note>
    <TextInput accessibilityLabel={label} placeholderTextColor={C.mute} style={s.input} {...p} />
  </View>
);

const ICON = {
  swipe: 'M9 5h9a1.500 1.500 0 0 1 1.500 1.500v12A1.500 1.500 0 0 1 18 20H9a1.500 1.500 0 0 1-1.500-1.500v-12A1.500 1.500 0 0 1 9 5zM4.500 7.500v10',
  friends: 'M9 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c.4-4 3-6 6.500-6s6.100 2 6.500 6M15.500 5a3.500 3.500 0 0 1 0 6.500M17.500 14.500c2.300.7 3.700 2.500 4 5.500',
  matches: 'M12 20S4 15 4 9a4 4 0 0 1 8-1.500a4 4 0 0 1 8 1.500c0 6-8 11-8 11z',
  back: 'M15 5l-7 7 7 7',
  filter: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 21c.5-4.500 3.500-6.500 7.500-6.500s7 2 7.500 6.500',
  pass: 'M5 5l14 14M19 5L5 19',
  yes: 'M12 20S4 15 4 9a4 4 0 0 1 8-1.500a4 4 0 0 1 8 1.500c0 6-8 11-8 11z',
  undo: 'M9 6L4 11l5 5M4 11h10a5 5 0 0 1 0 10h-3',
  next: 'M9 5l7 7-7 7',
  send: 'M12 20V5M5.5 11.5L12 5l6.500 6.500',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
};
export const Icon = ({ name, color = C.ink, size = 24, width = 1.7 }: { name: keyof typeof ICON; color?: string; size?: number; width?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none"><Path d={ICON[name]} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" /></Svg>
);

export type Tab = 'friends' | 'matches' | 'swipe' | 'profile';

// Top bar: the name in the middle, your picture on the right.
export function NavBar({ picture, onHome, onProfile }: { picture: ReactNode; onHome: () => void; onProfile: () => void }) {
  const inset = useSafeAreaInsets();
  return (
    <View style={[s.nav, { paddingTop: inset.top }]}>
      <View style={[s.column, s.navRow]}>
        <View style={{ width: 44 }} />
        <Pressable accessibilityRole="button" accessibilityLabel="SwipeDine, go to home" onPress={onHome} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ fontFamily: F.serif, fontSize: 25, letterSpacing: -0.3, color: C.wine }}>SwipeDine</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={onProfile} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          {picture}
        </Pressable>
      </View>
    </View>
  );
}

// Bottom bar. Swipe is the big button in the exact middle, with the other tabs on either side.
export function Footer({ tab, onTab, badges }: { tab: Tab; onTab: (t: Tab) => void; badges: Partial<Record<Tab, number>> }) {
  const inset = useSafeAreaInsets();
  const item = (k: Tab, title: string) => {
    const on = tab === k, n = badges[k] ?? 0, color = on ? C.wine : C.mute;
    return (
      <Pressable key={k} accessibilityRole="tab" accessibilityLabel={n ? `${title}, ${n} new` : title} accessibilityState={{ selected: on }} onPress={() => onTab(k)} style={s.tab}>
        <Icon name={k} color={color} width={on ? 2.1 : 1.6} />
        {n > 0 && <View style={s.badge}><Text style={{ fontFamily: F.bold, fontSize: 13, lineHeight: 17, color: C.white }}>{n > 99 ? '99+' : n}</Text></View>}
        <Text style={{ fontFamily: on ? F.bold : F.body, fontSize: 13, color }}>{title}</Text>
      </Pressable>
    );
  };
  return (
    <View style={[s.foot, { paddingBottom: inset.bottom }]}>
      <View style={[s.column, { flexDirection: 'row' }]}>
        <View style={{ flex: 1, flexDirection: 'row' }}>{item('friends', 'Friends')}{item('matches', 'Matches')}</View>
        <Pressable accessibilityRole="tab" accessibilityLabel="Swipe" accessibilityState={{ selected: tab === 'swipe' }} onPress={() => onTab('swipe')} style={s.swipeTab}>
          {({ pressed }) => (
            <>
              <View style={[s.swipeButton, pressed && { opacity: 0.8 }]}><Icon name="swipe" color={C.white} size={27} width={2} /></View>
              <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.wine }}>Swipe</Text>
            </>
          )}
        </Pressable>
        <View style={{ flex: 1, flexDirection: 'row' }}>{item('profile', 'Profile')}</View>
      </View>
    </View>
  );
}

// Android's back button closes whatever is on top.
export function useBack(onBack: () => void) {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    return () => sub.remove();
  }, [onBack]);
}

// Covers the page, but never the top bar or footer.
export function Sheet({ onClose, title, children, action = 'Done', quiet }: { onClose: () => void; title: string; children: ReactNode; action?: string; quiet?: boolean }) {
  useBack(onClose);
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { zIndex: 2, backgroundColor: C.white, paddingTop: 20, paddingBottom: 26 }]}>
      <View style={[s.column, { flex: 1, paddingHorizontal: 20, gap: 16 }]}>
        <H style={{ fontSize: 32, lineHeight: 37 }}>{title}</H>
        <View style={{ flex: 1 }}>{children}</View>
        <Button main={!quiet} plain={quiet} title={action} onPress={onClose} />
      </View>
    </View>
  );
}

export const TownField = ({ label, value, onPress }: { label: string; value: Loc; onPress: () => void }) => (
  <View style={{ gap: 6 }}>
    <Note style={s.label}>{label}</Note>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} ${value.town}`} onPress={onPress} style={[s.input, s.pick]}>
      <T style={{ fontFamily: F.serif, fontSize: 22, lineHeight: 28 }}>{value.town}</T>
      <Icon name="next" size={18} color={C.mute} />
    </Pressable>
  </View>
);
export const TownList = ({ value, onPick }: { value: Loc; onPick: (l: Loc) => void }) => (
  <FlatList data={TOWNS} keyExtractor={(h) => h.town} renderItem={({ item }) => (
    <Pressable accessibilityRole="button" onPress={() => onPick(item)} style={s.option}>
      <T style={item.town === value.town && { fontFamily: F.bold, color: C.wine }}>{item.town}</T>
    </Pressable>
  )} />
);

export function Page({ children, center, color, full }: { children: ReactNode; center?: boolean; color?: string; full?: boolean }) {
  const inset = useSafeAreaInsets(); // full pages have no top or bottom bar around them
  return (
    <ScrollView style={{ flex: 1, backgroundColor: color ?? C.white }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={[s.column, { flexGrow: 1, padding: 20, paddingTop: 24 + (full ? inset.top : 0), paddingBottom: full ? 24 + inset.bottom : 36, gap: 18 }, center && { justifyContent: 'center' }]}>
      {children}
    </ScrollView>
  );
}

// Cuisines without their own drawing borrow a close one.
const LIKE: Record<string, string> = { 'Fast food': 'American', French: 'Steakhouse', Spanish: 'Wine bar', Latin: 'Mexican', Asian: 'Thai', Cafe: 'Dessert', Bar: 'Wine bar' };
type Kind = { cuisine: string };
export const drawing = (r: Kind) => DISH[r.cuisine] ?? DISH[LIKE[r.cuisine]] ?? DISH.Mediterranean;
export const Dish = ({ r, size }: { r: Kind; size: number | string }) => <SvgXml xml={drawing(r).xml} width={size} height={size} />;

export const Thumb = ({ r, width, height, radius = 10 }: { r: Restaurant; width: number; height: number; radius?: number }) => {
  const p = picturesOf(r)[0];
  return p ? <Image source={sourceOf(p)} cachePolicy="disk" contentFit={p.kind === 'logo' ? 'contain' : 'cover'} contentPosition={{ top: '50%', left: `${p.focus ?? 50}%` }} style={{ width, height, borderRadius: radius, backgroundColor: C.white }} accessibilityLabel={p.kind === 'art' ? 'Illustration' : `Picture of ${r.name}`} />
    : <Dish r={r} size={Math.min(width, height)} />;
};

export const Row = ({ r, note, children }: { r: Restaurant; note?: string; children?: ReactNode }) => (
  <View style={s.row}>
    <Thumb r={r} width={58} height={58} />
    <View style={{ flex: 1 }}>
      <T style={{ fontFamily: F.serif, fontSize: 21 }}>{r.name}</T>
      <Note style={{ fontSize: 14, lineHeight: 20 }}>{note ?? summary(r)}</Note>
    </View>
    {children}
  </View>
);

type Place = { name: string; loc: Loc };
export function Distance({ r, a, b, light }: { r: Restaurant; a: Place; b: Place; light?: boolean }) {
  const x = miles(a.loc, r), y = miles(b.loc, r), color = light ? C.white : C.ink;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <T style={{ fontSize: 14, color }}>{a.name} {mi(x)}</T>
      <View style={{ flex: 1, height: 1, backgroundColor: color }}>
        <View style={{ position: 'absolute', top: -5, left: `${(x / (x + y || 1)) * 92}%`, width: 11, height: 11, borderRadius: 6, backgroundColor: light ? C.white : C.wine }} />
      </View>
      <T style={{ fontSize: 14, color }}>{b.name} {mi(y)}</T>
    </View>
  );
}

export const s = StyleSheet.create({
  column: { width: '100%', maxWidth: 460, alignSelf: 'center' },
  text: { fontFamily: F.body, fontSize: 16, lineHeight: 23, color: C.ink },
  h: { fontFamily: F.serif, fontSize: 38, lineHeight: 42, letterSpacing: -0.6, color: C.ink },
  label: { fontSize: 14 },
  btn: { minHeight: 52, paddingHorizontal: 20, borderRadius: R, borderWidth: 1, borderColor: C.edge, alignItems: 'center', justifyContent: 'center' },
  main: { backgroundColor: C.wine, borderColor: C.wine },
  light: { backgroundColor: C.white, borderColor: C.white },
  plain: { borderColor: 'transparent', backgroundColor: 'transparent' },
  small: { minHeight: 44, paddingHorizontal: 15 },
  btnText: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  chip: { minHeight: 44, paddingHorizontal: 15, borderRadius: R, borderWidth: 1, borderColor: C.line, justifyContent: 'center' },
  input: { minHeight: 54, borderWidth: 1, borderColor: C.edge, borderRadius: R, paddingHorizontal: 15, fontFamily: F.body, fontSize: 16, color: C.ink, backgroundColor: C.white },
  pick: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  option: { minHeight: 48, justifyContent: 'center', borderBottomWidth: 1, borderColor: C.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: 1, borderColor: C.line },
  nav: { backgroundColor: C.white, borderBottomWidth: 1, borderColor: C.line },
  navRow: { height: 54, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  foot: { backgroundColor: C.white, borderTopWidth: 1, borderColor: C.line },
  badge: { position: 'absolute', top: 5, left: '50%', marginLeft: 8, minWidth: 19, height: 19, paddingHorizontal: 5, borderRadius: 10, backgroundColor: C.wine, alignItems: 'center', justifyContent: 'center' },
  tab: { flex: 1, height: 60, alignItems: 'center', justifyContent: 'center', gap: 2 },
  swipeTab: { width: 92, height: 60, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 6, gap: 3 },
  swipeButton: { width: 58, height: 58, marginTop: -20, borderRadius: 29, borderWidth: 4, borderColor: C.white, backgroundColor: C.wine, alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 12px #7a173759' },
});

// A question with a yes and a way out, for anything that can't be undone.
export function Confirm({ text, yes, onYes, onNo, busy, children }: { text: string; yes: string; onYes: () => void; onNo: () => void; busy?: boolean; children?: ReactNode }) {
  return (
    <View style={{ gap: 10, backgroundColor: C.blush, borderRadius: 14, padding: 16 }}>
      <T>{text}</T>
      <Button main title={yes} onPress={onYes} disabled={busy} />
      {children}
      <Button plain title="Cancel" onPress={onNo} />
    </View>
  );
}

// Runs a server call, keeping track of whether it's busy and what went wrong.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const run = async (job: () => Promise<unknown>) => {
    setBusy(true);
    setMsg('');
    try { await job(); return true; } catch (e) { setMsg((e as Error).message); return false; } finally { setBusy(false); }
  };
  return { busy, msg, setMsg, run };
}
