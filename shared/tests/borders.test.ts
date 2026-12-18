import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// A change in one game must not be able to break the other: the games never import each other, and the
// shared code imports neither. What a game may use outside its folder is listed here.
const root = fileURLToPath(new URL('../..', import.meta.url));
const ALLOWED_OUTSIDE = ['shared/', 'src-tauri/tauri.conf.json'];

function files(dir: string): string[] {
  return readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|mts|css)$/.test(entry.name) && !entry.parentPath.includes('node_modules'))
    .map((entry) => join(entry.parentPath, entry.name));
}

/** Files a file names relatively: imports, dynamic imports, mocks, stylesheets. */
function relativeUses(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/(?:from|import|mock|doMock|importActual|@import|@source|url)\s*\(?\s*(?:not\s+)?['"](\.[^'"]+)['"]/g)]
    .map(([, path]) => relative(root, resolve(dirname(file), path)).split(sep).join('/'));
}

const outside = (dir: string, allowed: string[]) =>
  files(dir).flatMap((file) =>
    relativeUses(file)
      .filter((path) => !`${path}/`.startsWith(`${dir}/`) && !allowed.some((prefix) => path.startsWith(prefix)))
      .map((path) => `${relative(root, file).split(sep).join('/')} -> ${path}`),
  );

describe('borders between the games', () => {
  it.each(['games/poe1', 'games/poe2'])('%s uses only itself and the shared code', (game) => {
    expect(files(game).length).toBeGreaterThan(50);
    expect(outside(game, ALLOWED_OUTSIDE)).toEqual([]);
  });

  it('the shared code uses no game', () => {
    expect(outside('shared', [])).toEqual([]);
  });
});
