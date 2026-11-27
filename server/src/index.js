import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import './db.js';
import authRoutes from './auth.js';
import machineRoutes from './machines.js';
import workoutRoutes from './workouts.js';

const PORT = Number(process.env.PORT || 3930);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 3931);
const STATIC_DIR = resolve(process.env.STATIC_DIR || './public');
const TLS_CERT = process.env.TLS_CERT || '/data/tls/cert.pem';
const TLS_KEY = process.env.TLS_KEY || '/data/tls/key.pem';

// Origins used by the Tauri shells on desktop, Android and iOS.
const APP_ORIGINS = ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost', 'http://localhost:1420'];
const EXTRA_ORIGINS = (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

async function build(opts = {}) {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL || 'info' }, trustProxy: true, ...opts });

  await app.register(cors, {
    origin: [...APP_ORIGINS, ...EXTRA_ORIGINS],
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  app.get('/api/health', async () => ({ ok: true }));
  await app.register(authRoutes);
  await app.register(machineRoutes);
  await app.register(workoutRoutes);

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

const http = await build();
await http.listen({ port: PORT, host: '0.0.0.0' });

// Phone browsers only allow camera access on HTTPS, so also serve a self-signed TLS port when a cert exists.
if (existsSync(TLS_CERT) && existsSync(TLS_KEY)) {
  const https = await build({ https: { cert: readFileSync(TLS_CERT), key: readFileSync(TLS_KEY) } });
  await https.listen({ port: HTTPS_PORT, host: '0.0.0.0' });
}
