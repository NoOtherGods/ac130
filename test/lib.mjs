// Headless helpers: serves docs/ and drives the game frame by frame.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp3': 'audio/mpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
export async function open({ w = 852, h = 393, dsf = 1, touch = true, pause = true } = {}) {
  const srv = createServer(async (q, r) => { try { const p = decodeURIComponent(q.url.split('?')[0]); const f = join(root, p === '/' ? 'index.html' : p); const d = await readFile(f); r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }); r.end(d); } catch { r.writeHead(404); r.end(); } }).listen(0);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver|deprecated/.test(m.text())) errors.push(m.type() + ': ' + m.text()); });
  await page.goto(`http://localhost:${srv.address().port}/`); for (let i = 0; !(await page.$('body.ready')); i++) { const why = errors.find((e) => /^(pageerror|error)/.test(e)); if (why || i > 300) { await browser.close(); srv.close(); throw new Error('did not start: ' + (why || 'timed out')); } await page.waitForTimeout(100); }
  if (pause) await page.evaluate(() => { G.paused = true; });
  const run = (sec, draw = true) => page.evaluate(([s, d]) => { const n = Math.round(s * 60); for (let i = 0; i < n; i++) G.step(1 / 60); if (d) { G.draw(); G.hud.update(1); } }, [sec, draw]);
  return { page, errors, run, close: async () => { await browser.close(); srv.close(); } };
}
