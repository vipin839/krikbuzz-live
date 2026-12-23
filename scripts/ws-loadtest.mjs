#!/usr/bin/env node
/**
 * 50-client WebSocket fan-out + reconnect-replay test.
 *
 *   node scripts/ws-loadtest.mjs [baseUrl] [--clients 50] [--balls 8] [--drop 10] [--missed 4] [--since 0] [--report path.md]
 *
 * 1. Opens N clients on /ws?matchId=demo, waits for `--balls` live balls.
 * 2. For every ball: checks all clients got it, measures the spread (first to last client) and,
 *    against the server timestamp, the delivery latency.
 * 3. Disconnects `--drop` clients, lets `--missed` balls pass, reconnects them with since=<last seq>
 *    and checks each received every missed ball, in order, with no duplicates, before live ones.
 * `--since` makes the N clients join with a history: 0 is everything stored, -4000 is the last 4,000 balls.
 * Uses Node's built-in WebSocket (Node 22+). Exit code 1 on any failure.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? def : args[i + 1];
};
const base = (args.find((a) => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--')) ?? 'http://localhost:8080').replace(/\/$/, '');
const CLIENTS = Number(opt('clients', 50));
const BALLS = Number(opt('balls', 8));
const DROP = Number(opt('drop', 10));
const MISSED = Number(opt('missed', 4));
const SINCE = opt('since', null);
const REPORT = opt('report', null);
const wsBase = base.replace(/^http/, 'ws');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client(id, since) {
  const url = `${wsBase}/ws?matchId=demo${since !== undefined ? `&since=${since}` : ''}`;
  const ws = new WebSocket(url);
  const c = { id, ws, balls: [], recv: new Map(), replayDone: false, hello: null, open: false };
  c.ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', () => (c.open = true));
    ws.addEventListener('error', () => reject(new Error(`client ${id} failed to connect`)));
    ws.addEventListener('message', (ev) => {
      const t = Date.now();
      const m = JSON.parse(ev.data);
      if (m.type === 'hello') {
        c.hello = m;
        if (since === undefined) resolve();
      }
      if (m.type === 'replay_complete') {
        c.replayDone = true;
        resolve();
      }
      if (m.type === 'ball') {
        c.balls.push(m.seq);
        if (!c.recv.has(m.seq)) c.recv.set(m.seq, { t, ts: Date.parse(m.timestamp) });
      }
    });
  });
  return c;
}

async function waitUntil(fn, timeoutMs, label) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (fn()) return;
    await sleep(25);
  }
  throw new Error(`timeout: ${label}`);
}

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] ?? 0;
};

const failures = [];
const check = (ok, msg) => {
  if (!ok) failures.push(msg);
};

const health = await fetch(`${base}/api/health`).then((r) => r.json());
check(health.status === 'ok', 'health check failed');
const matchInfo = (await fetch(`${base}/api/matches/demo`).then((r) => r.json())).match;
console.log(`target ${base} — demo match seq ${matchInfo.lastSeq}, one ball every ${matchInfo.ballIntervalMs} ms`);

// ---- Phase 1: fan-out ----
const t0 = Date.now();
const joinSince = SINCE === null ? undefined : Number(SINCE) < 0 ? Math.max(0, matchInfo.lastSeq + Number(SINCE)) : Number(SINCE);
const clients = Array.from({ length: CLIENTS }, (_, i) => client(i, joinSince));
await Promise.all(clients.map((c) => c.ready));
const connectMs = Date.now() - t0;
const firstSeq = Math.max(...clients.map((c) => c.hello.serverSeq)) + 1;
const lastSeq = firstSeq + BALLS - 1;
console.log(`${CLIENTS} clients connected in ${connectMs} ms; watching seq ${firstSeq}..${lastSeq}`);
await waitUntil(() => clients.every((c) => c.recv.has(lastSeq)), (BALLS + 3) * matchInfo.ballIntervalMs + 10_000, 'all clients receive the watched balls');

const rows = [];
const spreads = [];
const latencies = [];
for (let s = firstSeq; s <= lastSeq; s++) {
  const got = clients.filter((c) => c.recv.has(s));
  check(got.length === CLIENTS, `seq ${s}: only ${got.length}/${CLIENTS} clients received it`);
  const times = got.map((c) => c.recv.get(s).t);
  const spread = Math.max(...times) - Math.min(...times);
  const ts = got[0].recv.get(s).ts;
  const lat = times.map((t) => t - ts);
  spreads.push(spread);
  latencies.push(...lat);
  rows.push({ seq: s, received: got.length, spreadMs: spread, maxLatencyMs: Math.max(...lat) });
}
for (const c of clients) {
  const seen = c.balls.filter((s) => s >= firstSeq && s <= lastSeq);
  check(seen.length === BALLS && seen.every((s, i) => s === firstSeq + i), `client ${c.id}: balls out of order or duplicated`);
}
const maxLatency = Math.max(...latencies);
check(maxLatency < 1000, `max delivery latency ${maxLatency} ms >= 1000 ms`);

// ---- Phase 2: reconnect replay ----
const dropped = clients.slice(0, DROP);
const lastSeen = dropped.map((c) => c.balls[c.balls.length - 1]);
for (const c of dropped) c.ws.close();
const before = (await fetch(`${base}/api/matches/demo`).then((r) => r.json())).match.lastSeq;
console.log(`dropped ${DROP} clients at seq ~${before}; waiting for ${MISSED} balls to be missed`);
await waitUntil(() => clients[DROP]?.balls.at(-1) >= before + MISSED, (MISSED + 3) * matchInfo.ballIntervalMs + 10_000, 'balls to pass while offline');
const back = dropped.map((c, i) => client(`r${c.id}`, lastSeen[i]));
await Promise.all(back.map((c) => c.ready));
const liveAfter = Math.max(...back.map((c) => c.balls.at(-1) ?? 0)) + 2;
await waitUntil(() => back.every((c) => (c.balls.at(-1) ?? 0) >= liveAfter), 5 * matchInfo.ballIntervalMs + 10_000, 'reconnected clients receive live balls');
const replayRows = [];
back.forEach((c, i) => {
  const expected = Array.from({ length: c.balls.at(-1) - lastSeen[i] }, (_, k) => lastSeen[i] + 1 + k);
  const ok = JSON.stringify(c.balls) === JSON.stringify(expected);
  check(ok, `reconnected client ${c.id}: got [${c.balls.join(',')}], expected ${lastSeen[i] + 1}..${c.balls.at(-1)}`);
  replayRows.push({ client: c.id, since: lastSeen[i], missedReplayed: c.balls.filter((s) => s <= before + MISSED).length, received: c.balls.length, inOrderNoGapsNoDupes: ok });
});

for (const c of [...clients, ...back]) c.ws.close();

const summary = {
  target: base,
  date: new Date().toISOString(),
  clients: CLIENTS,
  ballsWatched: BALLS,
  connectAllMs: connectMs,
  deliverySpreadMs: { p50: pct(spreads, 50), max: Math.max(...spreads) },
  deliveryLatencyMs: { p50: pct(latencies, 50), p95: pct(latencies, 95), max: maxLatency },
  reconnect: { clients: DROP, allGapFree: replayRows.every((r) => r.inOrderNoGapsNoDupes) },
  passed: failures.length === 0,
  failures,
};
console.table(rows);
console.table(replayRows);
console.log(JSON.stringify(summary, null, 2));

if (REPORT) {
  mkdirSync(dirname(REPORT), { recursive: true });
  const md = `# WebSocket load test report

- Target: \`${base}\`
- Date: ${summary.date}
- Clients: ${CLIENTS}, balls watched: ${BALLS}, reconnecting clients: ${DROP}, balls missed while offline: ≥${MISSED}${SINCE === null ? '' : `, joined with since=${joinSince}`}
- Result: **${summary.passed ? 'PASSED' : 'FAILED'}**

## Fan-out
All ${CLIENTS} clients connected in ${connectMs} ms.
Latency = client receive time − server ball timestamp (includes commit + publish + fan-out${base.includes('localhost') || base.includes('127.0.0.1') ? '; same machine, so clocks agree' : '; across machines, so it also includes clock skew'}).

| metric | p50 | p95 | max |
|---|---:|---:|---:|
| delivery latency (ms) | ${summary.deliveryLatencyMs.p50} | ${summary.deliveryLatencyMs.p95} | ${summary.deliveryLatencyMs.max} |
| spread first→last client (ms) | ${summary.deliverySpreadMs.p50} | – | ${summary.deliverySpreadMs.max} |

| seq | clients received | spread ms | max latency ms |
|---:|---:|---:|---:|
${rows.map((r) => `| ${r.seq} | ${r.received}/${CLIENTS} | ${r.spreadMs} | ${r.maxLatencyMs} |`).join('\n')}

## Reconnect replay
| client | since | balls received after reconnect | in order, no gaps, no duplicates |
|---|---:|---:|:---:|
${replayRows.map((r) => `| ${r.client} | ${r.since} | ${r.received} | ${r.inOrderNoGapsNoDupes ? 'yes' : 'NO'} |`).join('\n')}

${failures.length ? `## Failures\n${failures.map((f) => `- ${f}`).join('\n')}` : ''}
`;
  writeFileSync(REPORT, md);
  console.log(`report written to ${REPORT}`);
}
process.exit(failures.length ? 1 : 0);
