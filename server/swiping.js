import { DAY, Say, db, fromNow, pairOf, text, whole } from './db.js';
import { friendIds } from './friends.js';
import { wake } from './live.js';

const live = () => ({ $gt: new Date() });

const place = (v) => {
  const { lat, lng } = v ?? {};
  if (typeof lat !== 'number' || typeof lng !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) throw new Say('Choose a starting point.');
  return { town: text(v.town ?? '', 60), lat, lng };
};
const between = (v, low, high, or) => Math.min(high, Math.max(low, typeof v === 'number' && Number.isFinite(v) ? v : or));

export const saveSearch = async (me, { loc, filters: f }) => {
  if (!['me', 'mid', 'area'].includes(f?.mode)) throw new Say('Choose where to look.');
  if (!Array.isArray(f.cuisines) || f.cuisines.length > 50) throw new Say('Choose fewer types.');
  await db.collection('users').updateOne({ _id: me._id }, { $set: {
    loc: place(loc),
    filters: {
      mode: f.mode, radius: between(f.radius, 1, 100, 15), max: Math.round(between(f.max, 1, 4, 4)), cuisines: f.cuisines.map((c) => text(c, 40)),
      area: f.mode === 'area' ? place(f.area) : null, friend: f.mode === 'mid' && f.friend ? text(f.friend) : null,
    },
  } });
};

// The next cards, using only your own filters.
// Places your friends already like tend to come sooner, so matches happen faster. So do places with a real picture. Chains tend to come later.
export const feed = async (me, { skip }) => {
  const friends = await friendIds(me._id);
  let c = me.filters.area ?? me.loc;
  if (me.filters.mode === 'mid' && friends.includes(me.filters.friend)) {
    const { loc } = await db.collection('users').findOne({ _id: me.filters.friend });
    c = { lat: (me.loc.lat + loc.lat) / 2, lng: (me.loc.lng + loc.lng) / 2 };
  }
  const seen = (await db.collection('swipes').find({ user: me._id, expires: live() }).project({ r: 1 }).toArray()).map((s) => s.r);
  const found = await db.collection('restaurants').find({
    _id: { $nin: [...seen, ...(Array.isArray(skip) ? skip.slice(0, 100).map(whole) : [])] },
    geo: { $geoWithin: { $centerSphere: [[c.lng, c.lat], me.filters.radius / 3959] } }, // miles to radians
    $or: [{ price: null }, { price: { $lte: me.filters.max } }],
    ...(me.filters.cuisines.length && { cuisine: { $in: me.filters.cuisines } }),
  }).project({ _id: 1, chain: 1, photoUrl: 1 }).toArray();
  const liked = new Set((await db.collection('swipes').find({ user: { $in: friends }, liked: true, expires: live() }).project({ r: 1 }).toArray()).map((s) => s.r));
  return found.map((r) => [-Math.log(1 - Math.random()) / ((liked.has(r._id) ? 2.5 : 1) * (r.chain ? 0.25 : 1) * (r.photoUrl ? 4 : 1)), r._id]).sort((a, b) => a[0] - b[0]).slice(0, 15).map((x) => x[1]);
};

// Turns likes shared with friends into matches. A match's ID is the pair plus the place, so the same one can't be made twice,
// even if both people swipe at the same moment.
export async function findMatches(me, friends) {
  if (!friends.length) return;
  const mine = (await db.collection('swipes').find({ user: me, liked: true, expires: live() }).toArray()).map((s) => s.r);
  const theirs = await db.collection('swipes').find({ user: { $in: friends }, r: { $in: mine }, liked: true, expires: live() }).toArray();
  for (const s of theirs) {
    const pair = pairOf(me, s.user), _id = `${pair}|${s.r}`;
    await db.collection('matches').deleteOne({ _id, expires: { $lte: new Date() } });
    const made = await db.collection('matches').updateOne({ _id }, { $setOnInsert: { pair, people: pair.split('|'), r: s.r, at: new Date(), expires: fromNow(DAY) } }, { upsert: true });
    if (made.upsertedCount) wake(s.user);
  }
}

export const swipe = async (me, { restaurant, liked }) => {
  const r = whole(restaurant);
  if (!await db.collection('restaurants').findOne({ _id: r }, { projection: { _id: 1 } })) throw new Say('That restaurant is no longer listed.');
  await db.collection('swipes').replaceOne({ _id: `${me._id}|${r}` }, { user: me._id, r, liked: liked === true, at: new Date(), expires: fromNow(DAY) }, { upsert: true });
  if (liked === true) await findMatches(me._id, await friendIds(me._id));
};

export const undo = async (me) => {
  const last = await db.collection('swipes').findOne({ user: me._id }, { sort: { at: -1 } });
  if (!last) return;
  if (await db.collection('matches').findOne({ people: me._id, r: last.r, expires: live() })) throw new Say('You already matched on that one.');
  await db.collection('swipes').deleteOne({ _id: last._id });
};

// Forgets your swipes and open matches. Places you've both picked, and dinners that are set, stay.
export const reset = async (me) => {
  const picks = await db.collection('picks').find({ people: me._id }).toArray();
  const agreed = picks.filter((p) => p.user === me._id && picks.some((q) => q.pair === p.pair && q.user !== me._id && q.r === p.r)).map((p) => `${p.pair}|${p.r}`);
  const gone = await db.collection('matches').find({ people: me._id, _id: { $nin: agreed } }).toArray();
  await db.collection('swipes').deleteMany({ user: me._id });
  await db.collection('matches').deleteMany({ _id: { $in: gone.map((m) => m._id) } });
  for (const m of gone) await db.collection('picks').deleteMany({ pair: m.pair, r: m.r });
  wake(...await friendIds(me._id));
};
