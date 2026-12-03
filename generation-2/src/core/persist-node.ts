/** Append-only JSONL log on disk (server mode). Not imported by the browser build. */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { LogRecord, Persistence } from './store.ts';

export function fileLog(path: string): Persistence {
  mkdirSync(dirname(path), { recursive: true });
  return {
    load(): LogRecord[] {
      if (!existsSync(path)) return [];
      return readFileSync(path, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
    },
    append(rec) { appendFileSync(path, JSON.stringify(rec) + '\n'); },
  };
}
