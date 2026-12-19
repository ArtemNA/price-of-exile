// For bg-check: an update "GitHub" whose files stop halfway, and a mirror that works, on this machine
// only. Usage: node update-server.mjs <port> <installer file> <its .sig file>
//   localhost:<port>/page          200 with a web page instead of latest.json
//   localhost:<port>/latest.json   names the installer at localhost:<port>/stall/, which hangs after 20 KB
//   127.0.0.1:<port>/v99.0.0/…     the mirror: the whole installer
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const [port, file, sig] = process.argv.slice(2);
const installer = readFileSync(file);
const name = 'App_99.0.0_x64-setup.exe';
const feed = JSON.stringify({
  version: '99.0.0',
  platforms: { 'windows-x86_64': { url: `http://localhost:${port}/stall/${name}`, signature: readFileSync(sig, 'utf-8').trim() } },
});

createServer((request, response) => {
  if (request.url === '/latest.json') response.setHeader('content-type', 'application/json').end(feed);
  else if (request.url === `/stall/${name}`) {
    response.setHeader('content-length', installer.length);
    response.write(installer.subarray(0, 20 * 1024));
  } else if (request.url === `/v99.0.0/${name}`) response.end(installer);
  else response.setHeader('content-type', 'text/html').end('<html>This page is not available</html>');
}).listen(Number(port), '127.0.0.1'); // this machine only: no firewall question
