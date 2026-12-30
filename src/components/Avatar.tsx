import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { backend } from '../backend';
import type { Person } from '../lib/types';
import { C, F } from './ui';

// Someone's picture, or their initial if they haven't added one.
export function Avatar({ p, size = 48 }: { p: Person; size?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    if (p.photo === null) setUrl(null);
    else backend.picture(p).then((u) => on && setUrl(u)).catch(() => {});
    return () => { on = false; };
  }, [p.id, p.photo]);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: C.blush, alignItems: 'center', justifyContent: 'center' }}>
      {url ? <Image source={url} contentFit="cover" style={{ width: size, height: size }} accessibilityLabel={`${p.name}’s picture`} />
        : <Text style={{ fontFamily: F.serif, fontSize: size * 0.46, lineHeight: size * 0.6, color: C.wine }}>{p.name[0]?.toUpperCase()}</Text>}
    </View>
  );
}
