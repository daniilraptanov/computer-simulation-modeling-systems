'use strict';

const path = require('node:path');
const { loadEnvFileIfExists, loadConfig } = require('./config');
const { createLogger } = require('./logger');
const { createSimulator } = require('./services/simulator');
const { createHttpServer } = require('./http/server');

const ROOT_DIR = path.resolve(__dirname, '..');

const startApp = async () => {
  loadEnvFileIfExists(path.join(ROOT_DIR, '.env'));

  const config = await loadConfig({
    configDir: path.join(ROOT_DIR, 'config'),
  });
  const logger = await createLogger(config.log, { rootDir: ROOT_DIR });
  const simulator = createSimulator({ config, logger });
  const httpServer = createHttpServer({
    config,
    simulator,
    logger,
    publicDir: path.join(ROOT_DIR, 'public'),
  });

  const address = await httpServer.start();
  const displayHost =
    typeof address === 'object' && address ? address.address : config.server.host;
  const displayPort =
    typeof address === 'object' && address ? address.port : config.server.port;

  logger.info(
    `web-user-simulator listening on http://${displayHost}:${displayPort}`,
  );

  let shuttingDown = false;

  const shutdown = async (reason, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;

    logger.info(`Shutting down (${reason})...`);
    try {
      simulator.stop();
      await httpServer.close(config.server.shutdownTimeoutMs);
    } catch (err) {
      logger.error('Error during shutdown:', err);
      exitCode = 1;
    } finally {
      try {
        await logger.close();
      } catch {
        // Ignore logger close errors during exit
      }
      process.exit(exitCode);
    }
  };

  process.on('SIGINT', () => {
    shutdown('SIGINT', 0);
  });

  process.on('SIGTERM', () => {
    shutdown('SIGTERM', 0);
  });

  process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception:', err);
    shutdown('uncaughtException', 1);
  });

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled rejection:', reason);
    shutdown('unhandledRejection', 1);
  });

  return {
    config,
    logger,
    simulator,
    httpServer,
    shutdown,
  };
};

if (require.main === module) {
  startApp().catch((err) => {
    console.error('Failed to start web-user-simulator:', err);
    process.exit(1);
  });
}

module.exports = { startApp };
