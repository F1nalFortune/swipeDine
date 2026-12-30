import { Binary } from 'mongodb';
import { nameOf } from './auth.js';
import { Say, db, pairOf, text } from './db.js';
import { wake } from './live.js';
import { findMatches } from './swiping.js';

const users = () => db.collection('users');
const friendships = () => db.collection('friendships');
const other = (f, me) => f.people.find((p) => p !== me);

export async function friendIds(me) {
  return (await friendships().find({ people: me, accepted: true }).toArray()).map((f) => other(f, me));
}
export async function mustBeFriends(me, id) {
  const pair = pairOf(me._id, text(id));
  if (!await friendships().findOne({ _id: pair, accepted: true })) throw new Say('You’re not friends anymore.');
  return pair;
}
const handle = (v) => text(v, 60).replace(/^@/, '').toLowerCase();

// Clears everything two people share. Reported chats are kept so you can review them.
async function part(me, id, keepChat = false) {
  const pair = pairOf(me, id);
  await friendships().deleteOne({ _id: pair });
  await Promise.all([
    db.collection('matches').deleteMany({ pair }), db.collection('picks').deleteMany({ pair }), db.collection('times').deleteOne({ _id: pair }),
    db.collection('reads').deleteMany({ pair }), db.collection('dinners').deleteMany({ pair }), keepChat ? null : db.collection('messages').deleteMany({ pair }),
  ]);
  wake(id);
}

export const saveProfile = async (me, { name, username }) => {
  const u = handle(username);
  if (!/^[a-z0-9_]{3,20}$/.test(u)) throw new Say('Usernames need 3 to 20 letters, numbers or underscores.');
  try {
    await users().updateOne({ _id: me._id }, { $set: { name: nameOf(name), username: u } });
  } catch (e) {
    if (e.code === 11000) throw new Say('That username is taken.');
    throw e;
  }
  wake(...await friendIds(me._id));
};

// Pictures arrive as small square JPEGs and are kept in MongoDB.
export const savePicture = async (me, { jpeg }) => {
  if (jpeg === null) {
    await db.collection('pictures').deleteOne({ _id: me._id });
    await users().updateOne({ _id: me._id }, { $set: { photo: null } });
  } else {
    const b = Buffer.from(typeof jpeg === 'string' ? jpeg : '', 'base64');
    if (b.length < 4 || b.length > 90_000 || b[0] !== 0xff || b[1] !== 0xd8) throw new Say('That picture didn’t work. Try another one.');
    await db.collection('pictures').replaceOne({ _id: me._id }, { jpeg: new Binary(b) }, { upsert: true });
    await users().updateOne({ _id: me._id }, { $set: { photo: Date.now() } });
  }
  wake(...await friendIds(me._id));
};

// You can load your own picture, a friend's, and that of someone who asked to be your friend.
export const picture = async (me, { id }) => {
  const who = text(id);
  const ok = who === me._id || await friendships().findOne({ _id: pairOf(me._id, who), $or: [{ accepted: true }, { askedBy: who }] });
  const p = ok && await db.collection('pictures').findOne({ _id: who });
  return p ? Buffer.from(p.jpeg.buffer).toString('base64') : null;
};

// Asks someone to be friends, or accepts if they already asked. Needs their exact username, so nobody can browse people.
export const addFriend = async (me, { username }) => {
  const u = await users().findOne({ username: handle(username) });
  if (u?._id === me._id) throw new Say('That’s you. Enter a friend’s username.');
  if (!u || await db.collection('blocks').findOne({ _id: `${u._id}>${me._id}` })) throw new Say('No one has that username. Check the spelling.');
  await db.collection('blocks').deleteOne({ _id: `${me._id}>${u._id}` }); // adding someone undoes your own block
  if (await friendships().countDocuments({ askedBy: me._id, accepted: false }) >= 50) throw new Say('You have a lot of requests waiting. Try again once some are answered.');
  const pair = pairOf(me._id, u._id);
  const f = await friendships().findOneAndUpdate({ _id: pair }, { $setOnInsert: { people: [me._id, u._id].sort(), askedBy: me._id, accepted: false, at: new Date() } }, { upsert: true, returnDocument: 'after' });
  if (f.accepted) throw new Say('You’re already friends.');
  if (f.askedBy === u._id) return answerFriend(me, { id: u._id, ok: true });
  wake(u._id);
};

export const answerFriend = async (me, { id, ok }) => {
  const who = text(id);
  const ask = { _id: pairOf(me._id, who), askedBy: who, accepted: false };
  if (ok === true) {
    const r = await friendships().updateOne(ask, { $set: { accepted: true, at: new Date() } });
    if (!r.matchedCount) throw new Say('That request is no longer there.');
    await findMatches(me._id, [who]);
  } else await friendships().deleteOne(ask);
  wake(who);
};

export const removeFriend = async (me, { id }) => { await part(me._id, text(id)); }; // also takes back a request

// A blocked person can't find you or ask again.
export const blockUser = async (me, { id, report }) => {
  const who = text(id);
  if (who === me._id) throw new Say('You can’t block yourself.');
  await db.collection('blocks').updateOne({ _id: `${me._id}>${who}` }, { $set: { blocker: me._id, blocked: who, at: new Date() }, ...(report === true ? { $max: { reported: true } } : { $setOnInsert: { reported: false } }) }, { upsert: true });
  await part(me._id, who, report === true);
};

export const deleteAccount = async (me) => {
  const all = await friendships().find({ people: me._id }).toArray();
  await users().deleteOne({ _id: me._id });
  for (const f of all) await part(me._id, other(f, me._id));
  await Promise.all([
    db.collection('swipes').deleteMany({ user: me._id }), db.collection('pictures').deleteOne({ _id: me._id }),
    db.collection('sessions').deleteMany({ user: me._id }), db.collection('resets').deleteOne({ _id: me._id }),
    db.collection('blocks').deleteMany({ $or: [{ blocker: me._id }, { blocked: me._id }] }),
  ]);
  return null;
};
