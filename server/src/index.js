import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import './db.js';
import { seedGymMachines } from './catalogue.js';
import authRoutes from './auth.js';
import oauthRoutes from './oauth.js';
import machineRoutes from './machines.js';
import workoutRoutes from './workouts.js';
import bodyRoutes from './body.js';
import profileRoutes from './profile.js';

const PORT = Number(process.env.PORT || 3930);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 3931);
const STATIC_DIR = resolve(process.env.STATIC_DIR || './public');
const TLS_CERT = process.env.TLS_CERT || '/data/tls/cert.pem';
const TLS_KEY = process.env.TLS_KEY || '/data/tls/key.pem';

// Origins used by the Tauri shells on desktop, Android and iOS.
const APP_ORIGINS = ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost', 'http://localhost:1420'];
// Cloudflare's edge addresses (https://www.cloudflare.com/ips/), which "cloudflare" in TRUST_PROXY stands for.
const CLOUDFLARE_IPS = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
];
// Whose X-Forwarded-For to believe for the client IP (used to slow down password guessing): a list of the proxies
// in front of the server, e.g. "172.17.0.1,cloudflare" for a reverse proxy (as this container sees it) behind Cloudflare.
// Only those hops are believed, so nobody can dodge the limit by sending a fake X-Forwarded-For.
// "false" (the default) believes nobody; "true" believes anybody, so only use it where nobody else can reach the server.
const TRUST_PROXY = (() => {
  const v = (process.env.TRUST_PROXY || 'false').trim();
  if (v === 'true' || v === 'false') return v === 'true';
  return v.split(',').map((s) => s.trim()).filter(Boolean).flatMap((s) => (s === 'cloudflare' ? CLOUDFLARE_IPS : [s]));
})();
const EXTRA_ORIGINS = (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

async function build(opts = {}) {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL || 'info' }, trustProxy: TRUST_PROXY, ...opts });

  await app.register(cors, {
    origin: [...APP_ORIGINS, ...EXTRA_ORIGINS],
    // PUT: the profile picture and "about you" answers. Without it the apps' preflight fails and they report
    // "Can't reach the server".
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Browsers must not guess content types, and no other site may show the app in a frame.
  // API responses are per user, so no browser, proxy or CDN may keep a copy.
  app.addHook('onSend', async (req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    if (req.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
  });

  app.get('/api/health', async () => ({ ok: true }));
  await app.register(authRoutes);
  await app.register(oauthRoutes);
  await app.register(machineRoutes);
  await app.register(workoutRoutes);
  await app.register(bodyRoutes);
  await app.register(profileRoutes);

  if (existsSync(STATIC_DIR)) {
    await app.register(fastifyStatic, { root: STATIC_DIR });
    // Client-side routes: serve the app shell for anything that isn't an API call or a file.
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'Not found' });
      return reply.sendFile('index.html');
    });
  }
  return app;
}

seedGymMachines();
if (process.env.ADMIN_USERS) {
  console.warn('ADMIN_USERS is no longer used. Make an account an admin with: node scripts/set-admin.mjs <username>');
}

const http = await build();
await http.listen({ port: PORT, host: '0.0.0.0' });

// Phone browsers only allow camera access on HTTPS, so also serve a self-signed TLS port when a cert exists.
if (existsSync(TLS_CERT) && existsSync(TLS_KEY)) {
  const https = await build({ https: { cert: readFileSync(TLS_CERT), key: readFileSync(TLS_KEY) } });
  await https.listen({ port: HTTPS_PORT, host: '0.0.0.0' });
}
