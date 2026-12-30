import { Say, db, whole } from './db.js';

// Live details from Google, once you add GOOGLE_PLACES_KEY. Google doesn't allow saving any of this except the place ID,
// so it goes straight to the phone. Without a key, the app shows the labeled sample values made by the notebooks.
const CAP = () => Number(process.env.GOOGLE_DAILY_CAP ?? 30); // for the whole app, about 900 a month
const API = 'https://places.googleapis.com/v1';
const PRICE = { PRICE_LEVEL_INEXPENSIVE: 1, PRICE_LEVEL_MODERATE: 2, PRICE_LEVEL_EXPENSIVE: 3, PRICE_LEVEL_VERY_EXPENSIVE: 4 };

async function allowed(kind) {
  const _id = `${new Date().toISOString().slice(0, 10)} ${kind}`;
  const d = await db.collection('googleUse').findOneAndUpdate({ _id }, { $inc: { n: 1 } }, { upsert: true, returnDocument: 'after' });
  return d.n <= CAP();
}
async function ask(path, fields, body) {
  const res = await fetch(API + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': process.env.GOOGLE_PLACES_KEY, ...(fields && { 'X-Goog-FieldMask': fields }) } });
  if (!res.ok) { console.error('Google Places:', res.status, (await res.text()).slice(0, 300)); return null; }
  return res.json();
}
async function find(id) {
  const r = await db.collection('restaurants').findOne({ _id: whole(id) });
  if (!r) throw new Say('That restaurant is no longer listed.');
  if (r.invented || r.placeId) return r;
  const got = await ask('/places:searchText', 'places.id', { textQuery: `${r.name}, ${r.address ?? ''}, ${r.town}, CT`, pageSize: 1, locationBias: { circle: { center: { latitude: r.lat, longitude: r.lng }, radius: 300 } } });
  r.placeId = got?.places?.[0]?.id;
  if (r.placeId) await db.collection('restaurants').updateOne({ _id: r._id }, { $set: { placeId: r.placeId } });
  return r;
}

export const livePhoto = async (_me, { restaurant }) => {
  if (!process.env.GOOGLE_PLACES_KEY || !await allowed('photo')) return null;
  const { placeId } = await find(restaurant);
  const photo = placeId && (await ask(`/places/${encodeURIComponent(placeId)}`, 'photos'))?.photos?.[0];
  const media = photo && await ask(`/${photo.name}/media?maxWidthPx=900&skipHttpRedirect=true`);
  return media ? { url: media.photoUri, author: photo.authorAttributions?.[0]?.displayName ?? 'Google Maps user', link: photo.googleMapsUri ?? `https://www.google.com/maps/place/?q=place_id:${placeId}` } : null;
};

export const liveDetails = async (_me, { restaurant }) => {
  if (!process.env.GOOGLE_PLACES_KEY || !await allowed('details')) return null;
  const { placeId } = await find(restaurant);
  const g = placeId && await ask(`/places/${encodeURIComponent(placeId)}`, 'rating,userRatingCount,priceLevel,regularOpeningHours.weekdayDescriptions,googleMapsUri');
  return g ? { rating: g.rating ?? null, ratingCount: g.userRatingCount ?? null, price: PRICE[g.priceLevel] ?? null, hours: g.regularOpeningHours?.weekdayDescriptions ?? null, link: g.googleMapsUri ?? null } : null;
};
