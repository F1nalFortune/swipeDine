import { WebSocketServer } from 'ws';
import { whoIs } from './auth.js';

// Keeps a line open to each phone. When something changes, it says "wake" and the app asks for the latest.
const lines = new Map(); // user id -> set of connections

export function wake(...users) {
  for (const u of users) for (const ws of lines.get(u) ?? []) if (ws.readyState === ws.OPEN) ws.send('wake');
}

export function startLive(server) {
  const wss = new WebSocketServer({ server, path: '/live', maxPayload: 1000 });
  wss.on('connection', (ws) => {
    const hurry = setTimeout(() => ws.close(), 10_000); // must log in within 10 seconds
    ws.on('error', () => {});
    ws.once('message', async (token) => {
      const user = await whoIs(String(token)).catch(() => null);
      clearTimeout(hurry);
      if (!user || ws.readyState !== ws.OPEN) return ws.close();
      if (!lines.has(user._id)) lines.set(user._id, new Set());
      lines.get(user._id).add(ws);
      ws.alive = true;
      ws.on('pong', () => { ws.alive = true; });
      ws.on('close', () => { lines.get(user._id)?.delete(ws); });
      ws.send('ready');
    });
  });
  const check = setInterval(() => { // drops phones that have gone away
    for (const ws of wss.clients) {
      if (ws.alive === false) ws.terminate();
      else if (ws.alive) { ws.alive = false; ws.ping(); }
    }
  }, 30_000);
  wss.on('close', () => clearInterval(check));
  return wss;
}
