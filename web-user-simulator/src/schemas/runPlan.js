'use strict';

const { Schema } = require('metaschema');
const { isHashObject } = require('metautil');

const DEFAULT_LIMITS = {
  maxRoutes: 50,
  maxLoops: 20,
  maxDwellSec: 300,
  defaultDwellSec: 2,
  defaultUserAgent:
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  defaultTimeoutMs: 10000,
};

const routeSchema = Schema.from({
  url: 'string',
  dwellSec: '?number',
});

const runPlanSchema = Schema.from({
  routes: {
    array: {
      url: 'string',
      dwellSec: '?number',
    },
  },
  loops: '?number',
  jitterPct: '?number',
  timeoutSec: '?number',
  timeoutMs: '?number',
  userAgent: '?string',
  followLinks: '?boolean',
  maxFollowDepth: '?number',
  maxDepth: '?number',
});

const stripUndefinedKeys = (obj) => {
  const cleaned = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      cleaned[key] = value;
    }
  }
  return cleaned;
};

const parseHttpUrl = (rawUrl) => {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (!parsed.hostname) {
    return null;
  }

  return parsed.href;
};

const validateRunPlan = (rawPlan, limits = {}) => {
  const effectiveLimits = { ...DEFAULT_LIMITS, ...limits };

  if (!isHashObject(rawPlan)) {
    return { valid: false, errors: ['Run plan must be a JSON object'] };
  }

  const errors = [];
  const cleaned = stripUndefinedKeys(rawPlan);

  if (cleaned.userAgent === null) {
    delete cleaned.userAgent;
  }

  const schemaCheck = runPlanSchema.check(cleaned);
  if (!schemaCheck.valid) {
    for (const err of schemaCheck.errors) {
      errors.push(String(err));
    }
  }

  const normalizedRoutes = [];
  if (!Array.isArray(cleaned.routes)) {
    if (errors.length === 0) {
      errors.push('Field "routes" must be an array');
    }
  } else {
    if (cleaned.routes.length === 0) {
      errors.push('Field "routes" must contain at least 1 route');
    } else if (cleaned.routes.length > effectiveLimits.maxRoutes) {
      errors.push(
        `Field "routes" exceeds maximum allowed routes (${effectiveLimits.maxRoutes})`,
      );
    }

    for (let i = 0; i < cleaned.routes.length; i++) {
      const route = cleaned.routes[i];
      if (!isHashObject(route)) {
        errors.push(`Route #${i + 1} must be an object`);
        continue;
      }

      const cleanedRoute = stripUndefinedKeys(route);
      const routeCheck = routeSchema.check(cleanedRoute);
      if (!routeCheck.valid) {
        errors.push(
          `Route #${i + 1} is invalid: ${routeCheck.errors.join(', ')}`,
        );
        continue;
      }

      const normalizedUrl = parseHttpUrl(cleanedRoute.url);
      if (!normalizedUrl) {
        errors.push(
          `Route #${i + 1} "url" must be a valid http:// or https:// URL`,
        );
      }

      const dwellSec =
        cleanedRoute.dwellSec === undefined
          ? effectiveLimits.defaultDwellSec
          : cleanedRoute.dwellSec;

      if (
        typeof dwellSec !== 'number' ||
        !Number.isFinite(dwellSec) ||
        dwellSec < 0 ||
        dwellSec > effectiveLimits.maxDwellSec
      ) {
        errors.push(
          `Route #${i + 1} "dwellSec" must be a finite number between 0 and ${effectiveLimits.maxDwellSec}`,
        );
      }

      if (normalizedUrl && typeof dwellSec === 'number' && Number.isFinite(dwellSec)) {
        normalizedRoutes.push({ url: normalizedUrl, dwellSec });
      }
    }
  }

  const loops = cleaned.loops === undefined ? 1 : cleaned.loops;
  if (
    typeof loops !== 'number' ||
    !Number.isInteger(loops) ||
    loops < 1 ||
    loops > effectiveLimits.maxLoops
  ) {
    errors.push(
      `Field "loops" must be an integer between 1 and ${effectiveLimits.maxLoops}`,
    );
  }

  const jitterPct = cleaned.jitterPct === undefined ? 0 : cleaned.jitterPct;
  if (
    typeof jitterPct !== 'number' ||
    !Number.isFinite(jitterPct) ||
    jitterPct < 0 ||
    jitterPct > 80
  ) {
    errors.push('Field "jitterPct" must be a finite number between 0 and 80');
  }

  let timeoutMs = effectiveLimits.defaultTimeoutMs;
  let timeoutSec = timeoutMs / 1000;
  if (cleaned.timeoutMs !== undefined) {
    if (
      typeof cleaned.timeoutMs !== 'number' ||
      !Number.isFinite(cleaned.timeoutMs) ||
      cleaned.timeoutMs < 50 ||
      cleaned.timeoutMs > 60000
    ) {
      errors.push(
        'Field "timeoutMs" must be a finite number between 50 and 60000',
      );
    } else {
      timeoutMs = Math.round(cleaned.timeoutMs);
      timeoutSec = timeoutMs / 1000;
    }
  } else if (cleaned.timeoutSec !== undefined) {
    if (
      typeof cleaned.timeoutSec !== 'number' ||
      !Number.isFinite(cleaned.timeoutSec) ||
      cleaned.timeoutSec < 0.5 ||
      cleaned.timeoutSec > 60
    ) {
      errors.push(
        'Field "timeoutSec" must be a finite number between 0.5 and 60',
      );
    } else {
      timeoutSec = cleaned.timeoutSec;
      timeoutMs = Math.round(timeoutSec * 1000);
    }
  }

  let userAgent = effectiveLimits.defaultUserAgent;
  if (cleaned.userAgent !== undefined) {
    if (typeof cleaned.userAgent !== 'string') {
      errors.push('Field "userAgent" must be a string');
    } else {
      const trimmedUa = cleaned.userAgent.trim();
      if (trimmedUa.length > 0) {
        if (trimmedUa.length > 512 || /[\r\n]/.test(trimmedUa)) {
          errors.push(
            'Field "userAgent" must be at most 512 characters and contain no line breaks',
          );
        } else {
          userAgent = trimmedUa;
        }
      }
    }
  }

  const followLinks =
    cleaned.followLinks === undefined ? false : cleaned.followLinks;
  if (typeof followLinks !== 'boolean') {
    errors.push('Field "followLinks" must be a boolean');
  }

  const rawDepth =
    cleaned.maxFollowDepth !== undefined
      ? cleaned.maxFollowDepth
      : cleaned.maxDepth;
  const maxFollowDepth = rawDepth === undefined ? 1 : rawDepth;
  if (
    typeof maxFollowDepth !== 'number' ||
    !Number.isInteger(maxFollowDepth) ||
    maxFollowDepth < 1 ||
    maxFollowDepth > 3
  ) {
    errors.push('Field "maxFollowDepth" must be an integer between 1 and 3');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    value: {
      routes: normalizedRoutes,
      loops,
      jitterPct,
      timeoutSec,
      timeoutMs,
      userAgent,
      followLinks,
      maxFollowDepth,
      maxDepth: maxFollowDepth,
    },
  };
};

module.exports = {
  routeSchema,
  runPlanSchema,
  validateRunPlan,
};
