import type { Filters, Friend, Loc, Restaurant } from './types';

type Point = { lat: number; lng: number };

// Straight-line miles. Close enough to the server's own distance math.
export const miles = (a: Point, b: Point) =>
  Math.hypot((a.lat - b.lat) * 69, (a.lng - b.lng) * 69.17 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180));

export const midpoint = (a: Loc, b: Loc): Loc => ({ town: 'Halfway', lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 });

export const center = (f: Filters, me: Loc, friend: Loc | null): Loc =>
  f.mode === 'area' && f.area ? f.area : f.mode === 'mid' && friend ? midpoint(me, friend) : me;

export const fits = (r: Restaurant, c: Point, f: Filters) =>
  (r.price === null || r.price <= f.max) && (!f.cuisines.length || f.cuisines.includes(r.cuisine)) && miles(r, c) <= f.radius;

// Shuffles, with some places more likely to come early: ones with a higher weight. Sort by this, smallest first.
export const shuffle = (r: Restaurant) => -Math.log(1 - Math.random()) / ((r.chain ? 0.25 : 1) * (r.photoUrl ? 4 : 1));

export const mi = (n: number) => `${n < 10 ? n.toFixed(1) : Math.round(n)} mi`;
export const dollars = (n: number) => '$$$$'.slice(0, n);
export const kind = (r: Restaurant) => (r.cuisine === 'Other' ? 'Restaurant' : r.cuisine);
const made = (r: Restaurant, k: string) => r.sample.includes(k);
// Type, town (or street address) and price. A made-up price is left out here, and shown with its label in facts().
export const summary = (r: Restaurant, street = false) => [kind(r), (street && r.address) || r.town, ...(r.price && !made(r, 'price') ? [dollars(r.price)] : [])].join('  ·  ');
// Rating and price, with "Sample" next to anything made up.
export const facts = (r: Restaurant) => {
  const l = [...(r.rating ? [`★ ${r.rating.toFixed(1)} (${(r.ratingCount ?? 0).toLocaleString('en-US')})`] : []), ...(r.price && made(r, 'price') ? [dollars(r.price)] : [])];
  return l.length ? [...l, ...(made(r, 'rating') || made(r, 'price') ? ['Sample'] : [])].join('  ·  ') : '';
};

export const searchText = (f: Filters, me: Loc, friends: Friend[]) => {
  const friend = f.mode === 'mid' ? friends.find((p) => p.id === f.friend) : undefined;
  const where = f.mode === 'area' && f.area ? f.area.town : friend ? `Halfway to ${friend.name}` : me.town;
  const food = !f.cuisines.length ? 'Any cuisine' : f.cuisines.length < 3 ? f.cuisines.join(', ') : `${f.cuisines.length} cuisines`;
  return [where, `${f.radius} mi`, food, ...(f.max < 4 ? [dollars(f.max)] : [])].join('  ·  ');
};

// Opens the place in Google Maps, which has photos, reviews and often a menu. A plain link, so it's free.
export const mapsUrl = (r: Restaurant) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([r.name, r.address, r.town, 'CT'].filter(Boolean).join(', '))}`;
export const directionsUrl = (r: Restaurant) => `https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`;
