import { randomUUID } from 'node:crypto';
import { DAY, HOUR, Say, db, fromNow, text, whole } from './db.js';
import { mustBeFriends } from './friends.js';
import { wake } from './live.js';

// Each person picks one favorite per friend. When both picks are the same, that's the place.
// Then one suggests a time, the other says yes, and dinner is set.

const say = (pair, from, kind, more = {}) => db.collection('messages').insertOne({ _id: randomUUID(), pair, from, kind, at: new Date(), ...more });
const placeName = async (r) => (await db.collection('restaurants').findOne({ _id: r }))?.name ?? 'A restaurant';

export const pick = async (me, { friend, restaurant }) => {
  const pair = await mustBeFriends(me, friend), r = whole(restaurant);
  const found = await db.collection('matches').updateOne({ _id: `${pair}|${r}`, expires: { $gt: new Date() } }, { $max: { expires: fromNow(DAY) } });
  if (!found.matchedCount) throw new Say('That match has expired.');
  const old = await db.collection('picks').findOneAndReplace({ _id: `${pair}>${me._id}` }, { pair, people: pair.split('|'), user: me._id, r, at: new Date() }, { upsert: true });
  if (old?.r === r) return;
  await db.collection('times').deleteOne({ _id: pair, r: { $ne: r } }); // a new place needs a new time
  await say(pair, me._id, 'pick', { text: await placeName(r) });
  if (await db.collection('picks').countDocuments({ pair, r }) === 2) await db.collection('matches').updateOne({ _id: `${pair}|${r}` }, { $max: { expires: fromNow(7 * DAY) } });
  wake(friend);
};

export const suggestTime = async (me, { friend, when }) => {
  const pair = await mustBeFriends(me, friend), t = new Date(text(when, 40));
  if (!(t > new Date()) || t > fromNow(90 * DAY)) throw new Say('Choose a time that hasn’t passed.');
  const picks = await db.collection('picks').find({ pair }).toArray();
  if (picks.length !== 2 || picks[0].r !== picks[1].r) throw new Say('Pick the same place first.');
  await db.collection('times').replaceOne({ _id: pair }, { by: me._id, when: t, r: picks[0].r }, { upsert: true });
  await say(pair, me._id, 'time', { when: t });
  wake(friend);
};

export const acceptTime = async (me, { friend, when }) => {
  const pair = await mustBeFriends(me, friend);
  // Taking the suggestion away in one step means it can only be accepted once, and only as it was shown.
  const t = await db.collection('times').findOneAndDelete({ _id: pair, by: { $ne: me._id }, when: new Date(text(when, 40)) });
  if (!t) throw new Say('That time changed. Take another look.');
  await db.collection('dinners').insertOne({ _id: randomUUID(), pair, people: pair.split('|'), r: t.r, when: t.when, at: new Date() });
  await db.collection('picks').deleteMany({ pair });
  await db.collection('matches').deleteOne({ _id: `${pair}|${t.r}` });
  await say(pair, me._id, 'set', { text: await placeName(t.r), when: t.when });
  wake(friend);
};

export const cancelDinner = async (me, { id }) => {
  const d = await db.collection('dinners').findOneAndDelete({ _id: text(id), people: me._id, when: { $gt: fromNow(-3 * HOUR) } });
  if (!d) throw new Say('That dinner isn’t there anymore.');
  await say(d.pair, me._id, 'cancel', { text: await placeName(d.r), when: d.when });
  wake(...d.people);
};

export const messages = async (me, { friend }) => {
  const pair = await mustBeFriends(me, friend);
  const list = await db.collection('messages').find({ pair }).sort({ at: -1 }).limit(200).toArray();
  await db.collection('reads').updateOne({ _id: `${pair}>${me._id}` }, { $set: { pair, at: new Date() } }, { upsert: true });
  return list.reverse().map((m) => ({ id: m._id, mine: m.from === me._id, kind: m.kind, text: m.text ?? '', when: m.when ?? null, at: m.at }));
};

export const send = async (me, { friend, text: t }) => {
  const pair = await mustBeFriends(me, friend), body = text(t, 1000);
  if (!body) throw new Say('Type a message first.');
  await say(pair, me._id, 'text', { text: body });
  wake(friend);
  return messages(me, { friend });
};
