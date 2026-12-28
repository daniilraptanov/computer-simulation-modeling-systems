'use strict';

const getDefaultPath = (pathname) => {
  if (!pathname || !pathname.startsWith('/')) return '/';
  if (pathname === '/') return '/';
  const lastSlash = pathname.lastIndexOf('/');
  return lastSlash <= 0 ? '/' : pathname.slice(0, lastSlash);
};

const domainMatches = (hostname, domain, hostOnly) => {
  if (hostOnly) return hostname === domain;
  return hostname === domain || hostname.endsWith(`.${domain}`);
};

const pathMatches = (requestPath, cookiePath) => {
  if (requestPath === cookiePath) return true;
  if (!requestPath.startsWith(cookiePath)) return false;
  if (cookiePath.endsWith('/')) return true;
  return requestPath[cookiePath.length] === '/';
};

const extractSetCookieHeaders = (headers) => {
  if (!headers) return [];

  if (typeof headers.getSetCookie === 'function') {
    const list = headers.getSetCookie();
    return Array.isArray(list) ? list : [];
  }

  let raw = null;
  if (typeof headers.get === 'function') {
    raw = headers.get('set-cookie');
  } else if (typeof headers === 'object') {
    raw = headers['set-cookie'] ?? headers['Set-Cookie'] ?? null;
  }

  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string') return [];

  return raw
    .split(/,(?=\s*[^;,=\s]+=)/)
    .map((part) => part.trim())
    .filter(Boolean);
};

const parseSetCookie = (headerValue, parsedUrl, now) => {
  if (typeof headerValue !== 'string' || !headerValue.trim()) return null;

  const parts = headerValue.split(';');
  const pair = parts.shift();
  const eqIndex = pair.indexOf('=');
  if (eqIndex <= 0) return null;

  const name = pair.slice(0, eqIndex).trim();
  const value = pair.slice(eqIndex + 1).trim();
  if (!name) return null;

  const requestHost = parsedUrl.hostname.toLowerCase();
  let domain = requestHost;
  let hostOnly = true;
  let cookiePath = getDefaultPath(parsedUrl.pathname);
  let expiresAt = null;
  let hasMaxAge = false;
  let secure = false;

  for (const rawAttr of parts) {
    const attr = rawAttr.trim();
    if (!attr) continue;

    const attrEq = attr.indexOf('=');
    const attrName = (attrEq === -1 ? attr : attr.slice(0, attrEq))
      .trim()
      .toLowerCase();
    const attrVal = attrEq === -1 ? '' : attr.slice(attrEq + 1).trim();

    if (attrName === 'domain' && attrVal) {
      const normalizedDomain = attrVal.replace(/^\.+/, '').toLowerCase();
      if (!normalizedDomain) continue;
      if (!domainMatches(requestHost, normalizedDomain, false)) {
        return null;
      }
      domain = normalizedDomain;
      hostOnly = false;
    } else if (attrName === 'path' && attrVal.startsWith('/')) {
      cookiePath = attrVal;
    } else if (attrName === 'max-age') {
      if (/^-?\d+$/.test(attrVal)) {
        const seconds = Number(attrVal);
        hasMaxAge = true;
        expiresAt = seconds <= 0 ? 0 : now + seconds * 1000;
      }
    } else if (attrName === 'expires' && !hasMaxAge && attrVal) {
      const parsedTime = Date.parse(attrVal);
      if (!Number.isNaN(parsedTime)) {
        expiresAt = parsedTime;
      }
    } else if (attrName === 'secure') {
      secure = true;
    }
  }

  return {
    name,
    value,
    domain,
    hostOnly,
    path: cookiePath,
    expiresAt,
    secure,
  };
};

const createCookieJar = () => {
  const store = new Map();

  const purgeExpired = (now = Date.now()) => {
    for (const [key, cookie] of store.entries()) {
      if (cookie.expiresAt !== null && cookie.expiresAt <= now) {
        store.delete(key);
      }
    }
  };

  const storeFromHeaders = (url, headers) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      return;
    }

    const now = Date.now();
    const setCookies = extractSetCookieHeaders(headers);

    for (const rawCookie of setCookies) {
      const cookie = parseSetCookie(rawCookie, parsedUrl, now);
      if (!cookie) continue;

      const key = `${cookie.domain}\0${cookie.path}\0${cookie.name}`;
      if (cookie.expiresAt !== null && cookie.expiresAt <= now) {
        store.delete(key);
      } else {
        store.set(key, cookie);
      }
    }
  };

  const getCookieHeader = (url) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      return '';
    }

    const now = Date.now();
    purgeExpired(now);

    const requestHost = parsedUrl.hostname.toLowerCase();
    const requestPath = parsedUrl.pathname || '/';
    const isHttps = parsedUrl.protocol === 'https:';
    const matched = [];

    for (const cookie of store.values()) {
      if (cookie.secure && !isHttps) continue;
      if (!domainMatches(requestHost, cookie.domain, cookie.hostOnly)) continue;
      if (!pathMatches(requestPath, cookie.path)) continue;
      matched.push(cookie);
    }

    matched.sort((a, b) => b.path.length - a.path.length);
    return matched.map((c) => `${c.name}=${c.value}`).join('; ');
  };

  const clear = () => {
    store.clear();
  };

  const size = () => {
    purgeExpired();
    return store.size;
  };

  return {
    storeFromHeaders,
    getCookieHeader,
    clear,
    size,
  };
};

module.exports = { createCookieJar };
