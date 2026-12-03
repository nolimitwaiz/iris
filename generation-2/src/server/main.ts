/**
 * Iris 2 server. Zero dependencies: node:http only.
 *
 *   node src/server/main.ts            → http://localhost:4747
 *
 * Serves the web client, serves the engine's TypeScript to the browser as JavaScript
 * (types stripped by Node) so the same brain can run on-device, and exposes the API.
 * A language model is used only if a key is present in the environment or in .env.
 */
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, normalize, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { createIris } from '../agent/iris.ts';
import { fileLog } from '../core/persist-node.ts';
import { languageModelFromEnv } from '../language/llm.ts';
import type { TurnOutput } from '../core/types.ts';

const ROOT = normalize(join(dirname(fileURLToPath(import.meta.url)), '..', '..'));

function loadEnv(file: string): Record<string, string> {
  if (!existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const env: Record<string, string | undefined> = { ...loadEnv(join(ROOT, '.env')), ...process.env };
if (env.IRIS_USE_BACKEND_ENV === '1') Object.assign(env, { ...loadEnv(join(ROOT, '..', 'backend', '.env')), ...env });

const model = languageModelFromEnv(env);
const iris = createIris({ persistence: fileLog(join(ROOT, 'data', env.IRIS_DATA ?? 'ledger.jsonl')), model });
const sse = new Set<ServerResponse>();

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.ts': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};
const tsCache = new Map<string, { mtime: number; js: string }>();

function serveFile(res: ServerResponse, rel: string) {
  const file = normalize(join(ROOT, rel));
  if (!file.startsWith(ROOT) || !existsSync(file) || /persist-node|server\//.test(rel)) { res.writeHead(404).end('not found'); return; }
  const ext = extname(file);
  let body: string | Buffer = readFileSync(file);
  if (ext === '.ts') {
    const src = body.toString('utf8');
    body = stripTypeScriptTypes(src, { mode: 'strip' });
  }
  res.writeHead(200, { 'content-type': MIME[ext] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(body);
}

async function readJson(req: IncomingMessage): Promise<any> {
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 2_000_000) throw new Error('body too large'); }
  return raw ? JSON.parse(raw) : {};
}

function send(res: ServerResponse, out: unknown, code = 200) {
  res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(out));
}

function push(out: TurnOutput) {
  if (!out.surfaces.length) return;
  const data = `data: ${JSON.stringify(out)}\n\n`;
  for (const r of sse) r.write(data);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) return serveFile(res, 'web/index.html');
    if (req.method === 'GET' && (url.pathname.startsWith('/web/') || url.pathname.startsWith('/src/'))) return serveFile(res, url.pathname.slice(1));

    if (url.pathname === '/api/info') return send(res, { mode: iris.mode, provider: model?.name, connectors: [] });
    if (url.pathname === '/api/home') return send(res, iris.home());
    if (url.pathname === '/api/state') return send(res, iris.store.snapshot());
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(': connected\n\n');
      sse.add(res);
      req.on('close', () => sse.delete(res));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/turn') return send(res, await iris.turn(await readJson(req)));
    if (req.method === 'POST' && url.pathname === '/api/act') {
      const b = await readJson(req);
      return send(res, await iris.act(String(b.id), b.op, b.note, b.now));
    }
    if (req.method === 'POST' && url.pathname === '/api/tick') {
      const b = await readJson(req);
      const out = await iris.tick(b.now);
      push(out);
      return send(res, out);
    }
    res.writeHead(404).end('not found');
  } catch (e: any) {
    send(res, { error: String(e?.message ?? e) }, 500);
  }
});

const port = Number(env.PORT ?? 4747);
server.listen(port, () => {
  console.log(`Iris 2 on http://localhost:${port}  ·  ${model ? `language model: ${model.name}` : 'offline: no API keys, full function'}`);
});

// proactive loop: once a minute, check commitments, deadlines and the morning check-in
setInterval(async () => { try { push(await iris.tick()); } catch (e) { console.error('[tick]', e); } }, 60_000).unref();
