import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { makeApp } from './app.js';
import { connect, disconnect } from './db.js';
import { startLive } from './live.js';
import { loadRestaurants } from './restaurants.js';

const port = Number(process.env.PORT ?? 4000);
await connect();
console.log(`${(await loadRestaurants()).toLocaleString()} restaurants in the database`);
const server = createServer(makeApp());
startLive(server);
server.on('error', async (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Is the server already running in another window?` : e);
  await disconnect();
  process.exit(1);
});
server.listen(port, () => {
  const wifi = Object.values(networkInterfaces()).flat().find((n) => n?.family === 'IPv4' && !n.internal)?.address;
  console.log(`SwipeDine server is running at http://localhost:${port}${wifi ? ` and http://${wifi}:${port} on your Wi-Fi` : ''}. Press Ctrl+C to stop.`);
});
let stopping = false;
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => {
  if (stopping) return;
  stopping = true;
  await disconnect();
  process.exit(0);
});
