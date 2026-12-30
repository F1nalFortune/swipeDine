import { useRef, useState, type ReactNode } from 'react';
import { ScrollView, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '../components/Avatar';
import { Button, C, Dish, F, H, Icon, T, drawing, s } from '../components/ui';

const who = (name: string) => ({ id: name, name, username: name, photo: null });
const Tile = ({ cuisine, turn, x }: { cuisine: string; turn: string; x: number }) => (
  <View style={{ position: 'absolute', width: 176, height: 232, borderRadius: 14, backgroundColor: drawing({ cuisine }).bg, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: C.white, transform: [{ translateX: x }, { rotate: turn }] }}>
    <Dish r={{ cuisine }} size={158} />
  </View>
);
const Mark = ({ name, x }: { name: 'yes' | 'pass'; x: number }) => (
  <View style={{ position: 'absolute', bottom: 4, width: 58, height: 58, borderRadius: 29, backgroundColor: name === 'yes' ? C.wine : C.white, borderWidth: 1, borderColor: name === 'yes' ? C.white : C.edge, alignItems: 'center', justifyContent: 'center', transform: [{ translateX: x }] }}>
    <Icon name={name} color={name === 'yes' ? C.white : C.ink} width={2} />
  </View>
);
const Bubble = ({ mine, children }: { mine?: boolean; children: string }) => (
  <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', backgroundColor: mine ? C.wine : C.white, borderRadius: 16, paddingHorizontal: 15, paddingVertical: 9 }}><T style={mine && { color: C.white }}>{children}</T></View>
);

const PAGES: { title: string; text: string; art: ReactNode }[] = [
  {
    title: 'Swipe on restaurants', text: 'Choose your area, distance and type of food. Then say yes to the places you’d go.',
    art: <><Tile cuisine="Japanese" turn="-9deg" x={-52} /><Tile cuisine="Italian" turn="6deg" x={34} /><Mark name="pass" x={-46} /><Mark name="yes" x={46} /></>,
  },
  {
    title: 'Match with a friend', text: 'When you both say yes to the same place, it’s a match. Nobody sees what you pass on.',
    art: <View style={{ alignItems: 'center', gap: 18 }}><Dish r={{ cuisine: 'Pizza' }} size={176} /><View style={{ flexDirection: 'row' }}><View style={{ borderRadius: 40, borderWidth: 3, borderColor: C.white }}><Avatar p={who('You')} size={66} /></View><View style={{ marginLeft: -14, borderRadius: 40, borderWidth: 3, borderColor: C.white }}><Avatar p={who('Alex')} size={66} /></View></View></View>,
  },
  {
    title: 'Plan it in the chat', text: 'You each pick a favorite, then agree on a day and time.',
    art: <View style={{ width: 270, gap: 10 }}><Bubble>Friday at 7?</Bubble><Bubble mine>Perfect, see you there</Bubble><View style={{ backgroundColor: C.white, borderRadius: 14, padding: 14, marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 12 }}><Dish r={{ cuisine: 'Pizza' }} size={54} /><View><T style={{ fontFamily: F.serif, fontSize: 21 }}>Dinner is set</T><T style={{ fontSize: 15, color: C.mute }}>Friday, 7:00 PM</T></View></View></View>,
  },
];

// The first thing a new person sees: three pages about how it works. Also opens from Profile.
export function Intro({ onDone, inApp }: { onDone: () => void; inApp?: boolean }) {
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const scroll = useRef<ScrollViewInstance>(null);
  const last = page === PAGES.length - 1;
  const moved = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.min(PAGES.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))));
  return (
    <View style={{ flex: 1, backgroundColor: C.white, paddingTop: inApp ? 0 : inset.top, paddingBottom: 16 + (inApp ? 0 : inset.bottom) }}>
      <View style={[s.column, { alignItems: 'flex-end', height: 48, paddingHorizontal: 8 }]}>{!last && <Button plain small title="Skip" onPress={onDone} />}</View>
      <ScrollView ref={scroll} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onScroll={moved} scrollEventThrottle={32} style={{ flex: 1 }} contentContainerStyle={{ height: '100%' }}>
        {PAGES.map((p, i) => (
          <View key={p.title} style={{ width }} accessibilityElementsHidden={i !== page} importantForAccessibility={i === page ? 'auto' : 'no-hide-descendants'}>
            <View style={[s.column, { flex: 1, paddingHorizontal: 20, gap: 14 }]}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flex: 1, minHeight: 0, backgroundColor: C.blush, borderRadius: 14, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                <View style={{ height: 290, width: '100%', alignItems: 'center', justifyContent: 'center' }}>{p.art}</View>
              </View>
              <H style={{ marginTop: 10 }}>{p.title}</H>
              <T style={{ minHeight: 72, fontSize: 17, lineHeight: 24, color: C.mute }}>{p.text}</T>
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={[s.column, { paddingHorizontal: 20, gap: 18 }]}>
        <View accessible accessibilityLabel={`Page ${page + 1} of ${PAGES.length}`} style={{ flexDirection: 'row', gap: 8 }}>
          {PAGES.map((p, i) => <View key={p.title} style={{ height: 6, width: i === page ? 26 : 6, borderRadius: 3, backgroundColor: i === page ? C.wine : C.line }} />)}
        </View>
        <Button main title={last ? (inApp ? 'Done' : 'Get started') : 'Next'} onPress={() => (last ? onDone() : scroll.current?.scrollTo({ x: (page + 1) * width, animated: true }))} />
      </View>
    </View>
  );
}
