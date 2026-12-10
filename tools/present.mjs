import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const indexFile = join(project, 'dist', 'index.html');
const windowsCommand = process.env.ComSpec || 'cmd.exe';
const host = '127.0.0.1';
const ports = [4173, 4174, 4175, 4176, 4177, 4178, 4179, 4180];
const address = (port) => `http://${host}:${port}/`;

function checkNode() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 12)) {
    throw new Error('Install Node.js 22.12 or newer from https://nodejs.org/ and try again.');
  }
}

function installDependencies() {
  if (existsSync(join(project, 'node_modules', 'vite', 'package.json'))) return;

  const npm = spawnSync('where.exe', ['npm.cmd'], { stdio: 'ignore', windowsHide: true });
  if (npm.status !== 0) throw new Error('npm is required the first time dependencies are installed. Reinstall Node.js with npm enabled.');

  console.log('Installing ShadeRoute dependencies…');
  const result = spawnSync(windowsCommand, ['/d', '/c', 'npm.cmd', 'ci'], {
    cwd: project,
    stdio: 'inherit',
  });
  if (result.status !== 0) throw new Error('Dependency installation failed. Check the npm output above and try again.');
}

function portIsListening(port) {
  return new Promise((resolve) => {
    const socket = connect({ host, port });
    const finish = (inUse) => {
      socket.destroy();
      resolve(inUse);
    };
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.setTimeout(500, () => finish(false));
  });
}

async function probePreview(port, index) {
  try {
    const response = await fetch(address(port), { redirect: 'manual', signal: AbortSignal.timeout(850) });
    if (response.ok && response.headers.get('Content-Type')?.includes('text/html')) {
      return { inUse: true, matches: await response.text() === index };
    }
    await response.body?.cancel();
    return { inUse: true, matches: false };
  } catch {
    return { inUse: await portIsListening(port), matches: false };
  }
}

async function waitForPreview(port, index) {
  const deadline = Date.now() + 10000;
  do {
    if ((await probePreview(port, index)).matches) return true;
    await delay(150);
  } while (Date.now() < deadline);
  return false;
}

function openBrowser(url) {
  console.log(`Open ShadeRoute at ${url}`);
  if (process.argv.includes('--no-open')) return;

  // The URL is built from the fixed loopback address and a known numeric port.
  const result = spawnSync(windowsCommand, ['/d', '/s', '/c', `start "" ${url}`], {
    windowsHide: true,
    windowsVerbatimArguments: true,
    stdio: 'ignore',
  });
  if (result.status !== 0) console.log('Open the address above in your browser.');
}

async function run() {
  checkNode();
  installDependencies();
  const { build, preview } = await import('vite');
  if (!existsSync(indexFile)) {
    console.log('Building ShadeRoute for presentation…');
    await build({ root: project });
  }

  const index = readFileSync(indexFile, 'utf8');
  const discovered = await Promise.all(ports.map(async (port) => ({ port, ...await probePreview(port, index) })));
  const running = discovered.find(({ matches }) => matches);
  if (running) {
    console.log('ShadeRoute is already running.');
    openBrowser(address(running.port));
    return;
  }

  for (const { port, inUse } of discovered) {
    if (inUse) continue;
    const url = address(port);
    let server;
    try {
      server = await preview({ root: project, preview: { host, port, strictPort: true } });
    } catch (error) {
      if (!String(error.message).includes('already in use')) throw error;
      if ((await probePreview(port, index)).matches) {
        openBrowser(url);
        return;
      }
      continue;
    }

    if (!await waitForPreview(port, index)) {
      server.httpServer.close();
      throw new Error('The presentation server started, but the app did not load. Run npm run build and try again.');
    }

    openBrowser(url);
    console.log('Keep this window open during the demo. Press Ctrl+C when you are done.');
    return;
  }

  throw new Error('Ports 4173–4180 are busy. Close an app using one of these ports and try again.');
}

try {
  await run();
} catch (error) {
  console.error(`ShadeRoute could not start. ${error.message}`);
  process.exitCode = 1;
}
