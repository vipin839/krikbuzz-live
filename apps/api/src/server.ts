import http from 'node:http';
import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createContext } from './context.js';

const env = loadEnv();
const ctx = await createContext(env);
const { log } = ctx;

// Bootstrap accounts from environment variables (never from code).
if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
  await ctx.auth.upsertAccount({ email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD, name: env.ADMIN_NAME, role: 'admin' });
}
if (env.DEMO_FAN_EMAIL && env.DEMO_FAN_PASSWORD) {
  await ctx.auth.upsertAccount({ email: env.DEMO_FAN_EMAIL, password: env.DEMO_FAN_PASSWORD, name: 'Demo Fan', role: 'fan' });
}

const server = http.createServer(buildApp(ctx));
server.keepAliveTimeout = 65_000;
ctx.hub.attach(server);
server.listen(env.PORT, env.HOST, () => {
  log.info({ port: env.PORT, instanceId: ctx.instanceId, bus: ctx.bus.kind, ai: ctx.ai.status().provider }, 'krikbuzz api listening');
});
ctx.leader.start();

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info({ signal }, 'shutting down');
  const force = setTimeout(() => process.exit(1), 10_000).unref();
  server.close();
  await ctx.close().catch((err) => log.error({ err }, 'error during shutdown'));
  clearTimeout(force);
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (err) => log.error({ err }, 'unhandled rejection'));
process.on('uncaughtException', (err) => {
  const code = (err as NodeJS.ErrnoException).code;
  if (code === 'ECONNRESET' || code === 'EPIPE') {
    log.warn({ code }, 'client socket error ignored');
    return;
  }
  log.fatal({ err }, 'uncaught exception, exiting so the platform restarts a clean process');
  process.exit(1);
});
