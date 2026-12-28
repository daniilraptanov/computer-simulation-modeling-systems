'use strict';

const http = require('node:http');
const path = require('node:path');
const { createStaticHandler } = require('./static');
const { createRequestHandler } = require('./router');

const DEFAULT_PUBLIC_DIR = path.resolve(__dirname, '..', '..', 'public');

const createHttpServer = ({
  config,
  simulator,
  logger,
  publicDir = DEFAULT_PUBLIC_DIR,
}) => {
  let shuttingDown = false;
  const sseClients = new Set();
  const sockets = new Set();

  const staticHandler = createStaticHandler(publicDir);
  const requestHandler = createRequestHandler({
    config,
    simulator,
    logger,
    staticHandler,
    sseClients,
    isShuttingDown: () => shuttingDown,
  });

  const server = http.createServer(requestHandler);
  server.requestTimeout = 0;
  server.headersTimeout = Math.min(config.server.requestTimeoutMs, 60000);
  server.keepAliveTimeout = 5000;

  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => {
      sockets.delete(socket);
    });
  });

  const originalClose = server.close.bind(server);

  const endAllSseClients = () => {
    for (const client of Array.from(sseClients)) {
      client.close();
    }
    sseClients.clear();
  };

  const start = () =>
    new Promise((resolve, reject) => {
      const onError = (err) => {
        server.removeListener('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        server.removeListener('error', onError);
        resolve(server.address());
      };

      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(config.server.port, config.server.host);
    });

  const closeGracefully = (timeoutMsOrCallback) => {
    shuttingDown = true;
    endAllSseClients();

    if (typeof timeoutMsOrCallback === 'function') {
      const callback = timeoutMsOrCallback;
      if (!server.listening) {
        queueMicrotask(() => callback());
        return server;
      }
      originalClose(callback);
      if (typeof server.closeIdleConnections === 'function') {
        server.closeIdleConnections();
      }
      return server;
    }

    const timeoutMs =
      typeof timeoutMsOrCallback === 'number'
        ? timeoutMsOrCallback
        : config.server.shutdownTimeoutMs;

    if (!server.listening) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        clearTimeout(forceTimer);
        resolve();
      };

      const forceTimer = setTimeout(() => {
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }
        for (const socket of sockets) {
          socket.destroy();
        }
        done();
      }, timeoutMs);
      if (typeof forceTimer.unref === 'function') forceTimer.unref();

      originalClose(() => done());
      if (typeof server.closeIdleConnections === 'function') {
        server.closeIdleConnections();
      }
    });
  };

  server.close = closeGracefully;
  server.start = start;
  server.sseClients = sseClients;
  server.server = server;

  return server;
};

module.exports = { createHttpServer };
