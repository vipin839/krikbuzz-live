import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { startHarness, type Harness } from '../helpers.js';

let h: Harness;
beforeAll(async () => {
  h = await startHarness({ TRUST_PROXY_HOPS: '1' });
});
afterAll(async () => h.close());

it('login limits still apply when the proxy adds a new source port to every request', async () => {
  const login = (ip: string, port: number) =>
    request(h.baseUrl).post('/api/auth/login').set('x-forwarded-for', `${ip}:${port}`).send({ email: 'nobody@test.io', password: 'wrong-password' });
  let last = 0;
  for (let i = 0; i < 21; i++) last = (await login('203.0.113.7', 50_000 + i)).status;
  expect(last).toBe(429);
  // Another fan on another address is unaffected.
  expect((await login('203.0.113.8', 50_000)).status).toBe(401);
});
