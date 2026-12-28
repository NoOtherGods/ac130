import { CFG } from '../config.js';
import { rand } from '../engine/util.js';

// One place where any explosion touches the whole world, whoever caused it.
export class Combat {
  constructor(G) { this.G = G; this.jobs = []; }
  reset() { this.jobs.length = 0; }
  later(t, fn) { this.jobs.push({ t, fn }); }
  update(dt) { for (let i = this.jobs.length - 1; i >= 0; i--) if ((this.jobs[i].t -= dt) <= 0) this.jobs.splice(i, 1)[0].fn(); }
  detonate(x, y, z, id, hit = {}, owner = 'player') {
    const G = this.G, g = CFG.guns[id], k = owner === 'player' ? G.weapons.mods.blast : 1, blast = g.blast * k, carve = g.carve * k; let voxels = 0, house = 0, sacred = 0; const note = owner === 'player' && id !== 'g25' && G.mission?.live ? G.replay.note(x, y, z, id, hit) : null;
    G.structures.near(x, y, z, carve * 2, (b) => { const l = b.carve(x, y, z, carve); voxels += l.length; if (b === G.house) house = l.length; if (b.sacred) sacred += l.length; if (l.length) G.nav && (G.nav.dirty = true); G.debris.fromVoxels(b, l, x, y, z, g.push); });
    const wet = G.terrain.wet(x, z), ground = G.terrain.height(x, z), low = !wet && y - ground < carve * 0.9 + 0.3;
    if (low) { if (g.crater && hit.kind !== 'building') G.terrain.crater(x, z, g.crater * 2.3 * Math.sqrt(k), g.crater * 0.85); G.terrain.scorch(x, z, id === 'g25' ? 1.1 : blast * 0.62, id === 'g25' ? 0.35 : 0.8, id === 'g25' ? 0.4 : 1); }
    if (id === 'g105') G.air.blast(x, z, blast);
    if (id !== 'g25') G.debris.impulse(x, y, z, blast, g.push);
    if (wet && y < 0.4) G.fx.splash(x, z, id); else G.fx.explosion(x, y, z, id, hit.kind === 'building');
    if (id !== 'g25' && voxels > 22 && hit.kind === 'building' && Math.random() < (id === 'g105' ? 0.85 : 0.3)) G.fx.fire(x + rand(-1, 1), Math.max(ground + 0.4, y - carve * 0.6), z + rand(-1, 1), id === 'g105' ? 2.4 : 1.4, rand(28, 55));
    if (id === 'g40' && owner === 'player' && !wet) G.weapons.ignite(x, y, z); if (voxels > 6) G.fx.dust(x, y, z, Math.min(5, 1.5 + voxels * 0.012), Math.min(9, 2 + voxels * 0.03));
    if (id === 'g105' || id === 'g40') { // the pressure wave: glass goes first, then the jolt reaches the aircraft
      const big = id === 'g105', far = G.plane.pos.distanceTo({ x, y, z }), dl = far / 343 * CFG.soundDelay; G.fx.wave(x, z, blast * (big ? 1.5 : 1.2), big ? 1 : 0.5, wet); G.view.shock(x, y, z, big ? 1 : 0.4, blast * 2.4);
      G.structures.near(x, y, z, blast, (b) => { const d = Math.max(0, Math.hypot(b.x - x, b.z - z) - b.R * 0.6); this.later(d / 115, () => { const l = b.shatter(x, y, z, blast * 0.95); if (l.length) G.debris.glass(b, l, x, z, g.push); }); });
      this.later(dl, () => { G.plane.shake(g.shake * 0.55); if (big) G.plane.jolt(1); });
    } else G.plane.shake(g.shake * 0.32);
    const res = { x, y, z, id, owner, voxels, house, sacred, blast, kills: 0, friendly: 0, civ: 0, vehicles: 0, kind: hit.kind };
    G.choppers?.blast(x, y, z, g, blast, res, hit); G.vehicles?.blast(x, y, z, g, blast, k, res, hit); G.soldiers?.blast(x, y, z, g, blast, k, res, hit); G.props?.blast(x, y, z, g, blast);
    if (G.mission?.live && owner === 'player') { // context the radio reacts to
      const gap = G.mission.friendGap(x, z); res.nearFriend = gap < blast * 0.55 && id !== 'g25'; res.nearHouse = gap < 22; res.enemyNear = G.soldiers.list.some((s) => s.side === 0 && Math.hypot(s.x - x, s.z - z) < 26); res.occluded = hit.kind === 'building' && hit.building !== G.house && hit.want && Math.hypot(hit.want.x - x, hit.want.z - z) > 6 && G.soldiers.list.some((s) => s.side === 0 && Math.hypot(s.x - hit.want.x, s.z - hit.want.z) < 9);
    }
    if (note) G.replay.judge(note, res); G.bus.emit('blast', res); return res;
  }
}
