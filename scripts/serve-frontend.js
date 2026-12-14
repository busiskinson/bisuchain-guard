'use strict';

// Local static server for development only (ES modules do not load from file://).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'frontend');
const port = Number(process.env.PORT) || 5500;
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png' };

http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
  const type = TYPES[path.extname(file)];
  // Serve only web files that are really inside the frontend folder.
  if (!file.startsWith(root + path.sep) || !type) {
    res.writeHead(404).end('Not found');
    return;
  }
  fs.readFile(file, (error, data) => {
    if (error) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': type.startsWith('image/') ? type : `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(data);
  });
}).listen(port, '127.0.0.1', () => console.log(`Frontend: http://localhost:${port}`));
