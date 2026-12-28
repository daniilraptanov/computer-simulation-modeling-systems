'use strict';

const DEFAULT_PORT = 8080;
const DEFAULT_TIMEOUT_MS = 3000;

const runHealthcheck = async ({
  port = Number(process.env.PORT) || DEFAULT_PORT,
  host = '127.0.0.1',
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch,
} = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (typeof timer.unref === 'function') timer.unref();

  try {
    const res = await fetchImpl(`http://${host}:${port}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    return Boolean(res && res.ok);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

if (require.main === module) {
  runHealthcheck()
    .then((ok) => {
      process.exit(ok ? 0 : 1);
    })
    .catch(() => {
      process.exit(1);
    });
}

module.exports = { runHealthcheck };
