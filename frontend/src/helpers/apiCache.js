// apiCache.js — stale-while-revalidate cache for GET endpoints.
// Goal: pages open instantly from browser storage, then refresh in the background.
// Mutations clear the cache so edits show immediately.

const PREFIX = '_xcache_';
const STALE_MS = 30 * 1000; // after this -> revalidate in background (still serve cached)
const HARD_MS = 10 * 60 * 1000; // after this -> do not serve stale; fetch fresh
const MAX_ENTRY_BYTES = 400000; // skip localStorage persist for huge responses (memory only)
const MAX_ENTRIES = 120; // soft cap on persisted entries

// Endpoints safe to cache. Live/polled ones (/operators/recordings/status,
// /activity-log) are intentionally excluded so they stay fresh.
const CACHE_PREFIXES = [
  '/columns',
  '/operators',
  '/rules',
  '/objections',
  '/training',
  '/calls',
  '/dashboard',
  '/stats',
];
const NEVER_CACHE = ['/operators/recordings/status', '/activity-log', '/calls/'];

const mem = new Map(); // key -> { data, ts }
const inflight = new Map(); // key -> Promise (dedupe simultaneous identical requests)

function userTag() {
  try {
    const a = JSON.parse(localStorage.getItem('_DARKONE_AUTH_KEY_') || '{}');
    return (a.token || 'anon').slice(-16);
  } catch (e) {
    return 'anon';
  }
}

function pathOf(url) {
  return String(url).split('?')[0];
}

export function isCacheable(url) {
  const p = pathOf(url);
  if (NEVER_CACHE.some((n) => p === n || p.indexOf(n) === 0)) return false;
  return CACHE_PREFIXES.some((pre) => p === pre || p.indexOf(pre) === 0);
}

function keyOf(url, config) {
  const params = config && config.params ? JSON.stringify(config.params) : '';
  return userTag() + '|' + url + '|' + params;
}

function persistKeys() {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.indexOf(PREFIX) === 0) keys.push(k);
  }
  return keys;
}

function evictOldest(n) {
  try {
    const withTs = persistKeys().map((k) => {
      let ts = 0;
      try {
        ts = (JSON.parse(localStorage.getItem(k)) || {}).ts || 0;
      } catch (e) {}
      return { k, ts };
    });
    withTs.sort((a, b) => a.ts - b.ts);
    withTs.slice(0, n).forEach((x) => localStorage.removeItem(x.k));
  } catch (e) {}
}

function readEntry(key) {
  if (mem.has(key)) return mem.get(key);
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw) {
      const e = JSON.parse(raw);
      mem.set(key, e);
      return e;
    }
  } catch (e) {}
  return null;
}

function writeEntry(key, data) {
  const e = { data, ts: Date.now() };
  mem.set(key, e);
  try {
    const s = JSON.stringify(e);
    if (s.length <= MAX_ENTRY_BYTES) {
      try {
        localStorage.setItem(PREFIX + key, s);
      } catch (quota) {
        evictOldest(30); // free space, then retry once
        try {
          localStorage.setItem(PREFIX + key, s);
        } catch (e3) {}
      }
      if (Math.random() < 0.1) {
        const keys = persistKeys();
        if (keys.length > MAX_ENTRIES) evictOldest(keys.length - MAX_ENTRIES);
      }
    }
  } catch (e2) {}
  return e;
}

// Clear all cached API data (called after any write so edits show immediately).
export function clearCache() {
  mem.clear();
  try {
    persistKeys().forEach((k) => localStorage.removeItem(k));
  } catch (e) {}
}

function fetchAndStore(key, url, config, fetcher, store) {
  if (inflight.has(key)) return inflight.get(key);
  const p = fetcher(url, config)
    .then((data) => {
      if (store) writeEntry(key, data);
      inflight.delete(key);
      return data;
    })
    .catch((err) => {
      inflight.delete(key);
      throw err;
    });
  inflight.set(key, p);
  return p;
}

// fetcher = (url, config) => Promise<data>  (raw axios get, already unwrapped to .data)
export function cachedGet(fetcher, url, config) {
  // Non-cacheable: no storage, but still dedupe identical in-flight requests.
  if (!isCacheable(url)) {
    return fetchAndStore('nc|' + keyOf(url, config), url, config, fetcher, false);
  }
  const key = keyOf(url, config);
  const entry = readEntry(key);
  if (entry) {
    const age = Date.now() - entry.ts;
    if (age <= HARD_MS) {
      // Serve cached instantly; refresh in background once it gets stale.
      if (age > STALE_MS) {
        fetchAndStore(key, url, config, fetcher, true).catch(() => {});
      }
      return Promise.resolve(entry.data);
    }
  }
  // No usable cache -> fetch fresh and store.
  return fetchAndStore(key, url, config, fetcher, true);
}
