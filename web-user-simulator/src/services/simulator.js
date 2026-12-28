'use strict';

const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { sample } = require('metautil');
const { validateRunPlan } = require('../schemas/runPlan');
const { createCookieJar } = require('./cookieJar');

class ValidationError extends Error {
  constructor(errors, message = 'Invalid run plan') {
    super(message);
    this.name = 'ValidationError';
    this.errors = Array.isArray(errors) ? errors : [String(errors)];
    this.statusCode = 400;
  }
}

class ConflictError extends Error {
  constructor(message = 'Simulation is already running') {
    super(message);
    this.name = 'ConflictError';
    this.statusCode = 409;
  }
}

const STATIC_ASSET_RE =
  /\.(?:png|jpe?g|gif|webp|svg|ico|css|m?js|map|pdf|zip|tar|gz|mp4|mp3|woff2?|ttf|eot)$/i;

const IGNORED_HREF_PREFIXES = ['#', 'mailto:', 'javascript:', 'tel:', 'data:'];

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

const decodeHtmlEntities = (text) =>
  text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    const lower = entity.toLowerCase();
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower)
      ? NAMED_ENTITIES[lower]
      : match;
  });

const extractPageMeta = (html, baseUrl) => {
  if (typeof html !== 'string' || html.length === 0) {
    return { title: null, links: [] };
  }

  let title = null;
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    const decoded = decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim();
    if (decoded.length > 0) {
      title = decoded;
    }
  }

  const links = [];
  const seen = new Set();

  let base;
  try {
    base = new URL(baseUrl);
  } catch {
    return { title, links };
  }

  const anchorRe =
    /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;
  let match;
  while ((match = anchorRe.exec(html)) !== null) {
    const rawHref = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (!rawHref) continue;

    const lowerHref = rawHref.toLowerCase();
    if (IGNORED_HREF_PREFIXES.some((prefix) => lowerHref.startsWith(prefix))) {
      continue;
    }

    let resolved;
    try {
      resolved = new URL(decodeHtmlEntities(rawHref), base);
    } catch {
      continue;
    }

    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      continue;
    }
    if (resolved.origin !== base.origin) {
      continue;
    }
    if (STATIC_ASSET_RE.test(resolved.pathname)) {
      continue;
    }

    resolved.hash = '';
    const href = resolved.href;
    if (!seen.has(href)) {
      seen.add(href);
      links.push(href);
    }
  }

  return { title, links };
};

const PRESETS = [
  {
    id: 'basic-overview',
    name: 'Базовий огляд (3 сторінки)',
    description:
      'Послідовний перехід між еталонними публічними веб-сторінками з помірним часом перебування.',
    routes: [
      { url: 'https://example.com/', dwellSec: 2 },
      { url: 'https://www.iana.org/domains/reserved', dwellSec: 3 },
      { url: 'https://httpbin.org/html', dwellSec: 2 },
    ],
    loops: 1,
    jitterPct: 20,
    timeoutSec: 10,
    followLinks: false,
    maxFollowDepth: 1,
    maxDepth: 1,
  },
  {
    id: 'education-route',
    name: 'Освітній маршрут (ХНУРЕ + Вікіпедія)',
    description:
      'Імітація перегляду порталу ХНУРЕ та тематичних статей Вікіпедії з імітаційного моделювання.',
    routes: [
      { url: 'https://nure.ua/', dwellSec: 3 },
      {
        url: 'https://uk.wikipedia.org/wiki/%D0%86%D0%BC%D1%96%D1%82%D0%B0%D1%86%D1%96%D0%B9%D0%BD%D0%B5_%D0%BC%D0%BE%D0%B4%D0%B5%D0%BB%D1%8E%D0%B2%D0%B0%D0%BD%D0%BD%D1%8F',
        dwellSec: 4,
      },
      {
        url: 'https://uk.wikipedia.org/wiki/%D0%A5%D0%B0%D1%80%D0%BA%D1%96%D0%B2%D1%81%D1%8C%D0%BA%D0%B8%D0%B9_%D0%BD%D0%B0%D1%86%D1%96%D0%BE%D0%BD%D0%B0%D0%BB%D1%8C%D0%BD%D0%B8%D0%B9_%D1%83%D0%BD%D1%96%D0%B2%D0%B5%D1%80%D1%81%D0%B8%D1%82%D0%B5%D1%82_%D1%80%D0%B0%D0%B4%D1%96%D0%BE%D0%B5%D0%BB%D0%B5%D0%BA%D1%82%D1%80%D0%BE%D0%BD%D1%96%D0%BA%D0%B8',
        dwellSec: 4,
      },
    ],
    loops: 1,
    jitterPct: 15,
    timeoutSec: 12,
    followLinks: false,
    maxFollowDepth: 1,
    maxDepth: 1,
  },
  {
    id: 'httpbin-cookies',
    name: 'Швидкий тест редиректів і Cookie (httpbin)',
    description:
      'Перевірка обробки редиректів, збереження Cookie між запитами та передачі заголовків.',
    routes: [
      { url: 'https://httpbin.org/cookies/set/demo/1', dwellSec: 1.5 },
      { url: 'https://httpbin.org/cookies', dwellSec: 1.5 },
      { url: 'https://httpbin.org/headers', dwellSec: 1.5 },
    ],
    loops: 2,
    jitterPct: 10,
    timeoutSec: 10,
    followLinks: false,
    maxFollowDepth: 1,
    maxDepth: 1,
  },
];

const createEmptyStats = () => ({
  totalRequests: 0,
  succeeded: 0,
  successCount: 0,
  failed: 0,
  errorCount: 0,
  totalBytes: 0,
  totalDwellMs: 0,
  avgLatencyMs: 0,
  avgResponseMs: 0,
});

const createNoopLogger = () => ({
  log: () => {},
  info: () => {},
  warn: () => {},
  debug: () => {},
  error: () => {},
});

const sleepAbortable = (ms, signal) => {
  if (ms <= 0 || signal.aborted) {
    return Promise.resolve({ elapsedMs: 0, aborted: signal.aborted });
  }

  return new Promise((resolve) => {
    const start = Date.now();
    const onAbort = () => {
      clearTimeout(timer);
      resolve({ elapsedMs: Date.now() - start, aborted: true });
    };

    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve({ elapsedMs: Date.now() - start, aborted: false });
    }, ms);

    signal.addEventListener('abort', onAbort, { once: true });
  });
};

const createRequestSignal = (runSignal, timeoutMs) => {
  const controller = new AbortController();
  let timedOut = false;

  const onRunAbort = () => {
    controller.abort(runSignal.reason);
  };

  if (runSignal.aborted) {
    controller.abort(runSignal.reason);
  } else {
    runSignal.addEventListener('abort', onRunAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
  }, timeoutMs);
  if (typeof timer.unref === 'function') timer.unref();

  const cleanup = () => {
    clearTimeout(timer);
    runSignal.removeEventListener('abort', onRunAbort);
  };

  return {
    signal: controller.signal,
    cleanup,
    isTimedOut: () => timedOut,
  };
};

const computeDwellMs = (dwellSec, jitterPct) => {
  const baseMs = Math.max(0, Math.round(dwellSec * 1000));
  if (baseMs === 0 || jitterPct <= 0) return baseMs;
  const factor = 1 + (Math.random() * 2 - 1) * (jitterPct / 100);
  return Math.max(0, Math.round(baseMs * factor));
};

const readHeader = (headers, name) => {
  if (!headers) return '';
  if (typeof headers.get === 'function') {
    return headers.get(name) || '';
  }
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) {
      return Array.isArray(value) ? value.join(', ') : String(value ?? '');
    }
  }
  return '';
};

const readResponseBody = async (res) => {
  if (typeof res.arrayBuffer === 'function') {
    const ab = await res.arrayBuffer();
    const buf = Buffer.from(ab);
    return { bytes: buf.byteLength, text: buf.toString('utf8') };
  }
  if (typeof res.text === 'function') {
    const text = await res.text();
    return { bytes: Buffer.byteLength(text, 'utf8'), text };
  }
  return { bytes: 0, text: '' };
};

const createSimulator = ({
  config = {},
  logger,
  fetchImpl = globalThis.fetch,
} = {}) => {
  const simConfig = config && config.simulator ? config.simulator : config || {};
  const limits = {
    defaultUserAgent:
      simConfig.defaultUserAgent ||
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    acceptLanguage:
      simConfig.acceptLanguage || 'uk-UA,uk;q=0.9,en-US;q=0.8,en;q=0.7',
    defaultTimeoutMs: simConfig.defaultTimeoutMs || 10000,
    maxRoutes: simConfig.maxRoutes || 50,
    maxLoops: simConfig.maxLoops || 20,
    maxDwellSec: simConfig.maxDwellSec || 300,
    maxHistoryEntries: simConfig.maxHistoryEntries || 500,
  };

  const log = logger || createNoopLogger();
  const emitter = new EventEmitter();

  let state = 'idle';
  let runId = null;
  let startedAt = null;
  let finishedAt = null;
  let stopRequested = false;
  let current = null;
  let stats = createEmptyStats();
  let totalLatencyMs = 0;
  let visits = [];
  let events = [];

  let activeAbort = null;
  let activePromise = null;
  let eventSeq = 0;
  let visitSeq = 0;
  const listeners = new Set();

  const cloneStats = () => ({ ...stats });

  const pushBounded = (list, item) => {
    list.push(item);
    if (list.length > limits.maxHistoryEntries) {
      list.splice(0, list.length - limits.maxHistoryEntries);
    }
  };

  const notifyListeners = (event) => {
    emitter.emit(event.type, event);
    for (const listener of listeners) {
      try {
        listener(event);
      } catch (err) {
        log.warn('Simulator subscriber error:', err.message);
      }
    }
  };

  const emit = (type, payload = {}, { record = true } = {}) => {
    const event = {
      id: ++eventSeq,
      type,
      timestamp: new Date().toISOString(),
      ...payload,
    };
    if (record) {
      pushBounded(events, event);
    }
    notifyListeners(event);
    return event;
  };

  const executeVisit = async ({
    url,
    dwellSec,
    loop,
    totalLoops,
    stepIndex,
    totalSteps,
    followed,
    plan,
    cookieJar,
    runAbort,
    referer,
  }) => {
    if (runAbort.signal.aborted) {
      return { aborted: true, finalUrl: url, links: [] };
    }

    const step = stepIndex + 1;
    current = {
      phase: 'fetching',
      url,
      loop,
      totalLoops,
      step,
      stepIndex,
      totalSteps,
      followed,
      dwellMs: 0,
      dwellEndsAt: null,
    };

    emit('visit_start', {
      runId,
      url,
      loop,
      totalLoops,
      step,
      stepIndex,
      totalSteps,
      followed,
    });

    const headers = {
      'User-Agent': plan.userAgent,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': limits.acceptLanguage,
    };
    if (referer) {
      headers.Referer = referer;
    }
    const cookieHeader = cookieJar.getCookieHeader(url);
    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }

    const reqStart = Date.now();
    const reqSignal = createRequestSignal(runAbort.signal, plan.timeoutMs);

    let finalUrl = url;
    let status = 0;
    let ok = false;
    let contentType = '';
    let title = null;
    let bytes = 0;
    let links = [];
    let error = null;

    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        headers,
        redirect: 'follow',
        signal: reqSignal.signal,
      });

      finalUrl = res.url || url;
      status = typeof res.status === 'number' ? res.status : 0;
      ok = status >= 200 && status < 400;
      contentType = readHeader(res.headers, 'content-type');
      cookieJar.storeFromHeaders(finalUrl, res.headers);

      const body = await readResponseBody(res);
      bytes = body.bytes;

      const isHtml =
        contentType.toLowerCase().includes('html') ||
        (!contentType && /<(?:title|a\b)/i.test(body.text));
      if (isHtml && body.text) {
        const meta = extractPageMeta(body.text, finalUrl);
        title = meta.title;
        links = meta.links;
      }
    } catch (err) {
      if (runAbort.signal.aborted && !reqSignal.isTimedOut()) {
        reqSignal.cleanup();
        return { aborted: true, finalUrl: url, links: [] };
      }
      error = reqSignal.isTimedOut()
        ? `Request timed out after ${plan.timeoutSec}s`
        : err && err.message
          ? err.message
          : 'Request failed';
    } finally {
      reqSignal.cleanup();
    }

    const latencyMs = Date.now() - reqStart;

    stats.totalRequests += 1;
    if (ok) {
      stats.succeeded += 1;
      stats.successCount = stats.succeeded;
    } else {
      stats.failed += 1;
      stats.errorCount = stats.failed;
    }
    stats.totalBytes += bytes;
    totalLatencyMs += latencyMs;
    stats.avgLatencyMs = Math.round(totalLatencyMs / stats.totalRequests);
    stats.avgResponseMs = stats.avgLatencyMs;

    const visit = {
      id: ++visitSeq,
      runId,
      timestamp: new Date().toISOString(),
      loop,
      step,
      stepIndex,
      totalSteps,
      followed,
      url,
      finalUrl,
      status,
      statusCode: status,
      ok,
      contentType,
      title,
      bytes,
      latencyMs,
      responseMs: latencyMs,
      linksCount: links.length,
      linksFound: links.length,
      cookiesCount: cookieJar.size(),
      dwellMs: 0,
      error,
    };

    pushBounded(visits, visit);
    emit('visit_complete', {
      runId,
      visit: { ...visit },
      stats: cloneStats(),
    });

    if (runAbort.signal.aborted) {
      return { aborted: true, finalUrl, links, visit };
    }

    const dwellMs = computeDwellMs(dwellSec, plan.jitterPct);
    const dwellEndsAt = new Date(Date.now() + dwellMs).toISOString();

    current = {
      phase: 'dwelling',
      url: finalUrl,
      loop,
      totalLoops,
      step,
      stepIndex,
      totalSteps,
      followed,
      dwellMs,
      dwellEndsAt,
    };

    emit('dwell_start', {
      runId,
      url: finalUrl,
      dwellMs,
      dwellEndsAt,
      loop,
      totalLoops,
      step,
      stepIndex,
      totalSteps,
      followed,
    });

    const slept = await sleepAbortable(dwellMs, runAbort.signal);
    visit.dwellMs = slept.elapsedMs;
    stats.totalDwellMs += slept.elapsedMs;

    emit('dwell_end', {
      runId,
      url: finalUrl,
      plannedDwellMs: dwellMs,
      actualDwellMs: slept.elapsedMs,
      aborted: slept.aborted,
      loop,
      totalLoops,
      step,
      stepIndex,
      totalSteps,
      followed,
      stats: cloneStats(),
    });

    return {
      aborted: slept.aborted || runAbort.signal.aborted,
      finalUrl,
      links,
      visit,
    };
  };

  const runLoop = async (plan, runAbort) => {
    const cookieJar = createCookieJar();
    const totalSteps = plan.routes.length;
    let referer = null;
    let reason = 'completed';

    try {
      for (let loop = 1; loop <= plan.loops; loop++) {
        if (runAbort.signal.aborted) {
          reason = 'stopped';
          break;
        }

        const visitedInLoop = new Set();

        for (let stepIndex = 0; stepIndex < totalSteps; stepIndex++) {
          if (runAbort.signal.aborted) {
            reason = 'stopped';
            break;
          }

          const route = plan.routes[stepIndex];
          visitedInLoop.add(route.url);

          const result = await executeVisit({
            url: route.url,
            dwellSec: route.dwellSec,
            loop,
            totalLoops: plan.loops,
            stepIndex,
            totalSteps,
            followed: false,
            plan,
            cookieJar,
            runAbort,
            referer,
          });

          visitedInLoop.add(result.finalUrl);
          referer = result.finalUrl;

          if (result.aborted || runAbort.signal.aborted) {
            reason = 'stopped';
            break;
          }

          if (plan.followLinks && result.links.length > 0) {
            let currentLinks = result.links;
            for (let depth = 0; depth < plan.maxFollowDepth; depth++) {
              if (runAbort.signal.aborted) {
                reason = 'stopped';
                break;
              }

              const candidates = currentLinks.filter(
                (link) => !visitedInLoop.has(link),
              );
              if (candidates.length === 0) break;

              const nextUrl = sample(candidates);
              if (!nextUrl) break;

              visitedInLoop.add(nextUrl);

              const followResult = await executeVisit({
                url: nextUrl,
                dwellSec: route.dwellSec / 2,
                loop,
                totalLoops: plan.loops,
                stepIndex,
                totalSteps,
                followed: true,
                plan,
                cookieJar,
                runAbort,
                referer,
              });

              visitedInLoop.add(followResult.finalUrl);
              referer = followResult.finalUrl;
              currentLinks = followResult.links;

              if (followResult.aborted || runAbort.signal.aborted) {
                reason = 'stopped';
                break;
              }
            }
          }
        }
      }

      if (runAbort.signal.aborted) {
        reason = 'stopped';
      }
    } catch (err) {
      reason = runAbort.signal.aborted ? 'stopped' : 'error';
      log.error('Simulation error:', err);
    } finally {
      state = 'idle';
      current = null;
      finishedAt = new Date().toISOString();
      activeAbort = null;
      activePromise = null;

      emit('run_finished', {
        runId,
        reason,
        stats: cloneStats(),
        finishedAt,
      });
      log.info(`Simulation ${runId} finished with reason=${reason}`);
    }
  };

  const getStatus = () => ({
    state,
    running: state === 'running',
    runId,
    startedAt,
    finishedAt,
    stopRequested,
    current: current ? { ...current } : null,
    stats: cloneStats(),
    visits: visits.map((visit) => ({ ...visit })),
    events: events.map((event) => ({ ...event })),
  });

  const start = (rawPlan) => {
    const validation = validateRunPlan(rawPlan, limits);
    if (!validation.valid) {
      throw new ValidationError(validation.errors);
    }
    if (state === 'running') {
      throw new ConflictError('Simulation is already running');
    }

    const plan = validation.value;
    const runAbort = new AbortController();

    state = 'running';
    runId = crypto.randomUUID();
    startedAt = new Date().toISOString();
    finishedAt = null;
    stopRequested = false;
    current = null;
    stats = createEmptyStats();
    totalLatencyMs = 0;
    visits = [];
    events = [];
    activeAbort = runAbort;

    log.info(
      `Starting simulation ${runId}: routes=${plan.routes.length}, loops=${plan.loops}`,
    );

    emit('run_started', {
      runId,
      startedAt,
      loops: plan.loops,
      totalLoops: plan.loops,
      totalSteps: plan.routes.length,
      plan,
    });

    const initialStatus = getStatus();
    activePromise = runLoop(plan, runAbort);
    activePromise.catch(() => {});

    return initialStatus;
  };

  const stop = () => {
    if (state !== 'running' || !activeAbort) {
      return false;
    }
    stopRequested = true;
    emit('stop_requested', { runId });
    activeAbort.abort();
    log.info(`Stop requested for simulation ${runId}`);
    return true;
  };

  const clearLog = () => {
    if (state === 'running') {
      throw new ConflictError('Cannot clear log while simulation is running');
    }
    runId = null;
    startedAt = null;
    finishedAt = null;
    stopRequested = false;
    current = null;
    stats = createEmptyStats();
    totalLatencyMs = 0;
    visits = [];
    events = [];

    emit('log_cleared', {}, { record: false });
  };

  const getPresets = () =>
    PRESETS.map((preset) => {
      const clonedRoutes = preset.routes.map((route) => ({ ...route }));
      const plan = {
        routes: clonedRoutes.map((route) => ({ ...route })),
        loops: preset.loops,
        jitterPct: preset.jitterPct,
        timeoutSec: preset.timeoutSec,
        followLinks: preset.followLinks,
        maxFollowDepth: preset.maxFollowDepth,
        maxDepth: preset.maxDepth,
      };
      return {
        ...preset,
        routes: clonedRoutes,
        plan,
      };
    });

  const subscribe = (listener) => {
    if (typeof listener !== 'function') {
      throw new TypeError('Subscriber must be a function');
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const waitForIdle = () => activePromise || Promise.resolve();

  return {
    start,
    stop,
    clearLog,
    getStatus,
    getPresets,
    subscribe,
    waitForIdle,
    events: emitter,
    on: (...args) => emitter.on(...args),
    once: (...args) => emitter.once(...args),
    off: (...args) => emitter.off(...args),
    removeListener: (...args) => emitter.removeListener(...args),
  };
};

module.exports = {
  ValidationError,
  ConflictError,
  extractPageMeta,
  createSimulator,
};
