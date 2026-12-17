import { createServer } from 'node:http';

function sendText(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

export function createApp() {
  return createServer((req, res) => {
    const isRead = req.method === 'GET' || req.method === 'HEAD';
    const path = req.url.split('?')[0];

    if (isRead && path === '/') {
      sendText(res, 200, 'Hello, World!');
    } else {
      sendText(res, 404, 'Not Found');
    }
  });
}
