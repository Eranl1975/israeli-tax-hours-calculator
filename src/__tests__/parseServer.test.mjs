import { request } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../../parse-server.mjs';

let server;
beforeAll(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
}, 30_000);
afterAll(() => server.close());

function health(headers = {}) {
  return new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port: server.address().port, path: '/api/health', headers }, res => {
      res.resume();
      resolve({ status: res.statusCode, allowed: res.headers['access-control-allow-origin'] });
    }).on('error', reject).end();
  });
}

describe('local parse server origins', () => {
  it.each(['http://localhost:5173', 'http://127.0.0.1:4173', 'http://localhost'])('accepts %s', async origin => {
    expect(await health({ origin })).toEqual({ status: 200, allowed: origin });
  });

  it.each([
    'http://localhost.example.com', 'http://127.0.0.1.example.com', 'http://localhost:5173@example.com', 'https://localhost:5173',
    'http://localhost5173.test', 'null', 'http://example.com',
  ])('refuses %s', async origin => {
    expect(await health({ origin })).toEqual({ status: 403, allowed: undefined });
  });

  it('accepts a request without an Origin, but not for another host name', async () => {
    expect((await health()).status).toBe(200);
    expect((await health({ host: 'attacker.example' })).status).toBe(403);
  });
});
