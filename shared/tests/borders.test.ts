import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// A change in one game must not be able to break the other: the games never import each other, and the
// shared code imports neither. What a game may use outside its folder is listed here.
const root = fileURLToPath(new URL('../..', import.meta.url));
const ALLOWED_OUTSIDE = ['shared', 'src-tauri/tauri.conf.json'];

function files(dir: string): string[] {
  // node_modules is not entered: the games' tests running at the same time make and delete folders there.
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : files(`${dir}/${entry.name}`);
    return entry.isFile() && /\.(ts|mts|css)$/.test(entry.name) ? [join(root, dir, entry.name)] : [];
  });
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

  // What it needs from the game it is built into comes as `@game/...` (shared/README.md).
  it('the shared code names no game', () => {
    expect(outside('shared', [])).toEqual([]);
  });

  it('what the shared code takes from a game, both games have', () => {
    const wanted = new Set(files('shared').flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/from '@game\/([^']+)'/g)].map(([, path]) => path)));
    expect(wanted.size).toBeGreaterThan(0);
    for (const game of ['poe1', 'poe2']) for (const path of wanted) expect(existsSync(join(root, `games/${game}/src/app/${path}.ts`)), `${game}: ${path}`).toBe(true);
  });
});
