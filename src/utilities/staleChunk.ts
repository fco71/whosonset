import React from 'react';

// After a deploy, a tab opened on the previous release asks for code chunks that no
// longer exist (their file names change with every build) and fails with a
// ChunkLoadError. Reloading picks up the new release. Guarded so it reloads at most
// once per minute, never in a loop.

const RELOAD_KEY = 'mfj:staleChunkReloadAt';

export function isStaleChunkError(error: unknown): boolean {
  const e = error as { name?: unknown; message?: unknown } | null;
  const name = typeof e?.name === 'string' ? e.name : '';
  const message = typeof e?.message === 'string' ? e.message : String(error ?? '');
  return name === 'ChunkLoadError' ||
    /Loading (CSS )?chunk [\w-]+ failed/i.test(message) ||
    /Failed to fetch dynamically imported module/i.test(message) ||
    /error loading dynamically imported module/i.test(message);
}

// Same-origin URL of the file that failed to load, when the error carries one
// (webpack sets error.request; the message also ends with the URL).
export function staleChunkUrl(error: unknown): string | null {
  if (typeof window === 'undefined') return null;
  const e = error as { request?: unknown; message?: unknown } | null;
  const message = typeof e?.message === 'string' ? e.message : '';
  const candidate = typeof e?.request === 'string' && e.request
    ? e.request
    : (message.match(/(https?:\/\/[^\s)]+|\/static\/[^\s)]+)/) || [])[1];
  if (!candidate) return null;
  try {
    const url = new URL(candidate, window.location.href);
    return url.origin === window.location.origin ? url.href : null;
  } catch {
    return null;
  }
}

// Returns true if a reload was started (the caller should stop handling the error).
export function reloadOnceForStaleChunk(error: unknown): boolean {
  if (typeof window === 'undefined' || !isStaleChunkError(error)) return false;
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < 60_000) return false;
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // Storage blocked: still reload once; the error boundary covers a repeat failure.
  }
  const reload = () => window.location.reload();
  const url = staleChunkUrl(error);
  if (url && typeof fetch === 'function') {
    // Files under /static/ are cached for a year (firebase.json). If this URL was ever
    // answered with the HTML fallback (a deploy caught half-way), the browser would keep
    // that bad copy and fail again after the reload. A cache-bypassing fetch replaces
    // the cached entry first; the timer keeps a hung request from blocking the reload.
    const timer = window.setTimeout(reload, 3000);
    fetch(url, { cache: 'reload', credentials: 'same-origin' })
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(timer);
        reload();
      });
  } else {
    reload();
  }
  return true;
}

// React.lazy that reloads the page once when its chunk is gone after a deploy.
export function lazyWithReload<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(() => factory().catch((error: unknown) => {
    if (reloadOnceForStaleChunk(error)) return new Promise<{ default: T }>(() => undefined);
    throw error;
  }));
}
