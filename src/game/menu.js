import { MAPS } from '../world/maps.js';
import { UPGRADES } from './mission.js';
import { CAMPAIGN, DEMOS, TIERS } from './levels.js';
import { tap } from '../engine/input.js';

const $ = (id) => document.getElementById(id), SPEEDS = [1.25, 1.6, 2, 2.6, 3.3];
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const LOST = { lose_ff: 'RELIEVED OF DUTY', lose_civ: 'RELIEVED OF DUTY', lose_helo: 'HELICOPTER LOST', lose_time: 'OUT OF TIME', lose_plane: 'NIGHTJAR IS DOWN', lose_host: 'HOSTAGES LOST', lose_convoy: 'CONVOY LOST', lose_bridge: 'THE BRIDGE IS GONE' };
const WHY = { lose_ff: 'Too many of your own men died to your shells.', lose_civ: 'Three of your shells hit civilians.', lose_plane: 'Three missiles got through. Watch for the tone and hit FLARES.', lose_host: 'Keep shells away from the marked building, and keep the three of them alive.', lose_bridge: 'Your shells brought down the bridge relief had to cross.', lose_convoy: 'Not enough trucks left to go on.' };

export function menus(G) {
  const body = document.body.classList, P = G.progress, set = G.settings; let tab = 'camp', pick = null;

  const sheet = (title, text, buttons, pics = []) => {
    G.input.clear(); $('shead').textContent = title; $('stext').textContent = text; $('spics').replaceChildren(...pics); $('sheet').classList.toggle('pics', !!pics.length);
    $('sbtn').replaceChildren(...buttons.map(([label, sub, fn]) => { const b = el('button', 'big', label); if (sub) b.append(el('small', '', sub)); b.onclick = () => { body.remove('sheet'); G.bus.emit('ui'); fn(); }; return b; })); body.add('sheet');
  };
  const begin = (def) => { G.audio.unlock(); G.frozen = false; G.playing = true; body.remove('sheet'); body.add('playing'); G.mission.start(def); G.gov.reset(3); };
  // Load the right map, in the right weather, then go.
  const play = (def) => { const id = def.map || G.mapId, env = def.env ? JSON.stringify(def.env) : ''; G.audio.unlock(); if (G.mapId === id && G.envKey === env) return begin(def); if (G.loading) return; G.loading = true; $('start').disabled = true; $('start').textContent = 'LOADING'; setTimeout(() => { G.loadMap(id, def.env); G.loading = false; draw(); begin(def); }, 60); };
  // What this mission is, and what is new in it.
  const brief = (def) => { const lv = Math.min(4, def.tier + (P.tour && def.chapter ? 1 : 0)), T = TIERS[lv], names = P.c.squad.slice(0, def.kind === 'hold' || def.kind === 'bridge' ? 6 : 4).map((s) => s.name + (s.m ? ` (${s.m})` : '')).join(', '); sheet(def.name, `${def.text}\n\nLevel ${lv + 1}, ${T.name.toLowerCase()}. ${T.text}${def.chapter ? `\n\nYour men: ${names}` : ''}`, [['GO', '', () => play({ ...def })], ['BACK', '', () => {}]]); };

  const best = () => (set.best ||= set.bestWave ? { village: set.bestWave } : {});
  const card = (name, left, right, sel, shut, fn) => { const b = el('button', 'card' + (sel ? ' sel' : '') + (shut ? ' shut' : ''), name), s = el('small'); s.append(el('span', '', left), el('b', '', right)); b.append(s); if (!shut) b.onclick = () => { G.bus.emit('ui'); fn(); }; return b; };
  function draw() {
    for (const b of document.querySelectorAll('#tabs [data-tab]')) b.classList.toggle('sel', b.dataset.tab === tab); const free = tab === 'free'; let tiers = free;
    if (tab === 'camp') { if (!CAMPAIGN.includes(pick)) pick = CAMPAIGN[P.tour ? 0 : Math.min(P.c.done, CAMPAIGN.length - 1)]; $('cards').replaceChildren(...CAMPAIGN.map((d, i) => { const open = P.open(i), n = P.c.stars[d.id] || 0, c = card(`${i + 1} ${d.name}`, open ? TIERS[Math.min(4, d.tier + (P.tour ? 1 : 0))].name.toLowerCase() : 'locked', '★'.repeat(n) + (open ? '☆'.repeat(3 - n) : ''), pick === d, !open, () => { pick = d; draw(); }); c.dataset.id = d.id; return c; })); }
    else if (tab === 'demo') { if (!DEMOS.includes(pick)) pick = DEMOS[0]; tiers = pick.pick; $('cards').replaceChildren(...DEMOS.map((d) => { const c = card(d.name, d.pick ? 'one level' : 'all five levels', '', pick === d, false, () => { pick = d; draw(); }); c.dataset.id = d.id; return c; })); }
    else { pick = null; $('cards').replaceChildren(...Object.entries(MAPS).map(([id, m]) => { const c = card(m.name, m.sub, '', G.mapId === id, false, () => { if (G.loading || (G.mapId === id && !G.envKey)) return; G.loading = true; $('start').disabled = $('endless').disabled = true; $('start').textContent = 'LOADING'; setTimeout(() => { G.loadMap(id); G.loading = false; G.gov.reset(2); draw(); }, 60); }); c.dataset.map = id; return c; })); }
    $('tiers').replaceChildren(...(tiers ? TIERS.map((T, i) => { const b = el('button', 'tier' + (set.tier === i ? ' sel' : ''), `${i + 1} ${T.name}`); b.onclick = () => { set.tier = i; G.save(); G.bus.emit('ui'); draw(); }; return b; }) : []));
    const T = TIERS[set.tier]; $('blurb').textContent = free ? `${MAPS[G.mapId].text} ${T.name}: ${T.add.toLowerCase()}.` : tiers ? `${pick.text} ${T.name}: ${T.add.toLowerCase()}.` : `${pick.text}${pick.chapter ? ` New here: ${TIERS[pick.tier].add.toLowerCase()}.` : ''}`;
    $('endless').hidden = !free; $('endless').disabled = !set.endless; $('endless').textContent = set.endless ? 'ENDLESS' : 'ENDLESS LOCKED'; $('start').disabled = false; $('start').textContent = tab === 'demo' ? 'START DEMO' : 'START MISSION'; const w = best()[G.mapId]; $('blurb').textContent += free && w ? ` Best endless wave here: ${w}.` : tab === 'camp' && P.tour ? ` Tour ${P.tour + 1}, a level harder.` : '';
  }
  for (const b of document.querySelectorAll('#tabs [data-tab]')) b.onclick = () => { if (G.loading) return; tab = b.dataset.tab; G.bus.emit('ui'); draw(); };
  $('start').onclick = () => { if (G.loading) return; G.audio.unlock(); if (tab === 'free') play('story'); else if (tab === 'camp') brief(pick); else play({ ...pick, tier: pick.pick ? set.tier : 0 }); }; $('endless').onclick = () => play('endless');

  const menu = () => { G.playing = false; G.frozen = false; G.mission.live = false; G.mission.endT = 0; G.mission.state = 'idle'; G.radio.reset(); for (const k of ['helo', 'choppers', 'air', 'close']) G[k].reset(); body.remove('playing', 'sheet'); draw(); };
  // Home screen: iOS gives an installed app its own storage, so progress rides along in the page address.
  const app = navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches, q = new URLSearchParams(location.search); if (q.has('endless') && !set.endless) { set.endless = true; G.save(); } if (+q.get('c') > P.c.done) { P.c.done = Math.min(CAMPAIGN.length, +q.get('c')); G.save(); }
  const carry = () => { const s = (set.endless ? '?endless' : '') + (P.c.done ? `${set.endless ? '&' : '?'}c=${P.c.done}` : ''); if (s !== location.search) try { history.replaceState(null, '', location.pathname + s); } catch {} }; carry();
  $('install').hidden = !!app; $('install').onclick = () => sheet('PLAY IT AS AN APP', 'In Safari, tap Share (look under the ••• button if you don’t see it), then Add to Home Screen. Keep “Open as Web App” on and tap Add. Open Nightjar from the new icon and the address bar is gone.', [['GOT IT', '', () => {}]]);

  const pause = G.pause = () => { if (G.replay.on) return G.replay.stop(); if (!G.playing || body.contains('sheet')) return; G.frozen = true; G.audio.ctx?.suspend?.(); const on = () => { G.frozen = false; G.audio.resume(); G.gov.reset(2); }, flip = (k, label) => [`${label} ${set[k] ? 'ON' : 'OFF'}`, '', () => { set[k] = !set[k]; G.save(); on(); }];
    sheet('PAUSED', '', [['RESUME', '', on], [G.audio.muted ? 'SOUND ON' : 'SOUND OFF', '', () => { G.audio.mute(!G.audio.muted); on(); }], flip('boxes', 'TARGET BOXES'), flip('gore', 'GORE'), flip('replay', 'REPLAYS'), [`AIM SPEED ${SPEEDS.indexOf(set.sens) + 1} OF 5`, 'tap to change', () => { set.sens = SPEEDS[(SPEEDS.indexOf(set.sens) + 1) % SPEEDS.length]; G.save(); on(); pause(); }], ['QUIT', '', () => { on(); menu(); }]]); };
  tap('pause', pause); tap('film', () => G.replay.stop());
  G.bus.on('upgrade', () => sheet(`WAVE ${G.mission.wave} CLEARED`, 'Pick one upgrade', G.mission.offers().map((k) => { const u = UPGRADES[k], n = G.mission.levels[k]; return [u.name + (n ? ` ${n + 1}` : ''), u.text, () => G.mission.pickUpgrade(k)]; })));

  // The picture after, then the replay, then the picture before, then the score.
  G.bus.on('result', (r) => {
    G.input.clear(); if (!set.replay || r.mode === 'endless') return result(r, []); const w = G.replay.wreckage(), pic = (t) => { const f = el('figure'), c = el('canvas'); c.width = 472; c.height = 236; G.replay.photo(c); f.append(c, t); return f; }, after = pic(`AFTER, ${w}% FLATTENED`); G.replay.play(() => { G.replay.rebuild(); const before = pic('BEFORE'); result(r, [before, after]); });
  });
  function result(r, pics) {
    const def = r.def, s = [`${r.kills} killed, ${r.ran} ran, ${r.vehicles} vehicles. ${r.men} of ${r.size} men came home${r.saved !== undefined ? `, ${r.saved} of 3 hostages` : ''}.`, r.civ && `${r.civ} civilian${r.civ > 1 ? 's' : ''} killed.`, r.ff && `${r.ff} lost to your fire.`, r.fallen.length && `Lost: ${r.fallen.join(', ')}.`].filter(Boolean).join(' '), again = () => play({ ...def }), wasTour = P.tour;
    if (r.mode === 'endless') { if (r.cleared > (best()[G.mapId] || 0)) { best()[G.mapId] = r.cleared; G.save(); } return sheet(LOST[r.key] || 'HOUSE OVERRUN', `You cleared ${r.cleared} waves. ${s}`, [['TRY AGAIN', '', () => play('endless')], ['MENU', '', menu]]); }
    const re = def.id === 'free' ? () => play('story') : again;
    if (!r.win) return sheet(LOST[r.key] || (r.push ? 'SQUAD LOST' : 'HOUSE OVERRUN'), `${WHY[r.key] ? WHY[r.key] + ' ' : ''}${s}`, [['TRY AGAIN', '', re], ['MENU', '', menu]], pics);
    const i = CAMPAIGN.findIndex((d) => d.id === def.id), first = !set.endless; if (i >= 0) P.finish(def, r); set.endless = true; G.save(); carry(); const next = i >= 0 && CAMPAIGN[i + 1], title = `${{ convoy: 'THEY GOT THROUGH', hostage: 'EVERYBODY OUT', bridge: 'THE BRIDGE HELD' }[def.kind] || (r.push ? 'THEY MADE IT' : 'EXTRACTION COMPLETE')}  ${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)}`;
    sheet(title, s + (P.tour > wasTour ? ' That is the whole campaign. The next tour is a level harder.' : first ? ' Endless mode unlocked in free play.' : ''), [next ? ['NEXT MISSION', next.name, () => { pick = next; tab = 'camp'; menu(); brief(next); }] : ['PLAY AGAIN', '', re], next ? ['PLAY AGAIN', '', re] : ['MENU', '', menu], ...(next ? [['MENU', '', menu]] : [])], pics);
  }
  return { pause, ready: draw };
}
