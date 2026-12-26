// Shared by the smoke test and the capture program: serve game/ on a free port and open Chromium.
// Playwright is not part of the entry. Name its index.mjs in PLAYWRIGHT, or have `playwright` installed.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const gameDir = fileURLToPath(new URL('../game/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

export async function openBrowser() {
  const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
  const server = createServer(async (request, response) => {
    const path = normalize(join(gameDir, new URL(request.url, 'http://game').pathname.replace(/\/$/, '/index.html')));
    try {
      if (!path.startsWith(gameDir.endsWith(sep) ? gameDir : gameDir + sep)) throw new Error('outside game/');
      const body = await readFile(path);
      response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
    } catch {
      response.writeHead(path.endsWith('favicon.ico') ? 204 : 404).end();
    }
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  // A fresh 1280 x 800 page at scale 1, with every error and outside request written down.
  const openPage = async (query) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const faults = [];
    page.on('console', (message) => message.type() === 'error' && faults.push(`console: ${message.text()}`));
    page.on('pageerror', (error) => faults.push(`page: ${error.message}`));
    page.on('request', (request) => request.url().startsWith(origin) || faults.push(`outside request: ${request.url()}`));
    await page.goto(`${origin}/index.html${query}`);
    return { page, faults };
  };
  const close = async () => {
    await browser.close();
    server.close();
  };
  return { openPage, close };
}
