import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage } from 'node:http';
import type { ProxyOptions } from 'vite';
import { apiProxy } from './dev-proxy';

/**
 * The dev server shares one URL space between the SPA and the API. Two things must hold:
 * - every backend path the app calls is forwarded to the API; a missing one is answered
 *   with index.html, which AdminUsuarios rendered as data and blanked the page;
 * - a browser navigation to any SPA route (hard reload, pasted link) gets index.html,
 *   even when the route shares a prefix with the API (/processos, /clientes, /admin…).
 */

const SRC = join(__dirname, 'src');
const proxy = apiProxy('http://api');

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });

/** Static part of each path passed to apiFetch or given as a list endpoint. */
const calledPaths = (): string[] => {
  const found = new Set<string>();
  const literal = /(?:apiFetch(?:<[^>]*>)?\(\s*|ENDPOINT\s*=\s*|endpoint:\s*)['"`](\/[^'"`$?]*)/g;
  for (const file of sourceFiles(SRC)) {
    for (const m of Array.from(readFileSync(file, 'utf8').matchAll(literal))) found.add(m[1]);
  }
  return Array.from(found).sort();
};

/** Every <Route path="/..."> in App.tsx, with params filled in. */
const spaRoutes = (): string[] =>
  Array.from(readFileSync(join(SRC, 'App.tsx'), 'utf8').matchAll(/<Route path="(\/[^"]*)"/g))
    .map((m) => m[1].replace(/:\w+/g, '1'))
    .filter((p) => p !== '/' && !p.includes('*'));

const entryFor = (path: string): ProxyOptions | undefined => {
  const key = Object.keys(proxy).find((k) =>
    k.startsWith('^') ? new RegExp(k).test(path) : path === k || path.startsWith(`${k}/`),
  );
  return key ? proxy[key] : undefined;
};

/** Where the dev server sends a request: 'api' or the SPA's 'index'. */
const routeOf = (path: string, accept: string): 'api' | 'index' => {
  const entry = entryFor(path);
  if (!entry) return 'index';
  const req = { url: path, headers: { accept } } as unknown as IncomingMessage;
  const bypass = entry.bypass?.(req, undefined as never, entry);
  return bypass ? 'index' : 'api';
};

const FETCH_ACCEPT = '*/*';
const NAVIGATION_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

test('finds the backend paths the app calls and the SPA routes', () => {
  expect(calledPaths()).toEqual(expect.arrayContaining(['/users', '/admin/logs_acesso', '/clientes', '/publicacoes', '/publicacoes/']));
  expect(spaRoutes()).toEqual(expect.arrayContaining(['/admin/usuarios', '/processos/1', '/clientes', '/publicacoes/1']));
});

test.each(calledPaths())('fetch of %s goes to the API', (path) => {
  expect(routeOf(path, FETCH_ACCEPT)).toBe('api');
});

test.each(spaRoutes())('page navigation to %s serves the SPA', (path) => {
  expect(routeOf(path, NAVIGATION_ACCEPT)).toBe('index');
});
