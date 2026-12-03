/**
 * On-device persistence for the in-browser engine: the same append-only log, kept in
 * localStorage. Nothing leaves the device.
 */
import type { LogRecord, Persistence } from './store.ts';

export function browserPersistence(key = 'iris2'): Persistence {
  const read = (): LogRecord[] => {
    try { return JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { return []; }
  };
  let buffer = read();
  return {
    load: () => buffer.slice(),
    append(rec) {
      buffer.push(rec);
      try { localStorage.setItem(key, JSON.stringify(buffer)); } catch { /* storage full or blocked: keep in memory */ }
    },
  };
}

export function clearBrowserPersistence(key = 'iris2') {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}
