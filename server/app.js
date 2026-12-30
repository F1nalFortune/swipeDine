import express from 'express';
import { rateLimit } from 'express-rate-limit';
import * as auth from './auth.js';
import { Say } from './db.js';
import * as dinners from './dinners.js';
import * as friends from './friends.js';
import * as google from './google.js';
import { restaurants } from './restaurants.js';
import { state } from './state.js';
import * as swiping from './swiping.js';

// Everything the app can ask for: POST /api/<name> with a JSON body.
// "changes" answer with the person's fresh state. "asks" answer with what was asked for.
const { saveProfile, savePicture, addFriend, answerFriend, removeFriend, blockUser } = friends;
const { saveSearch, swipe, undo, reset } = swiping;
const { pick, suggestTime, acceptTime, cancelDinner } = dinners;
const changes = { saveProfile, savePicture, addFriend, answerFriend, removeFriend, blockUser, saveSearch, swipe, undo, reset, pick, suggestTime, acceptTime, cancelDinner };
const asks = {
  state, restaurants, feed: swiping.feed, picture: friends.picture, messages: dinners.messages, send: dinners.send,
  livePhoto: google.livePhoto, liveDetails: google.liveDetails, signOut: auth.signOut, deleteAccount: friends.deleteAccount,
  user: async (me) => ({ id: me._id, email: me.email }),
};
const has = (o, k) => Object.hasOwn(o, k);

export function makeApp({ limits = true } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY)); // set to 1 behind a host like Render or Fly
  app.use((req, res, next) => {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'POST, GET', 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'OPTIONS') res.sendStatus(204); else next();
  });
  if (limits) {
    const slow = (minutes, limit) => rateLimit({ windowMs: minutes * 60_000, limit, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tries. Wait a few minutes.' } });
    app.use('/api', slow(1, 600));
    app.use(['/api/signUp', '/api/signIn', '/api/sendReset', '/api/resetPassword'], slow(15, 40));
    app.use('/api/addFriend', slow(60, 60));
  }
  app.use(express.json({ limit: '150kb' }));
  app.get('/', (_req, res) => res.send('SwipeDine server is running.'));

  app.post('/api/:name', async (req, res) => {
    const { name } = req.params, args = req.body && typeof req.body === 'object' ? req.body : {};
    try {
      if (has(auth.open, name)) return res.json(await auth.open[name](args));
      if (!has(changes, name) && !has(asks, name)) return res.status(404).json({ error: 'Update the app to do that.' });
      const token = (req.get('authorization') ?? '').replace(/^Bearer /, '');
      const me = await auth.whoIs(token);
      if (!me) return res.status(401).json({ error: 'Log in again.' });
      if (has(asks, name)) return res.json(await asks[name](me, args, token));
      await changes[name](me, args);
      res.json(await state(me));
    } catch (e) {
      if (e instanceof Say) return res.status(400).json({ error: e.message });
      console.error(name, e);
      res.status(500).json({ error: 'Something went wrong. Try again.' });
    }
  });
  app.use((err, _req, res, _next) => res.status(err.status ?? 500).json({ error: 'That didn’t go through. Try again.' }));
  return app;
}
