// Puts the page of PoE 2 beside the PoE 1 build (dist/app/poe1). Until its own build moves in here
// it is a stub that only lets the settings window go back to PoE 1.
import { cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (to) => fileURLToPath(new URL(`../${to}`, import.meta.url));
cpSync(path('games/poe2-stub'), path('dist/app/poe2'), { recursive: true });
