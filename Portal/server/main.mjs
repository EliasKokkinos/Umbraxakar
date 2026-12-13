// Starts the Portal.
//
//   Umbrel (Docker):  DATA_DIR=/data HOST=0.0.0.0 PORT=7404 node server/main.mjs
//   Dev preview:      PORTAL_DEV=1 node server/main.mjs     (loopback only; see dev.mjs)
import { mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPortal } from './app.mjs';
import { readConfig } from './config.mjs';
import { DEV_EMAIL, devSnapshot } from './dev.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.PORT ?? 7404);
const DATA_DIR = process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : process.env.PORTAL_DEV === '1' ? null : resolve(join(here, '..', '.data'));
const log = (m) => console.log(m);

// Dev mode only by an explicit PORTAL_DEV=1, and never on an address anyone else can reach.
let dev = null;
if (process.env.PORTAL_DEV !== undefined && process.env.PORTAL_DEV !== '') {
  if (process.env.PORTAL_DEV !== '1') {
    console.error('PORTAL_DEV must be exactly 1 to turn the dev preview on. Refusing to start.');
    process.exit(1);
  }
  if (!['127.0.0.1', '::1', 'localhost'].includes(HOST)) {
    console.error(`PORTAL_DEV=1 fakes the signed-in user. It runs on loopback only, not on ${HOST}. Refusing to start.`);
    process.exit(1);
  }
  const { config } = await readConfig({ dataDir: DATA_DIR, env: process.env });
  dev = { email: process.env.PORTAL_DEV_EMAIL?.trim().toLowerCase() || DEV_EMAIL, snapshot: devSnapshot(config.publicDomain) };
}

if (DATA_DIR) await mkdir(DATA_DIR, { recursive: true }).catch(() => {});

const server = await startPortal({ host: HOST, port: PORT, dataDir: DATA_DIR ?? undefined, dev, log });
if (dev) {
  log(`Portal DEV PREVIEW on http://${HOST}:${PORT}/  (fake user ${dev.email}; try ?as=player@example.com)`);
} else {
  const { config, problems } = await readConfig({ dataDir: DATA_DIR, env: process.env });
  log(`Portal on http://${HOST}:${PORT}/  (config: ${DATA_DIR})`);
  if (!config.ready) log(`Not configured yet: ${problems.join(' ')} (README.md, "Configuring it")`);
}

const stop = () => server.close(() => process.exit(0));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
