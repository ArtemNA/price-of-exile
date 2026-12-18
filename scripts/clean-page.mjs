// Empties the output of one game's page before its build; the other game's page stays.
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const game = process.argv[2];
if (!/^poe[12]$/.test(game)) throw new Error('expected: poe1 or poe2');
rmSync(fileURLToPath(new URL(`../dist/app/${game}`, import.meta.url)), { recursive: true, force: true });
