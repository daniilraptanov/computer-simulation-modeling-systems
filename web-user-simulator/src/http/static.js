'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
};

const createStaticHandler = (publicDir) => {
  const rootDir = path.resolve(publicDir);

  const resolveSafeFile = async (pathname) => {
    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return null;
    }

    if (decoded.includes('\0') || decoded.includes('\\')) {
      return null;
    }

    const mapped = decoded === '/' ? '/index.html' : decoded;
    const segments = mapped.split('/');
    if (segments.some((segment) => segment === '..')) {
      return null;
    }

    const relativePath = mapped.replace(/^\/+/, '');
    if (!relativePath) {
      return null;
    }

    const candidatePath = path.resolve(rootDir, relativePath);
    if (
      candidatePath !== rootDir &&
      !candidatePath.startsWith(`${rootDir}${path.sep}`)
    ) {
      return null;
    }

    let realRoot;
    let realCandidate;
    try {
      [realRoot, realCandidate] = await Promise.all([
        fs.promises.realpath(rootDir),
        fs.promises.realpath(candidatePath),
      ]);
    } catch {
      return null;
    }

    if (!realCandidate.startsWith(`${realRoot}${path.sep}`)) {
      return null;
    }

    let stat;
    try {
      stat = await fs.promises.stat(realCandidate);
    } catch {
      return null;
    }

    if (!stat.isFile()) {
      return null;
    }

    return realCandidate;
  };

  const serveStatic = async (req, res, pathname) => {
    const filePath = await resolveSafeFile(pathname);
    if (!filePath) return false;

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = await fs.promises.readFile(filePath);

    const headers = {
      'Content-Type': contentType,
      'Content-Length': content.byteLength,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    };

    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(content);
    }
    return true;
  };

  return serveStatic;
};

module.exports = { createStaticHandler };
