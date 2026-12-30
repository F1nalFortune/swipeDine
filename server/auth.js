import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { DAY, HOUR, Say, db, fromNow, text } from './db.js';

const derive = promisify(scrypt);
const sha = (s) => createHash('sha256').update(s).digest('hex');
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

// Passwords are never stored, only a slow one-way hash of them.
async function hashPassword(password) {
  const salt = randomBytes(16);
  return { salt: salt.toString('base64'), hash: (await derive(password, salt, 32, COST)).toString('base64') };
}
const nobody = await hashPassword(randomUUID()); // makes "no such email" take as long as "wrong password"
async function passwordFits(password, saved) {
  return timingSafeEqual(await derive(password, Buffer.from(saved.salt, 'base64'), 32, COST), Buffer.from(saved.hash, 'base64'));
}

const emailOf = (v) => {
  const e = text(v, 254).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(e)) throw new Say('Enter your email address.');
  return e;
};
const newPassword = (v) => {
  if (typeof v !== 'string' || v.length < 8) throw new Say('Your password needs at least 8 characters.');
  if (v.length > 200) throw new Say('That password is too long.');
  return v;
};
export const nameOf = (v) => {
  const n = text(v, 40);
  if (!n) throw new Say('Add your name.');
  return n;
};

async function logIn(user) {
  const token = randomBytes(32).toString('base64url');
  await db.collection('sessions').insertOne({ _id: sha(token), user, expires: fromNow(60 * DAY) }); // only a hash is stored
  return { token };
}

export async function whoIs(token) {
  if (!token) return null;
  const s = await db.collection('sessions').findOne({ _id: sha(token), expires: { $gt: new Date() } });
  return s && db.collection('users').findOne({ _id: s.user }, { projection: { pass: 0 } });
}

// These work without being logged in.
export const open = {
  async signUp({ name, email, password }) {
    const user = {
      _id: randomUUID(), email: emailOf(email), name: nameOf(name), pass: await hashPassword(newPassword(password)), photo: null,
      loc: { town: 'Stamford', lat: 41.053, lng: -73.539 },
      filters: { mode: 'me', radius: 15, max: 4, cuisines: [], area: null, friend: null }, createdAt: new Date(),
    };
    if (await db.collection('users').findOne({ email: user.email })) throw new Say('That email already has an account. Log in instead.');
    const base = user.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'diner';
    for (let i = 0; ; i++) {
      try {
        await db.collection('users').insertOne({ ...user, username: base + randomInt(1000, 10_000 * 10 ** Math.min(i, 4)) });
        return logIn(user._id);
      } catch (e) {
        if (e.code !== 11000 || i > 20) throw e;
        if (e.keyPattern?.email) throw new Say('That email already has an account. Log in instead.');
      }
    }
  },

  async signIn({ email, password }) {
    const u = await db.collection('users').findOne({ email: emailOf(email) });
    const fits = await passwordFits(text(password, 200) && password, u?.pass ?? nobody);
    if (!u || !fits) throw new Say('That email and password don’t match.');
    return logIn(u._id);
  },

  async sendReset({ email }) {
    const u = await db.collection('users').findOne({ email: emailOf(email) });
    if (process.env.NODE_ENV === 'production') throw new Say('Password reset isn’t set up yet.'); // connect an email service here before launch
    if (u) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      await db.collection('resets').replaceOne({ _id: u._id }, { hash: sha(u._id + code), tries: 0, expires: fromNow(HOUR / 4) }, { upsert: true });
      console.log(`Password reset code for ${u.email}: ${code}`);
    }
    return null;
  },

  async resetPassword({ email, code, password }) {
    const pass = newPassword(password);
    const u = await db.collection('users').findOne({ email: emailOf(email) });
    const r = u && await db.collection('resets').findOneAndUpdate({ _id: u._id, expires: { $gt: new Date() }, tries: { $lt: 5 } }, { $inc: { tries: 1 } });
    if (!r || r.hash !== sha(u._id + text(code, 20))) throw new Say('That code didn’t work. Check it, or ask for a new one.');
    await db.collection('resets').deleteOne({ _id: u._id });
    await db.collection('users').updateOne({ _id: u._id }, { $set: { pass: await hashPassword(pass) } });
    await db.collection('sessions').deleteMany({ user: u._id }); // logs out everywhere else
    return logIn(u._id);
  },
};

export const signOut = async (_me, _args, token) => { await db.collection('sessions').deleteOne({ _id: sha(token) }); return null; };
