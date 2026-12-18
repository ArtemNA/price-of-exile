// The gates a change needs: npm run gate [-- --since <ref>] [poe1] [poe2] [rust] [all]
// Without names they follow from the files changed since <ref> (default: HEAD, so the uncommitted ones):
//   games/poe1        the PoE 1 gate
//   games/poe2        the PoE 2 gate
//   src-tauri         the Rust gate
//   *.md, docs        none
//   anything else     every gate (shared code, build scripts, dependencies)
// The common gate (shared tests, borders between the games) always runs. Independent gates run together.
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const at = args.indexOf('--since');
const since = at < 0 ? 'HEAD' : args.splice(at, 2)[1];

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
function needed() {
  if (args.includes('all')) return ['poe1', 'poe2', 'rust'];
  if (args.length) return args;
  const found = new Set();
  for (const file of [...git('diff', '--name-only', since), ...git('ls-files', '--others', '--exclude-standard')]) {
    if (/\.md$|^docs\//.test(file)) continue;
    const game = /^games\/(poe[12])\//.exec(file)?.[1];
    if (game) found.add(game);
    else if (file.startsWith('src-tauri/')) found.add('rust');
    else return ['poe1', 'poe2', 'rust'];
  }
  return [...found];
}

const node = process.execPath;
const bin = (path) => `${root}node_modules/${path}`;
const tool = { vitest: bin('vitest/vitest.mjs'), tsc: bin('typescript/bin/tsc'), ng: bin('@angular/cli/bin/ng.js') };
const game = (id) => ({
  first: [[node, [`games/${id}/scripts/make-data-indexes.mjs`], '.']],
  then: [
    [node, [tool.tsc, '-p', 'tsconfig.app.json', '--noEmit'], `games/${id}`],
    [node, [tool.vitest, 'run'], `games/${id}`],
    [node, [tool.ng, 'build', '--output-path', `../../dist/gate/${id}`], `games/${id}`],
  ],
});
const GATES = {
  common: { first: [], then: [[node, [tool.vitest, 'run'], 'shared']] },
  poe1: game('poe1'),
  poe2: game('poe2'),
  rust: { first: [], then: [['cargo', ['test', '--locked'], 'src-tauri']] },
};

const run = ([command, a, cwd]) =>
  new Promise((done) => {
    let out = '';
    const child = spawn(command, a, { cwd: `${root}${cwd}`, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: undefined } });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => (out += text));
    child.on('error', (e) => done({ ok: false, out: String(e) }));
    child.on('close', (code) => done({ ok: code === 0, out }));
  });

const started = Date.now();
const names = ['common', ...needed()];
const results = await Promise.all(
  names.map(async (name) => {
    for (const step of GATES[name].first) {
      const result = await run(step);
      if (!result.ok) return { name, failed: [result] };
    }
    return { name, failed: (await Promise.all(GATES[name].then.map(run))).filter((result) => !result.ok) };
  }),
);
for (const { name, failed } of results) {
  for (const { out } of failed) console.log(`--- ${name}\n${out.split('\n').slice(-40).join('\n')}`);
}
for (const { name, failed } of results) console.log(`${failed.length ? 'FAIL' : 'ok  '} ${name}`);
console.log(`${Math.round((Date.now() - started) / 1000)} s`);
process.exitCode = results.some(({ failed }) => failed.length) ? 1 : 0;
