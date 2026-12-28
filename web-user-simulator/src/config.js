'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { readConfig } = require('metaconfiguration');
const { duration } = require('metautil');

const DEFAULT_CONFIG_DIR = path.resolve(__dirname, '..', 'config');
const DEFAULT_ENV_PATH = path.resolve(__dirname, '..', '.env');

const parseEnvLine = (line) => {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;

  const normalized = trimmed.startsWith('export ')
    ? trimmed.slice('export '.length).trim()
    : trimmed;

  const separatorIndex = normalized.indexOf('=');
  if (separatorIndex <= 0) return null;

  const key = normalized.slice(0, separatorIndex).trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return null;

  let value = normalized.slice(separatorIndex + 1).trim();
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1);
  }

  return [key, value];
};

const loadEnvFileIfExists = (
  envPath = DEFAULT_ENV_PATH,
  targetEnv = process.env,
) => {
  if (!envPath || !fs.existsSync(envPath)) return false;

  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const entry = parseEnvLine(line);
    if (!entry) continue;
    const [key, value] = entry;
    if (targetEnv[key] === undefined) {
      targetEnv[key] = value;
    }
  }
  return true;
};

const assertObject = (value, name) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Invalid config section: ${name}`);
  }
};

const assertNonEmptyString = (value, name) => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid config field ${name}: expected non-empty string`);
  }
  return value.trim();
};

const assertBoolean = (value, name) => {
  if (typeof value !== 'boolean') {
    throw new Error(`Invalid config field ${name}: expected boolean`);
  }
  return value;
};

const assertInteger = (value, name, min, max = Number.MAX_SAFE_INTEGER) => {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(
      `Invalid config field ${name}: expected integer in [${min}, ${max}]`,
    );
  }
  return value;
};

const assertPositiveNumber = (value, name, min = 0) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= min) {
    throw new Error(
      `Invalid config field ${name}: expected finite number > ${min}`,
    );
  }
  return value;
};

const validateServerConfig = (raw) => {
  assertObject(raw, 'server');
  return {
    host: assertNonEmptyString(raw.host, 'server.host'),
    port: assertInteger(raw.port, 'server.port', 0, 65535),
    maxBodyBytes: assertInteger(raw.maxBodyBytes, 'server.maxBodyBytes', 1024),
    requestTimeoutMs: assertInteger(
      raw.requestTimeoutMs,
      'server.requestTimeoutMs',
      100,
    ),
    shutdownTimeoutMs: assertInteger(
      raw.shutdownTimeoutMs,
      'server.shutdownTimeoutMs',
      100,
    ),
  };
};

const validateLogConfig = (raw) => {
  assertObject(raw, 'log');
  return {
    path: assertNonEmptyString(raw.path, 'log.path'),
    keepDays: assertInteger(raw.keepDays, 'log.keepDays', 0),
    writeInterval: assertInteger(raw.writeInterval, 'log.writeInterval', 100),
    writeBuffer: assertInteger(raw.writeBuffer, 'log.writeBuffer', 1024),
    toStdout: assertBoolean(raw.toStdout, 'log.toStdout'),
    toFile: assertBoolean(raw.toFile, 'log.toFile'),
    json: assertBoolean(raw.json, 'log.json'),
    debug: assertBoolean(raw.debug, 'log.debug'),
  };
};

const validateSimulatorConfig = (raw) => {
  assertObject(raw, 'simulator');
  return {
    defaultUserAgent: assertNonEmptyString(
      raw.defaultUserAgent,
      'simulator.defaultUserAgent',
    ),
    acceptLanguage: assertNonEmptyString(
      raw.acceptLanguage,
      'simulator.acceptLanguage',
    ),
    defaultTimeoutMs: assertInteger(
      raw.defaultTimeoutMs,
      'simulator.defaultTimeoutMs',
      500,
    ),
    maxRoutes: assertInteger(raw.maxRoutes, 'simulator.maxRoutes', 1),
    maxLoops: assertInteger(raw.maxLoops, 'simulator.maxLoops', 1),
    maxDwellSec: assertPositiveNumber(raw.maxDwellSec, 'simulator.maxDwellSec'),
    maxHistoryEntries: assertInteger(
      raw.maxHistoryEntries,
      'simulator.maxHistoryEntries',
      1,
    ),
  };
};

const loadConfig = async ({
  configDir = DEFAULT_CONFIG_DIR,
  env = process.env,
  mode,
} = {}) => {
  const context = vm.createContext({
    env: Object.freeze({ ...env }),
    duration,
  });

  const options = mode ? { mode, context } : { context };
  const loaded = await readConfig(configDir, options);
  const sections = loaded && loaded.sections ? loaded.sections : loaded;

  return {
    server: validateServerConfig(sections.server),
    log: validateLogConfig(sections.log),
    simulator: validateSimulatorConfig(sections.simulator),
  };
};

module.exports = {
  loadEnvFileIfExists,
  loadConfig,
};
