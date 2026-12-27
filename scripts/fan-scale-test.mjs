#!/usr/bin/env node
/**
 * How many fans can one server hold? Run it against a local copy, never against the live link.
 *
 *   node scripts/fan-scale-test.mjs --url http://127.0.0.1:8180 --pid <server pid> [--steps 1000,5000,10000,19000]
 *        [--deliveries 1000000] [--storm 5000] [--json result.json]
 *
 * 1. Each step adds real WebSocket fans and checks that every fan gets every ball, once and in order.
 * 2. The last step goes on until the wanted number of ball deliveries is reached (default: one million).
 * 3. Storm: many fans leave at once, miss four balls, come back at once and must catch up without a gap.
 * 4. Scorecard: how many times a second one server can answer the request each browser makes after a ball.
 * Fans run in three other processes on the same machine, so all clocks agree.
 */
import { fork } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (process.send) fans();
else await main();

/** A process that plays thousands of fans. */
function fans() {
  const { WebSocket } = createRequire(new URL('../apps/api/package.json', import.meta.url))('ws');
  const [, , url, worker] = process.argv;
  const list = [];
  const bowledAt = new Map(); // seq -> time the server put on the ball
  let latency = new Map(); // ms -> how many deliveries took that long
  let window = null; // [first, last] seq being measured
  let count = { delivered: 0, wrongOrder: 0, closed: 0, failed: 0 };

  const join = (fan) => {
    const since = fan.last === null ? '' : `&since=${fan.last}`;
    // Many local addresses: one address has too few ports for this many connections.
    const localAddress = `127.0.${worker}.${1 + (fan.id % 200)}`;
    const ws = new WebSocket(`${url.replace('http', 'ws')}/ws?matchId=demo${since}`, { localAddress, perMessageDeflate: false });
    fan.ws = ws;
    ws.on('error', () => (count.failed += 1));
    ws.on('close', () => {
      if (!fan.leaving) count.closed += 1;
      fan.ready = false;
    });
    ws.on('message', (data) => {
      const now = Date.now();
      const text = data.toString();
      if (text.startsWith('{"type":"hello"')) {
        fan.target = JSON.parse(text).serverSeq;
        fan.last ??= fan.target;
        fan.ready = true;
        return;
      }
      if (!text.includes('"type":"ball"')) return;
      const seq = Number(/"seq":(\d+)/.exec(text)[1]);
      if (!bowledAt.has(seq)) bowledAt.set(seq, Date.parse(JSON.parse(text).timestamp));
      if (seq !== fan.last + 1) count.wrongOrder += 1;
      fan.last = seq;
      if (window && seq >= window[0] && seq <= window[1]) {
        const ms = now - bowledAt.get(seq);
        latency.set(ms, (latency.get(ms) ?? 0) + 1);
        count.delivered += 1;
      }
    });
  };

  process.on('disconnect', () => process.exit()); // the main process is gone
  process.on('message', async ({ id, cmd, arg }) => {
    let result = null;
    if (cmd === 'grow') {
      while (list.length < arg) {
        const fan = { id: list.length, last: null, ready: false, leaving: false };
        list.push(fan);
        join(fan);
        if (list.length % 20 === 0) await sleep(12);
      }
      for (let i = 0; i < 300 && !list.every((f) => f.ready); i++) await sleep(100);
      result = list.filter((f) => f.ready).length;
    }
    if (cmd === 'measure') {
      window = arg;
      latency = new Map();
      count.delivered = 0;
    }
    if (cmd === 'report') result = { ...count, latency: [...latency] };
    if (cmd === 'leave') {
      for (const f of list.slice(0, arg)) {
        f.leaving = true;
        f.ws.close();
      }
    }
    if (cmd === 'return') {
      const back = list.slice(0, arg);
      const start = Date.now();
      for (const f of back) {
        f.leaving = false;
        f.target = Infinity;
        join(f);
      }
      while (Date.now() - start < 60_000 && !back.every((f) => f.last >= f.target)) await sleep(5);
      result = { ms: Date.now() - start, caughtUp: back.filter((f) => f.last >= f.target).length };
    }
    process.send({ id, result });
  });
}

async function main() {
  const opt = (name, def) => {
    const i = process.argv.indexOf(`--${name}`);
    return i === -1 ? def : process.argv[i + 1];
  };
  const url = opt('url', 'http://127.0.0.1:8180');
  if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error('Local copies only: this test would take a live site down.');
  const pid = opt('pid');
  const steps = opt('steps', '1000,5000,10000,19000').split(',').map(Number);
  const wanted = Number(opt('deliveries', 1_000_000));
  const storm = Number(opt('storm', 5000));
  const WORKERS = 3;

  const match = async () => (await (await fetch(`${url}/api/matches/demo`)).json()).match;
  const { ballIntervalMs } = await match();

  let nextId = 1;
  const workers = Array.from({ length: WORKERS }, (_, i) => {
    const child = fork(fileURLToPath(import.meta.url), [url, String(10 + i)]);
    const waiting = new Map();
    child.on('message', ({ id, result }) => {
      waiting.get(id)(result);
      waiting.delete(id);
    });
    return (cmd, arg) =>
      new Promise((resolve) => {
        waiting.set(nextId, resolve);
        child.send({ id: nextId++, cmd, arg });
      });
  });
  const all = (cmd, total) => Promise.all(workers.map((w, i) => w(cmd, typeof total === 'number' ? Math.floor(total / WORKERS) + (i < total % WORKERS ? 1 : 0) : total)));
  const sum = (xs, key) => xs.reduce((a, x) => a + (key ? x[key] : x), 0);

  /** CPU seconds used so far, and memory in MB, of the server process. */
  const server = () => {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ');
    const rss = Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))[1]) / 1024;
    return { cpu: (Number(stat[11]) + Number(stat[12])) / 100, rss };
  };
  const waitForSeq = async (seq) => {
    while ((await match()).lastSeq < seq) await sleep(200);
    await sleep(1500); // let the last ball reach everyone
  };
  const percentile = (hist, p) => {
    const sorted = [...hist].sort((a, b) => a[0] - b[0]);
    let left = Math.ceil((sum(sorted, 1) * p) / 100);
    for (const [ms, n] of sorted) if ((left -= n) <= 0) return ms;
    return sorted.at(-1)?.[0] ?? 0;
  };

  const idle = server();
  const rows = [];
  for (const [i, fansWanted] of steps.entries()) {
    const connected = sum(await all('grow', fansWanted));
    await sleep(3000);
    const ballCount = i === steps.length - 1 ? Math.max(10, Math.ceil(wanted / connected)) : 10;
    const first = (await match()).lastSeq + 2;
    const last = first + ballCount - 1;
    await all('measure', [first, last]);
    const before = server();
    const t0 = Date.now();
    await waitForSeq(last);
    const after = server();
    const seconds = (Date.now() - t0) / 1000;
    const got = await all('report');
    const hist = new Map();
    for (const g of got) for (const [ms, n] of g.latency) hist.set(ms, (hist.get(ms) ?? 0) + n);
    const row = {
      fans: connected,
      balls: ballCount,
      expected: connected * ballCount,
      delivered: sum(got, 'delivered'),
      wrongOrder: sum(got, 'wrongOrder'),
      lostConnections: sum(got, 'closed'),
      p50: percentile(hist, 50),
      p95: percentile(hist, 95),
      max: Math.max(...hist.keys()),
      cpuPercent: Math.round(((after.cpu - before.cpu) / seconds) * 100),
      cpuMsPerBall: Math.round(((after.cpu - before.cpu) * 1000) / (seconds / (ballIntervalMs / 1000))),
      memoryMb: Math.round(after.rss),
    };
    rows.push(row);
    console.log(JSON.stringify(row));
  }

  await all('leave', storm);
  await waitForSeq((await match()).lastSeq + 4);
  const returned = await all('return', storm);
  const stormRow = { fans: storm, caughtUp: sum(returned, 'caughtUp'), slowestMs: Math.max(...returned.map((r) => r.ms)), wrongOrder: sum(await all('report'), 'wrongOrder') };
  console.log('storm', JSON.stringify(stormRow));

  // The scorecard request every browser makes after a ball, asked as fast as one server can answer.
  const agent = new http.Agent({ keepAlive: true, maxSockets: 100 });
  const ask = () =>
    new Promise((resolve) => {
      http
        .get(`${url}/api/matches/demo/scorecard`, { agent }, (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode === 200));
        })
        .on('error', () => resolve(false));
    });
  let answered = 0;
  let refused = 0;
  const end = Date.now() + 10_000;
  await Promise.all(
    Array.from({ length: 100 }, async () => {
      while (Date.now() < end) (await ask()) ? answered++ : refused++;
    }),
  );
  const perSecond = Math.round(answered / 10);
  console.log('scorecard', perSecond, 'answers a second, refused', refused);

  const passed = rows.every((r) => r.delivered === r.expected && r.wrongOrder === 0 && r.lostConnections === 0 && r.max < 1000) && stormRow.caughtUp === storm && stormRow.wrongOrder === 0;
  const result = { date: new Date().toISOString(), machine: `${os.cpus().length} CPU cores, ${Math.round(os.totalmem() / 2 ** 30)} GB memory`, node: process.version, ballIntervalMs, idleMemoryMb: Math.round(idle.rss), rows, storm: stormRow, scorecardPerSecond: perSecond, scorecardRefused: refused, passed };
  console.log(passed ? 'PASSED' : 'FAILED');
  if (opt('json')) writeFileSync(opt('json'), JSON.stringify(result, null, 2));
  process.exit(passed ? 0 : 1);
}
