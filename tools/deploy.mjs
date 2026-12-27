// Publishes docs/ as one Cloudflare Worker with the files embedded, using only the plain REST API.
//   node tools/deploy.mjs            upload (needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN)
//   node tools/deploy.mjs --out dir  write the bundle to a folder for local testing instead
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, extname, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
const NAME = 'nightjar-gunship', root = new URL('../docs/', import.meta.url).pathname;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp3': 'audio/mpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream' };
const files = (await readdir(root, { recursive: true, withFileTypes: true })).filter((d) => d.isFile() && types[extname(d.name)]).map((d) => relative(root, join(d.parentPath, d.name)));
const imports = files.map((f, i) => `import f${i} from './f${i}.bin';`).join('\n');
const table = files.map((f, i) => `  ${JSON.stringify('/' + f)}: [f${i}, ${JSON.stringify(types[extname(f)])}],`).join('\n');
const worker = `${imports}
const F = {
${table}
};
export default { fetch(req) {
  let p = new URL(req.url).pathname; if (p === '/') p = '/index.html';
  const f = F[p]; if (!f) return new Response('Not found', { status: 404 });
  // Hashed files cache forever; the page itself is always re-checked so a refresh gets the newest build.
  return new Response(f[0], { headers: { 'content-type': f[1], 'cache-control': p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', 'x-content-type-options': 'nosniff' } });
} };`;
const parts = await Promise.all(files.map(async (f, i) => [`f${i}.bin`, await readFile(join(root, f))]));
const gz = gzipSync(Buffer.concat(parts.map((p) => p[1]))).length; console.log(`${files.length} files, ${(gz / 1e6).toFixed(2)} MB gzipped (limit 3)`);
const out = process.argv.indexOf('--out');
if (out > 0) { const d = process.argv[out + 1]; await mkdir(d, { recursive: true }); await writeFile(join(d, 'worker.js'), worker); for (const [n, b] of parts) await writeFile(join(d, n), b);
  await writeFile(join(d, 'wrangler.json'), JSON.stringify({ name: NAME, main: 'worker.js', compatibility_date: '2026-12-01', no_bundle: true, rules: [{ type: 'Data', globs: ['**/*.bin'] }] })); process.exit(); }
const dir = (await import('node:fs')).mkdtempSync('/tmp/deploy-'), args = ['-sS', '-X', 'PUT', `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/workers/scripts/${NAME}`, '-H', `Authorization: Bearer ${process.env.CLOUDFLARE_API_TOKEN}`];
await writeFile(join(dir, 'meta.json'), JSON.stringify({ main_module: 'worker.js', compatibility_date: '2026-12-01' })); await writeFile(join(dir, 'worker.js'), worker);
args.push('-F', `metadata=@${dir}/meta.json;type=application/json`, '-F', `worker.js=@${dir}/worker.js;type=application/javascript+module`);
for (const [n, b] of parts) { await writeFile(join(dir, n), b); args.push('-F', `${n}=@${dir}/${n};type=application/octet-stream`); }
const res = JSON.parse(execFileSync('curl', args, { maxBuffer: 1e8 })); (await import('node:fs')).rmSync(dir, { recursive: true });
console.log(res.success ? `deployed ${res.result.id} etag ${res.result.etag?.slice(0, 10)}` : JSON.stringify(res.errors)); process.exit(res.success ? 0 : 1);
