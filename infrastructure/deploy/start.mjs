// Starts TicketPay as one container for a hosted demo (Railway, Render, any Docker host):
//   1. applies database migrations,
//   2. seeds demo data into an empty database when SEED_DEMO_DATA=true,
//   3. runs the API on API_PORT (private, default 4000) and the web app on PORT (public, default 3000).
// The browser only talks to the web app, which forwards /v1 and /media to the API (same-origin mode).
// If either process stops, the other is stopped too, so the host restarts the whole container.
import { spawn, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const webPort = process.env.PORT || '3000';
// Fixed: the web app's /v1 and /media forwarding to http://localhost:4000 is set when the image is built.
const apiPort = '4000';
if (process.env.API_PORT && process.env.API_PORT !== apiPort) console.warn(`[start] Ignoring API_PORT=${process.env.API_PORT}: the API always runs on ${apiPort} inside this container.`);
if (webPort === apiPort) {
  console.error(`PORT is ${webPort}, which the API uses inside the container. Remove PORT and let the host set it, or use 3000.`);
  process.exit(1);
}
const env = { ...process.env, API_PORT: apiPort, API_INTERNAL_URL: `http://localhost:${apiPort}` };

function step(label, args) {
  console.log(`[start] ${label}`);
  const r = spawnSync('pnpm', args, { cwd: root, env, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`[start] ${label} failed (exit ${r.status}).`);
    process.exit(r.status ?? 1);
  }
}

step('Applying database migrations', ['--filter', '@ticketpay/database', 'migrate:deploy']);
if (process.env.SEED_DEMO_DATA === 'true') step('Seeding demo data if the database is empty', ['--filter', '@ticketpay/database', 'seed:if-empty']);

const children = [
  spawn('node', ['dist/main.js'], { cwd: resolve(root, 'apps/api'), env, stdio: 'inherit' }),
  // Next's own launcher, not `pnpm exec`, which would keep another ~90 MB process alive.
  spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', webPort, '-H', '0.0.0.0'], { cwd: resolve(root, 'apps/web'), env, stdio: 'inherit' }),
];
console.log(`[start] API on ${apiPort} (private), web on ${webPort} (public)`);

let stopping = false;
let exitCode = 0;
function stopAll(code) {
  if (stopping) return;
  stopping = true;
  exitCode = code;
  for (const c of children) if (c.exitCode === null) c.kill('SIGTERM');
  setTimeout(() => process.exit(exitCode), 5000).unref();
}
for (const c of children) {
  c.on('exit', (code, signal) => {
    if (!stopping) console.error(`[start] a process stopped (${signal ?? `exit ${code}`}); stopping the container.`);
    stopAll(code || 1);
    if (children.every((x) => x.exitCode !== null || x.signalCode !== null)) process.exit(exitCode);
  });
}
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => stopAll(0));
