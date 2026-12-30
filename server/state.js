import { DAY, HOUR, db, fromNow } from './db.js';

// Everything the app shows one person.
export async function state({ _id: id }) {
  const me = await db.collection('users').findOne({ _id: id });
  const all = await db.collection('friendships').find({ people: id }).sort({ at: 1 }).toArray();
  const them = (f) => f.people.find((p) => p !== id);
  const people = new Map((await db.collection('users').find({ _id: { $in: all.map(them) } }).toArray()).map((u) => [u._id, u]));
  const mine = all.filter((f) => f.accepted && people.has(them(f)));
  const pairs = mine.map((f) => f._id);
  const [saved, matches, picks, times, reads, dinners] = await Promise.all([
    db.collection('swipes').countDocuments({ user: id, expires: { $gt: new Date() } }),
    db.collection('matches').find({ pair: { $in: pairs }, expires: { $gt: new Date() } }).sort({ at: -1, _id: 1 }).toArray(),
    db.collection('picks').find({ pair: { $in: pairs } }).toArray(),
    db.collection('times').find({ _id: { $in: pairs }, when: { $gt: new Date() } }).toArray(),
    db.collection('reads').find({ _id: { $in: pairs.map((p) => `${p}>${id}`) } }).toArray(),
    db.collection('dinners').find({ pair: { $in: pairs }, when: { $gt: fromNow(-365 * DAY) } }).sort({ when: -1 }).limit(100).toArray(),
  ]);
  const liveMatch = new Set(matches.map((m) => m._id));
  const unread = await Promise.all(pairs.map((pair) => db.collection('messages').countDocuments({ pair, from: { $ne: id }, kind: 'text', at: { $gt: reads.find((r) => r.pair === pair)?.at ?? new Date(0) } }, { limit: 99 })));
  const card = (u, withPhoto = true) => ({ id: u._id, name: u.name, username: u.username, photo: withPhoto ? u.photo : null });
  const pickOf = (pair, who) => picks.find((p) => p.pair === pair && p.user === who && liveMatch.has(`${pair}|${p.r}`))?.r ?? null;

  return {
    me: card(me), loc: me.loc, filters: me.filters, saved,
    friends: mine.map((f, i) => {
      const u = people.get(them(f)), t = times.find((x) => x._id === f._id);
      return { ...card(u), loc: u.loc, unread: unread[i], myPick: pickOf(f._id, id), theirPick: pickOf(f._id, u._id), time: t ? { when: t.when, mine: t.by === id } : null };
    }).sort((a, b) => a.name.localeCompare(b.name)),
    asks: all.filter((f) => !f.accepted && f.askedBy !== id && people.has(f.askedBy)).map((f) => card(people.get(f.askedBy))),
    sent: all.filter((f) => !f.accepted && f.askedBy === id && people.has(them(f))).map((f) => card(people.get(them(f)), false)),
    matches: matches.map((m) => ({ id: m._id, friend: m.people.find((p) => p !== id), restaurant: m.r, at: m.at })),
    dinners: dinners.map((d) => ({ id: d._id, friend: d.people.find((p) => p !== id), restaurant: d.r, when: d.when, upcoming: d.when > fromNow(-3 * HOUR) })),
  };
}
