import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { apiProxy } from './dev-proxy';

/**
 * Every backend path the app calls must be forwarded by the dev proxy. A path missing
 * here is answered by Vite with index.html (200 text/html), which the screen then
 * renders as data: AdminUsuarios crashed on it and left the whole page blank.
 */

const SRC = join(__dirname, 'src');

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });

/** First segment of each path literal (`'/x'`, `"/x"` or `` `/x` ``) passed to apiFetch or used as ENDPOINT. */
const calledPaths = (): string[] => {
  const found = new Set<string>();
  const literal = /(?:apiFetch(?:<[^>]*>)?\(\s*|ENDPOINT\s*=\s*)['"`](\/[\w-]+)/g;
  for (const file of sourceFiles(SRC)) {
    for (const m of readFileSync(file, 'utf8').matchAll(literal)) found.add(m[1]);
  }
  return [...found].sort();
};

const proxied = (path: string): boolean =>
  Object.keys(apiProxy('http://api')).some((key) =>
    key.startsWith('^') ? new RegExp(key).test(path) : path === key || path.startsWith(`${key}/`),
  );

test('finds the backend paths the app calls', () => {
  expect(calledPaths()).toContain('/users');
});

test.each(calledPaths())('dev proxy forwards %s to the API', (path) => {
  expect(proxied(path)).toBe(true);
});
