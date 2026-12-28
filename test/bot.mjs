// Plays whole missions headlessly to check balance, stability and CPU cost.
//   node test/bot.mjs <story|endless> <skill 0..1> [max minutes] [map]
import { open } from './lib.mjs';
const [mode = 'story', skill = '0.6', mins = '6', map = 'village'] = process.argv.slice(2);
const { page, errors, close } = await open();
await page.evaluate(() => { G.settings.endless = true; }); await page.tap('#start');
const r = await page.evaluate(async ([mode, skill, mins, map]) => {
  if (map !== G.mapId) { G.loadMap(map); G.mission.start('story'); }
  if (mode === 'endless') G.mission.start('endless'); const P = G.plane, W = G.weapons, M = G.mission, log = (G.radio.log = []), ms = []; let think = 0, tgt = null, end = null, ups = 0, maxBodies = 0, maxLive = 0; const st = {}, curve = [], marks = []; let last = '', air = 0, seen = new Set();
  G.bus.on('result', (x) => { end = x; }); G.bus.on('upgrade', () => { ups++; document.body.classList.remove('sheet'); M.pickUpgrade(M.offers()[0]); if (W.strikes) W.strike(); });
  const N = mins * 3600; for (let i = 0; i < N && !end; i++) {
    if (skill > 0 && (think -= 1 / 60) <= 0) { think = 0.9 - skill * 0.6; let best = -1; tgt = null;
      const E = [...G.choppers.list.filter((c) => c.st === 'in' || c.st === 'drop').map((s) => ({ s, w: 5 })), ...G.soldiers.list.filter((s) => !s.side && !['flee', 'crawl', 'help', 'burn'].includes(s.st)).map((s) => ({ s, w: 1 })), ...G.vehicles.list.filter((v) => !v.dead).map((s) => ({ s, w: 4 }))];
      for (const { s, w } of E) { let n = w; for (const o of E) if (o.s !== s && Math.hypot(o.s.x - s.x, o.s.z - s.z) < 7) n++; const gap = M.friendGap(s.x, s.z), sc = n + (gap < 25 ? 1.5 : 0) - Math.hypot(s.x - P.aim.x, s.z - P.aim.z) * 0.05 + 9; if (sc > best) { best = sc; tgt = { s, n, gap, ex: (Math.random() - 0.5) * 7 * (1 - skill), ez: (Math.random() - 0.5) * 7 * (1 - skill) }; } }
      if (tgt) { const { n, gap } = tgt, ok = (g) => !W.state[g].reload; for (const s of G.soldiers.list) if (!s.side) st[s.st] = (st[s.st] || 0) + 1; W.select(tgt.s.kind === 'apc' ? (ok('g105') ? 'g105' : 'g40') : tgt.s.kind === 'chop' ? (ok('g40') ? 'g40' : 'g25') : n >= 3 && gap > 30 && ok('g105') ? 'g105' : gap > 10 && ok('g40') ? 'g40' : 'g25'); } }
    W.release(); if (tgt && !tgt.s.dead) { const s = tgt.s, sp = s.v ?? s.sp ?? 0, l = W.tof() * skill, up = s.kind === 'chop' ? (s.y + 2) / (P.pos.y - s.y - 2) : 0, x = up ? s.x + (s.x - P.pos.x) * up : s.x + Math.sin(s.yaw) * sp * l + tgt.ex, z = up ? s.z + (s.z - P.pos.z) * up : s.z + Math.cos(s.yaw) * sp * l + tgt.ez, dx = x - P.aim.x, dz = z - P.aim.z, d = Math.hypot(dx, dz), k = Math.min(1, (20 + 40 * skill) / 60 / (d || 1)); P.aim.x += dx * k; P.aim.z += dz * k; if (d < 2.2 && !W.state[W.cur].reload) W.press(); }
    if (M.escort && last !== M.escort.i + M.escort.st) { last = M.escort.i + M.escort.st; marks.push(`${last}@${Math.round(M.t)}`); } for (const c of G.choppers.list) if (c.st === 'down' && !c.cnt) { c.cnt = 1; air++; } else if (c.st === 'in') c.cnt = 0;
    const t = performance.now(); G.step(1 / 60); ms.push(performance.now() - t); maxBodies = Math.max(maxBodies, G.physics.world.bodies.len()); maxLive = Math.max(maxLive, G.soldiers.count(0)); if (i % 1800 === 0) curve.push(`${Math.round(M.t)}s:${M.integrity.toFixed(0)}/${M.men}/${G.soldiers.count(0)}`); if (i % 600 === 0) await new Promise((r) => setTimeout(r));
  }
  ms.sort((a, b) => a - b); const bad = G.soldiers.list.filter((s) => !isFinite(s.x + s.y + s.z)).length;
  return { map, mode, skill, end, phase: M.phase, helo: Math.round(G.helo.hp), state: M.state, stop: M.escort?.i, st, stops: marks.join(' '), air, wave: M.wave, curve: curve.join(' '), cpu: { avg: +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(2), p95: +ms[(ms.length * 0.95) | 0].toFixed(2), p999: +ms[(ms.length * 0.999) | 0].toFixed(2), max: +ms.at(-1).toFixed(1) }, maxBodies, maxLive, shots: W.stats.shots, lines: log.length, kinds: new Set(log).size, bad };
}, [mode, +skill, +mins, map]);
console.log(JSON.stringify(r)); if (errors.length) console.log('ERRORS', errors.slice(0, 5)); await close(); process.exit(errors.length || r.bad ? 1 : 0);
