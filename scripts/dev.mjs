// Both games' dev servers for `npm run dev`: PoE 1 on 4200, which passes /poe2/ on to PoE 2 on 4201, so the
// windows load both pages from one address, as in a build.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const ng = fileURLToPath(new URL('../node_modules/@angular/cli/bin/ng.js', import.meta.url));
const serve = (cwd, ...args) => spawn(process.execPath, [ng, 'serve', ...args], { cwd, stdio: ['ignore', 'inherit', 'inherit'] });
const servers = [serve(`${root}games/poe2`, '--port', '4201', '--serve-path', '/poe2/'), serve(`${root}games/poe1`, '--port', '4200', '--proxy-config', '../../scripts/dev-proxy.json')];
const stop = () => servers.forEach((server) => server.kill());
servers.forEach((server) => server.on('exit', (code) => (stop(), (process.exitCode ??= code ?? 0))));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop);
