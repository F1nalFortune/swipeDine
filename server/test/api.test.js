// Runs the whole server against a real, temporary MongoDB. Run with: npm test
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import WebSocket from 'ws';
import { makeApp } from '../app.js';
import { connect, db, disconnect } from '../db.js';
import { startLive } from '../live.js';
import { loadRestaurants } from '../restaurants.js';

const SAMPLE = new URL('restaurants.json', import.meta.url); // invented places around New Haven, so tests don't change with the real list
let server, live, url, folder;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]).toString('base64');
const NH = { town: 'New Haven', lat: 41.308, lng: -72.928 }, FF = { town: 'Fairfield', lat: 41.141, lng: -73.264 };
const filters = (o) => ({ mode: 'me', radius: 15, max: 4, cuisines: [], area: null, friend: null, ...o });
const hours = (n) => new Date(Date.now() + n * 3_600_000).toISOString();

const raw = async (name, body, token) => {
  const r = await fetch(`${url}/api/${name}`, { method: 'POST', body: JSON.stringify(body ?? {}), headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) } });
  return { status: r.status, body: await r.json() };
};
const person = async (name) => {
  const { body } = await raw('signUp', { name, email: `${name}@Example.com`, password: 'correct horse' });
  const call = async (n, a) => { const r = await raw(n, a, body.token); if (r.status !== 200) throw new Error(r.body.error); return r.body; };
  const s = await call('state');
  return { token: body.token, call, id: s.me.id, username: s.me.username };
};
const friends = async (a, b) => { await a.call('addFriend', { username: b.username }); return b.call('answerFriend', { id: a.id, ok: true }); };
const no = (p, re) => assert.rejects(p, re);

before(async () => {
  folder = mkdtempSync(join(tmpdir(), 'swipedine-'));
  await connect({ folder });
  assert.ok(await loadRestaurants(SAMPLE) > 0);
  assert.ok(await loadRestaurants(SAMPLE) > 0); // a second start changes nothing
  server = createServer(makeApp({ limits: false }));
  live = startLive(server);
  await new Promise((r) => server.listen(0, r));
  url = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { live.close(); server.closeAllConnections(); server.close(); await disconnect(); rmSync(folder, { recursive: true, force: true }); });

test('accounts', async () => {
  const { body } = await raw('signUp', { name: 'Kim', email: 'kim@example.com', password: 'correct horse' });
  assert.equal((await raw('signUp', { name: 'K', email: 'KIM@example.com', password: 'correct horse' })).status, 400);
  assert.match((await raw('signUp', { name: 'K', email: 'k@example.com', password: 'short' })).body.error, /8 characters/);
  assert.match((await raw('signIn', { email: 'kim@example.com', password: 'wrong horse' })).body.error, /don’t match/);
  assert.match((await raw('signIn', { email: 'who@example.com', password: 'wrong horse' })).body.error, /don’t match/);
  assert.equal((await raw('signIn', { email: { $ne: null }, password: { $ne: null } })).status, 400); // no query tricks
  assert.equal((await raw('state')).status, 401);
  assert.equal((await raw('state', {}, 'made-up')).status, 401);
  assert.equal((await raw('constructor', {}, body.token)).status, 404);
  const u = await db.collection('users').findOne({ email: 'kim@example.com' });
  assert.ok(!JSON.stringify(u).includes('correct horse'));
  assert.ok(!(await db.collection('sessions').findOne({ _id: body.token })));

  const log = console.log; let code; console.log = (m) => { code = String(m).match(/\d{6}$/)?.[0]; };
  await raw('sendReset', { email: 'kim@example.com' }); console.log = log;
  assert.equal((await raw('resetPassword', { email: 'kim@example.com', code: '000', password: 'new password' })).status, 400);
  assert.equal((await raw('resetPassword', { email: 'kim@example.com', code, password: 'new password' })).status, 200);
  assert.equal((await raw('state', {}, body.token)).status, 401); // old logins end
  const again = (await raw('signIn', { email: 'kim@example.com', password: 'new password' })).body.token;
  await raw('signOut', {}, again);
  assert.equal((await raw('state', {}, again)).status, 401);
});

test('friends, pictures and blocking', async () => {
  const [sam, alex, eve] = [await person('Sam'), await person('Alex'), await person('Eve')];
  await sam.call('saveProfile', { name: 'Sam', username: '@Sam_B' });
  await no(alex.call('saveProfile', { name: 'Alex', username: 'sam_b' }), /taken/);
  await no(alex.call('saveProfile', { name: 'Alex', username: 'a b' }), /3 to 20/);
  let s = await sam.call('savePicture', { jpeg: JPEG });
  assert.ok(s.me.photo);
  await no(sam.call('savePicture', { jpeg: 'aGVsbG8=' }), /didn’t work/);
  assert.equal(await alex.call('picture', { id: sam.id }), null);

  await no(sam.call('addFriend', { username: 'sam_b' }), /That’s you/);
  await no(sam.call('addFriend', { username: 'nobody' }), /No one has/);
  s = await sam.call('addFriend', { username: alex.username });
  assert.equal(s.sent[0].name, 'Alex'); assert.equal(s.friends.length, 0);
  await no(sam.call('answerFriend', { id: alex.id, ok: true }), /no longer/);
  s = await alex.call('state');
  assert.equal(s.asks[0].name, 'Sam'); assert.equal(s.asks[0].loc, undefined);
  assert.equal(await alex.call('picture', { id: sam.id }), JPEG);
  await no(alex.call('messages', { friend: sam.id }), /not friends/);
  s = await alex.call('answerFriend', { id: sam.id, ok: true });
  assert.deepEqual(s.friends.map((f) => f.name), ['Sam']);
  await no(sam.call('addFriend', { username: alex.username }), /already friends/);

  await eve.call('addFriend', { username: 'sam_b' }); // both ask = friends
  s = await sam.call('addFriend', { username: eve.username });
  assert.equal(s.friends.length, 2);
  await eve.call('send', { friend: sam.id, text: 'something rude' });
  s = await sam.call('blockUser', { id: eve.id, report: true });
  assert.equal(s.friends.length, 1);
  await no(eve.call('addFriend', { username: 'sam_b' }), /No one has/);
  assert.equal((await db.collection('blocks').findOne({ blocker: sam.id })).reported, true);
  assert.equal(await db.collection('messages').countDocuments({ from: eve.id }), 1); // kept for review
  s = await sam.call('addFriend', { username: eve.username });
  assert.equal(s.sent.length, 1);
  s = await sam.call('removeFriend', { id: eve.id });
  assert.equal(s.sent.length, 0);
});

test('swiping, filters and matches', async () => {
  const [sam, alex] = [await person('Sam2'), await person('Alex2')];
  await sam.call('saveSearch', { loc: NH, filters: filters() });
  const deck = await sam.call('feed', { skip: [] });
  assert.equal(deck.length, 15);
  assert.ok(!(await sam.call('feed', { skip: deck })).some((r) => deck.includes(r)));
  await alex.call('saveSearch', { loc: FF, filters: filters({ mode: 'area', area: NH, cuisines: ['Pizza', 'Italian'] }) });
  const theirs = await alex.call('feed', {});
  const info = await alex.call('restaurants', { ids: theirs });
  assert.ok(info.length > 1 && info.every((r) => ['Pizza', 'Italian'].includes(r.cuisine)));
  assert.ok(info[0].sample.includes('rating') && info[0].geo === undefined);
  await no(sam.call('saveSearch', { loc: NH, filters: filters({ mode: 'area' }) }), /starting point/);
  await no(sam.call('saveSearch', { loc: NH, filters: filters({ cuisines: [{ $gt: '' }] }) }), /look right/);
  await no(sam.call('swipe', { restaurant: 999999, liked: true }), /no longer listed/);

  const [x, y] = theirs;
  await sam.call('swipe', { restaurant: x, liked: true }); // before being friends
  await alex.call('swipe', { restaurant: x, liked: true });
  let s = await friends(sam, alex);
  assert.deepEqual(s.matches.map((m) => m.restaurant), [x]);
  await sam.call('swipe', { restaurant: y, liked: true });
  s = await alex.call('state');
  assert.equal(s.matches.length, 1); assert.equal(s.saved, 1); // a one-sided yes stays secret
  await sam.call('undo');
  await no(sam.call('undo'), /already matched/);

  // both say yes at the same moment, many times over: always exactly one match each
  const both = deck.filter((r) => r !== x && r !== y).slice(0, 8);
  await Promise.all(both.flatMap((r) => [sam.call('swipe', { restaurant: r, liked: true }), alex.call('swipe', { restaurant: r, liked: true })]));
  s = await sam.call('state');
  assert.equal(s.matches.length, 9);

  await sam.call('saveSearch', { loc: NH, filters: filters({ mode: 'mid', radius: 5, friend: alex.id }) });
  await alex.call('saveSearch', { loc: FF, filters: filters() });
  const mids = await sam.call('restaurants', { ids: await sam.call('feed', {}) });
  assert.ok(mids.length && mids.every((r) => r.town === 'Milford'));

  s = await sam.call('reset');
  assert.equal(s.matches.length, 0); assert.equal(s.saved, 0);
  await alex.call('swipe', { restaurant: y, liked: true }); await sam.call('swipe', { restaurant: y, liked: true });
  await db.collection('swipes').updateMany({}, { $set: { expires: new Date(0) } }); await db.collection('matches').updateMany({}, { $set: { expires: new Date(0) } });
  s = await sam.call('state');
  assert.equal(s.saved, 0); assert.equal(s.matches.length, 0); // a day later
  await alex.call('swipe', { restaurant: y, liked: true });
  assert.equal((await sam.call('swipe', { restaurant: y, liked: true })).matches.length, 1); // and they can match on it again
});

test('favorites, chat, times and dinner', async () => {
  const [sam, alex, eve] = [await person('Sam3'), await person('Alex3'), await person('Eve3')];
  await friends(sam, alex); await friends(sam, eve);
  const [x, y] = await sam.call('feed', {});
  for (const r of [x, y]) for (const p of [sam, alex, eve]) await p.call('swipe', { restaurant: r, liked: true });
  const f = async (p, o) => (await p.call('state')).friends.find((q) => q.id === o.id);

  await no(sam.call('pick', { friend: alex.id, restaurant: 1e6 }), /expired/);
  await sam.call('pick', { friend: alex.id, restaurant: x });
  assert.equal((await f(alex, sam)).theirPick, x); assert.equal((await f(eve, sam)).theirPick, null);
  await alex.call('pick', { friend: sam.id, restaurant: y });
  await no(sam.call('suggestTime', { friend: alex.id, when: hours(24) }), /same place/);
  await alex.call('pick', { friend: sam.id, restaurant: x });
  let me = await f(sam, alex);
  assert.equal(me.myPick, me.theirPick);
  let s = await sam.call('reset'); // keeps what you've agreed on
  assert.deepEqual(s.matches.filter((m) => m.friend === alex.id).map((m) => m.restaurant), [x]);

  await no(sam.call('suggestTime', { friend: alex.id, when: hours(-1) }), /hasn’t passed/);
  const when = hours(24), later = hours(26);
  await sam.call('suggestTime', { friend: alex.id, when });
  await no(sam.call('acceptTime', { friend: alex.id, when }), /changed/); // not your own
  await alex.call('suggestTime', { friend: sam.id, when: later });
  await no(alex.call('acceptTime', { friend: sam.id, when }), /changed/); // out of date
  const two = await Promise.allSettled([sam.call('acceptTime', { friend: alex.id, when: later }), sam.call('acceptTime', { friend: alex.id, when: later })]);
  assert.equal(two.filter((r) => r.status === 'fulfilled').length, 1); // accepted once
  s = await alex.call('state');
  assert.equal(s.dinners.length, 1); assert.equal(s.dinners[0].when, later); assert.equal(s.dinners[0].restaurant, x); assert.ok(s.dinners[0].upcoming);
  assert.equal((await eve.call('state')).dinners.length, 0);

  await sam.call('messages', { friend: alex.id });
  await alex.call('send', { friend: sam.id, text: ' See you there! ' });
  assert.equal((await f(sam, alex)).unread, 1);
  const chat = await sam.call('messages', { friend: alex.id });
  assert.deepEqual(chat.map((m) => m.kind), ['pick', 'pick', 'pick', 'time', 'time', 'set', 'text']);
  assert.equal(chat.at(-1).text, 'See you there!'); assert.equal(chat.at(-1).mine, false);
  assert.equal((await f(sam, alex)).unread, 0);
  await no(sam.call('send', { friend: alex.id, text: '  ' }), /Type a message/);
  await no(eve.call('send', { friend: alex.id, text: 'hi' }), /not friends/);
  await no(eve.call('messages', { friend: alex.id }), /not friends/);
  await no(eve.call('cancelDinner', { id: s.dinners[0].id }), /isn’t there/);
  s = await alex.call('cancelDinner', { id: s.dinners[0].id });
  assert.equal(s.dinners.length, 0);

  // deleting an account leaves nothing behind
  assert.equal(await sam.call('deleteAccount'), null);
  assert.equal((await raw('state', {}, sam.token)).status, 401);
  assert.equal((await alex.call('state')).friends.length, 0);
  for (const c of ['users', 'pictures']) assert.equal(await db.collection(c).countDocuments({ _id: sam.id }), 0);
  assert.equal(await db.collection('messages').countDocuments({ from: sam.id }), 0);
});

test('live wake-ups, and no sample data in production', async () => {
  const [sam, alex] = [await person('Sam4'), await person('Alex4')];
  await friends(sam, alex);
  const ws = new WebSocket(url.replace('http', 'ws') + '/live');
  const heard = []; ws.on('message', (m) => heard.push(String(m)));
  await new Promise((r) => ws.once('open', r)); ws.send(sam.token);
  while (!heard.length) await new Promise((r) => setTimeout(r, 10));
  await alex.call('send', { friend: sam.id, text: 'hi' });
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(heard, ['ready', 'wake']); ws.close();
  const bad = new WebSocket(url.replace('http', 'ws') + '/live');
  await new Promise((r) => bad.once('open', r)); bad.send('made-up');
  await new Promise((r) => bad.once('close', r));

  assert.equal(await sam.call('livePhoto', { restaurant: 1 }), null);
  process.env.NODE_ENV = 'production';
  await loadRestaurants(SAMPLE);
  const [r] = await sam.call('restaurants', { ids: [1] });
  assert.equal(r.rating, null); assert.deepEqual(r.sample, []);
  assert.match((await raw('sendReset', { email: 'x@example.com' })).body.error, /isn’t set up/);
  delete process.env.NODE_ENV;
});
