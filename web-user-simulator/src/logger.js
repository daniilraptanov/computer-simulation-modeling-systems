'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openLog } = require('metalog');

const BASE_TAGS = ['system', 'fatal', 'error', 'warn', 'info', 'log'];
const DEBUG_TAGS = [...BASE_TAGS, 'debug'];

const createLogger = async (logConfig, { rootDir = process.cwd() } = {}) => {
  const logPath = path.resolve(rootDir, logConfig.path);
  if (logConfig.toFile) {
    await fs.promises.mkdir(logPath, { recursive: true });
  }

  const tags = logConfig.debug ? DEBUG_TAGS : BASE_TAGS;
  const rawLogger = await openLog({
    path: logPath,
    workerId: 0,
    writeInterval: logConfig.writeInterval,
    writeBuffer: logConfig.writeBuffer,
    keepDays: logConfig.toFile ? logConfig.keepDays : 0,
    home: rootDir,
    toFile: logConfig.toFile ? tags : [],
    toStdout: logConfig.toStdout ? tags : [],
    json: Boolean(logConfig.json),
  });

  let closed = false;

  const logger = {
    log: (...args) => rawLogger.console.log(...args),
    info: (...args) => rawLogger.console.info(...args),
    warn: (...args) => rawLogger.console.warn(...args),
    debug: (...args) => {
      if (logConfig.debug) {
        rawLogger.console.debug(...args);
      }
    },
    error: (...args) => rawLogger.console.error(...args),
    async close() {
      if (closed) return;
      closed = true;
      if (rawLogger.flushTimer) {
        clearInterval(rawLogger.flushTimer);
        rawLogger.flushTimer = null;
      }
      if (rawLogger.reopenTimer) {
        clearTimeout(rawLogger.reopenTimer);
        rawLogger.reopenTimer = null;
      }
      await rawLogger.close();
    },
  };

  return logger;
};

module.exports = { createLogger };
