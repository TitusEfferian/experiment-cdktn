import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test } from 'node:test';

import { createApp } from '../app.js';

const server = createApp();
let baseUrl;

before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  await once(server, 'close');
});

test('GET / returns Hello, World! as plain text', async () => {
  const res = await fetch(`${baseUrl}/`);
  const body = await res.text();

  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.equal(body, 'Hello, World!');
});

test('GET / ignores the query string', async () => {
  const res = await fetch(`${baseUrl}/?x=1`);
  const body = await res.text();

  assert.equal(res.status, 200);
  assert.equal(body, 'Hello, World!');
});

test('HEAD / returns 200 with an empty body', async () => {
  const res = await fetch(`${baseUrl}/`, { method: 'HEAD' });
  const body = await res.text();

  assert.equal(res.status, 200);
  assert.equal(body, '');
});

test('unknown path returns 404', async () => {
  const res = await fetch(`${baseUrl}/nope`);
  await res.text();

  assert.equal(res.status, 404);
});
