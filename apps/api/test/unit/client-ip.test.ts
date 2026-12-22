import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { stripPort } from '../../src/utils/client-ip.js';
import { clientIp } from '../../src/websocket/hub.js';

describe('client IP behind a proxy that appends the source port (Azure App Service)', () => {
  it.each([
    ['203.0.113.7:51234', '203.0.113.7'],
    ['203.0.113.7', '203.0.113.7'],
    ['[2001:db8::1]:443', '2001:db8::1'],
    ['[2001:db8::1]', '2001:db8::1'],
    ['2001:db8::1', '2001:db8::1'],
    ['::ffff:10.0.0.1', '::ffff:10.0.0.1'],
    ['unknown', 'unknown'],
  ])('%s -> %s', (raw, ip) => expect(stripPort(raw)).toBe(ip));

  it('WebSocket limits see one IP across connections, and ignore client-supplied entries', () => {
    const from = (xff: string) =>
      clientIp({ socket: { remoteAddress: '10.0.0.1' }, headers: { 'x-forwarded-for': xff } } as unknown as IncomingMessage, 1);
    expect(from('203.0.113.7:51234')).toBe('203.0.113.7');
    expect(from('1.2.3.4, 203.0.113.7:51999')).toBe('203.0.113.7');
  });
});
