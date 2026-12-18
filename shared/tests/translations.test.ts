import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The texts of the shared components are translated in both games: each has its own public/i18n.
const root = fileURLToPath(new URL('../..', import.meta.url));
const files = readdirSync(join(root, 'shared'), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.(ts|html)$/.test(entry.name) && !/tests|node_modules/.test(entry.parentPath))
  .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8'))
  // What a choice between texts compares with is no text: `(state === 'any' ? … : …) | tr`.
  .map((code) => code.replace(/[!=]== '[^']*'/g, ''));

/** Texts that go through `tr`: `'…' | tr`, `(a ? '…' : '…') | tr`, `tr('…'`. */
const texts = new Set(
  files.flatMap((code) =>
    [...code.matchAll(/\(([^()]*)\) \| tr\b|((?:'(?:[^'\\]|\\.)*'|"[^"]*")) \| tr\b|\btr\(('(?:[^'\\]|\\.)*')/g)].flatMap(([, group, text, call]) =>
      [...(group ?? text ?? call).matchAll(/'((?:[^'\\]|\\.)*)'|"([^"]*)"/g)].map((match) => (match[1] ?? match[2]).replace(/\\(.)/g, '$1')),
    ),
  ),
);

describe('texts of the shared components', () => {
  it('finds them', () => {
    expect(texts).toContain("The presets' own hotkeys");
    expect(texts).toContain('Version {0} is out');
    expect(texts).toContain('{0} price check');
    expect(texts).toContain("Nothing found with every mod: the card's choice is searched instead");
  });

  it.each(['poe1', 'poe2'].flatMap((game) => ['uk', 'ru'].map((lang) => [game, lang])))('%s has them in %s', (game, lang) => {
    const { ui } = JSON.parse(readFileSync(join(root, `games/${game}/public/i18n/${lang}.json`), 'utf8')) as { ui: Record<string, string> };
    expect([...texts].filter((text) => /[a-z]/i.test(text) && !ui[text])).toEqual([]);
  });
});
