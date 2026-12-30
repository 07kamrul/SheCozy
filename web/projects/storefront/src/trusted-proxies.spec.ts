import express from 'express';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';

import { trustedProxies } from './trusted-proxies';

/** The address Express reports for a request from loopback carrying this X-Forwarded-For. */
async function reportedIp(forwarded: string, extra?: string): Promise<string> {
  const app = express();
  app.set('trust proxy', trustedProxies(extra));
  app.get('/', (req, res) => void res.send(req.ip));
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/`, { headers: { 'x-forwarded-for': forwarded } });
    return await res.text();
  } finally {
    server.close();
  }
}

describe('trusted proxies', () => {
  it('ignores addresses the shopper put in front of the real one', async () => {
    expect(await reportedIp('1.2.3.4, 203.0.113.9')).toBe('203.0.113.9');
  });

  it('skips private proxies', async () => {
    expect(await reportedIp('203.0.113.9, 172.18.0.5')).toBe('203.0.113.9');
  });

  it('skips public proxies listed in the environment', async () => {
    expect(await reportedIp('203.0.113.9, 198.51.100.7', ' 198.51.100.0/24, ')).toBe('203.0.113.9');
  });
});
