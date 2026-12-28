'use strict';

const { ValidationError, ConflictError } = require('../services/simulator');

const SSE_HEARTBEAT_MS = 15000;

class PayloadTooLargeError extends Error {
  constructor(maxBytes) {
    super(`Request body exceeds maximum allowed size of ${maxBytes} bytes`);
    this.name = 'PayloadTooLargeError';
    this.statusCode = 413;
  }
}

class RequestAbortedError extends Error {
  constructor(message = 'Request aborted by client') {
    super(message);
    this.name = 'RequestAbortedError';
    this.statusCode = 499;
  }
}

const readLimitedBody = (req, maxBytes) =>
  new Promise((resolve, reject) => {
    const contentLengthHeader = req.headers['content-length'];
    if (contentLengthHeader !== undefined) {
      const declaredLength = Number(contentLengthHeader);
      if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
        reject(new PayloadTooLargeError(maxBytes));
        return;
      }
    }

    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const cleanup = () => {
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
      req.removeListener('aborted', onAborted);
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onData = (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        req.pause();
        fail(new PayloadTooLargeError(maxBytes));
        return;
      }
      chunks.push(chunk);
    };

    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(Buffer.concat(chunks).toString('utf8'));
    };

    const onError = (err) => {
      fail(err);
    };

    const onAborted = () => {
      fail(new RequestAbortedError());
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });

const sendJson = (req, res, statusCode, payload, extraHeaders = {}) => {
  if (res.headersSent || res.writableEnded || res.destroyed) return;
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  if (req.method === 'HEAD') {
    res.end();
  } else {
    res.end(body);
  }
};

const isJsonContentType = (contentType) => {
  if (typeof contentType !== 'string') return false;
  const mediaType = contentType.split(';')[0].trim().toLowerCase();
  return mediaType === 'application/json';
};

const createRequestHandler = ({
  config,
  simulator,
  logger,
  staticHandler,
  sseClients = new Set(),
  isShuttingDown = () => false,
  startedAtMs = Date.now(),
}) => {
  const maxBodyBytes = config?.server?.maxBodyBytes || 131072;

  const handleSse = (req, res) => {
    if (typeof req.setTimeout === 'function') req.setTimeout(0);
    if (typeof res.setTimeout === 'function') res.setTimeout(0);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const writeEvent = (eventName, data) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    let cleaned = false;
    let unsubscribe = null;
    let heartbeat = null;

    const client = {
      res,
      close() {
        cleanup();
        res.shouldKeepAlive = false;
        if (!res.writableEnded && !res.destroyed) {
          res.end();
        }
      },
    };

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      sseClients.delete(client);
      if (heartbeat) {
        clearInterval(heartbeat);
        heartbeat = null;
      }
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    };

    sseClients.add(client);

    writeEvent('snapshot', simulator.getStatus());

    unsubscribe = simulator.subscribe((event) => {
      writeEvent(event.type, event);
    });

    heartbeat = setInterval(() => {
      if (res.writableEnded || res.destroyed) {
        cleanup();
        return;
      }
      res.write(': ping\n\n');
    }, SSE_HEARTBEAT_MS);
    if (typeof heartbeat.unref === 'function') heartbeat.unref();

    req.on('close', cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);
  };

  const handleStart = async (req, res) => {
    if (!isJsonContentType(req.headers['content-type'])) {
      sendJson(req, res, 415, {
        error: 'Content-Type must be application/json',
      });
      return;
    }

    let rawBody;
    try {
      rawBody = await readLimitedBody(req, maxBodyBytes);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(
          req,
          res,
          413,
          { error: err.message },
          { Connection: 'close' },
        );
        return;
      }
      if (err instanceof RequestAbortedError) {
        return;
      }
      throw err;
    }

    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      sendJson(req, res, 400, { error: 'Invalid JSON body' });
      return;
    }

    try {
      const status = simulator.start(parsed);
      sendJson(req, res, 202, { ok: true, status });
    } catch (err) {
      if (err instanceof ValidationError) {
        sendJson(req, res, 400, { error: err.message, details: err.errors });
        return;
      }
      if (err instanceof ConflictError) {
        sendJson(req, res, 409, { error: err.message });
        return;
      }
      throw err;
    }
  };

  const handleRequest = async (req, res) => {
    try {
      const method = (req.method || 'GET').toUpperCase();
      let pathname;
      try {
        const parsedUrl = new URL(req.url || '/', 'http://localhost');
        pathname = parsedUrl.pathname;
      } catch {
        sendJson(req, res, 400, { error: 'Invalid request URL' });
        return;
      }

      if (pathname === '/health' && (method === 'GET' || method === 'HEAD')) {
        if (isShuttingDown()) {
          sendJson(req, res, 503, { status: 'shutting_down' });
          return;
        }
        sendJson(req, res, 200, {
          status: 'ok',
          state: simulator.getStatus().state,
          uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
        });
        return;
      }

      if (pathname === '/api/status' && method === 'GET') {
        sendJson(req, res, 200, simulator.getStatus());
        return;
      }

      if (pathname === '/api/presets' && method === 'GET') {
        sendJson(req, res, 200, { presets: simulator.getPresets() });
        return;
      }

      if (pathname === '/api/start' && method === 'POST') {
        await handleStart(req, res);
        return;
      }

      if (pathname === '/api/stop' && method === 'POST') {
        const stopped = simulator.stop();
        if (stopped && typeof simulator.waitForIdle === 'function') {
          await Promise.race([
            simulator.waitForIdle(),
            new Promise((resolve) => {
              const timer = setTimeout(resolve, 1000);
              if (typeof timer.unref === 'function') timer.unref();
            }),
          ]);
        }
        sendJson(req, res, 200, {
          ok: true,
          stopped,
          status: simulator.getStatus(),
        });
        return;
      }

      if (pathname === '/api/clear' && method === 'POST') {
        try {
          simulator.clearLog();
          sendJson(req, res, 200, {
            ok: true,
            status: simulator.getStatus(),
          });
        } catch (err) {
          if (err instanceof ConflictError) {
            sendJson(req, res, 409, { error: err.message });
            return;
          }
          throw err;
        }
        return;
      }

      if (pathname === '/api/events' && method === 'GET') {
        handleSse(req, res);
        return;
      }

      if (
        staticHandler &&
        (method === 'GET' || method === 'HEAD') &&
        !pathname.startsWith('/api/')
      ) {
        const served = await staticHandler(req, res, pathname);
        if (served) return;
      }

      sendJson(req, res, 404, { error: 'Not found' });
    } catch (err) {
      if (logger && typeof logger.error === 'function') {
        logger.error('Unhandled HTTP request error:', err);
      }
      sendJson(req, res, 500, { error: 'Internal server error' });
    }
  };

  return handleRequest;
};

module.exports = {
  PayloadTooLargeError,
  RequestAbortedError,
  readLimitedBody,
  createRequestHandler,
};
