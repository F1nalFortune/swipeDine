import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';

// Set MONGODB_URI to use your own MongoDB, such as a free MongoDB Atlas cluster.
// Without it, a private MongoDB runs on this computer and keeps its files in server/.data.
export let db;
let client, local;

export async function connect({ uri = process.env.MONGODB_URI, folder = fileURLToPath(new URL('.data', import.meta.url)) } = {}) {
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server-core');
    mkdirSync(folder, { recursive: true });
    console.log('Starting a local MongoDB. The first time, it downloads MongoDB, which can take a few minutes.');
    local = await MongoMemoryServer.create({ instance: { dbPath: folder, storageEngine: 'wiredTiger', dbName: 'swipedine' } });
    uri = local.getUri();
  }
  client = new MongoClient(uri);
  await client.connect();
  db = client.db(process.env.MONGODB_DB ?? 'swipedine');
  await Promise.all([
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('users').createIndex({ username: 1 }, { unique: true }),
    db.collection('friendships').createIndex({ people: 1 }),
    db.collection('restaurants').createIndex({ geo: '2dsphere' }),
    db.collection('swipes').createIndex({ user: 1, at: -1 }),
    db.collection('swipes').createIndex({ r: 1, liked: 1 }),
    db.collection('matches').createIndex({ people: 1 }),
    db.collection('messages').createIndex({ pair: 1, at: 1 }),
    db.collection('dinners').createIndex({ people: 1, when: -1 }),
    // MongoDB deletes these by itself once "expires" has passed.
    ...['sessions', 'resets', 'swipes', 'matches'].map((c) => db.collection(c).createIndex({ expires: 1 }, { expireAfterSeconds: 0 })),
  ]);
  return db;
}

export async function disconnect() {
  await client?.close();
  await local?.stop({ doCleanup: false }); // keep the files
  local = undefined;
}

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const fromNow = (ms) => new Date(Date.now() + ms);

// An error whose message is meant for the person using the app.
export class Say extends Error {}

// Checks what the app sent. MongoDB treats objects as query operators, so nothing but the expected type gets through.
export const text = (v, max = 200) => {
  if (typeof v !== 'string' || v.length > max) throw new Say('That didn’t look right. Try again.');
  return v.trim();
};
export const whole = (v) => {
  if (!Number.isSafeInteger(v)) throw new Say('That didn’t look right. Try again.');
  return v;
};
export const pairOf = (a, b) => [a, b].sort().join('|');
