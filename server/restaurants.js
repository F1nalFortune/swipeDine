import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { db, whole } from './db.js';

// Puts data/restaurants.json into MongoDB when the file has changed. The notebooks write that file.
export async function loadRestaurants(file = new URL('data/restaurants.json', import.meta.url)) {
  const raw = readFileSync(file, 'utf8');
  const live = process.env.NODE_ENV === 'production';
  const hash = createHash('sha256').update(raw + live).digest('hex');
  const c = db.collection('restaurants');
  if ((await db.collection('meta').findOne({ _id: 'restaurants' }))?.hash !== hash) {
    const { invented, restaurants } = JSON.parse(raw);
    // Made-up ratings, prices and hours are for testing only, so a live server leaves them out.
    if (live) for (const r of restaurants) { for (const k of r.sample ?? []) r[k] = null; r.sample = []; }
    const jobs = restaurants.map(({ id, ...r }) => ({ updateOne: { filter: { _id: id }, update: { $set: { ...r, invented: !!invented, geo: { type: 'Point', coordinates: [r.lng, r.lat] } } }, upsert: true } }));
    for (let i = 0; i < jobs.length; i += 1000) await c.bulkWrite(jobs.slice(i, i + 1000), { ordered: false });
    await c.deleteMany({ _id: { $nin: restaurants.map((r) => r.id) } });
    await db.collection('meta').updateOne({ _id: 'restaurants' }, { $set: { hash } }, { upsert: true });
  }
  return c.countDocuments();
}

export const restaurants = async (_me, { ids }) => {
  const list = await db.collection('restaurants').find({ _id: { $in: (Array.isArray(ids) ? ids : []).slice(0, 200).map(whole) } }).project({ geo: 0, placeId: 0, invented: 0 }).toArray();
  return list.map(({ _id, ...r }) => ({ id: _id, ...r }));
};
