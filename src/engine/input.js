// Left thumb drags to aim, right thumb fires. Any touch that doesn't start on a button aims.
export class Input {
  constructor(G) {
    this.G = G; this.aimId = null; this.last = { x: 0, y: 0 }; const stage = document.getElementById('stage');
    const down = (e) => { if (this.aimId !== null || !G.playing) return; this.aimId = e.pointerId; this.last.x = e.clientX; this.last.y = e.clientY; };
    const move = (e) => { if (e.pointerId !== this.aimId) return; if (G.playing) G.plane.drag(e.clientX - this.last.x, e.clientY - this.last.y); this.last.x = e.clientX; this.last.y = e.clientY; };
    const up = (e) => { if (e.pointerId === this.aimId) this.aimId = null; };
    stage.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);

    const fire = document.getElementById('fire'); this.fireId = null;
    fire.addEventListener('pointerdown', (e) => { e.preventDefault(); this.fireId = e.pointerId; fire.classList.add('on'); G.weapons.press(); });
    const off = (e) => { if (e.pointerId === this.fireId) { this.fireId = null; fire.classList.remove('on'); G.weapons.release(); } }; window.addEventListener('pointerup', off); window.addEventListener('pointercancel', off);

    // Safari: no page zoom, scroll, text selection or callouts while playing.
    for (const t of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'selectstart']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
    document.addEventListener('touchmove', (e) => { if (!e.target.closest?.('.scroll')) e.preventDefault(); }, { passive: false });
    document.addEventListener('touchstart', (e) => { if (e.target.closest?.('#stage, #hud')) e.preventDefault(); }, { passive: false });

    window.addEventListener('keydown', (e) => { if (e.repeat) return; const k = e.key.toLowerCase(); if (k === ' ') G.weapons.press(); else if (k >= '1' && k <= '3') G.weapons.select(['g25', 'g40', 'g105'][k - 1]); else if (k === 'v') G.cycleView(); else if (k === 'z') G.cycleZoom(); else if (k === 'f') G.toggleFps(); else if (k === 'x') G.air.flare(); });
    window.addEventListener('keyup', (e) => { if (e.key === ' ') G.weapons.release(); });
  }
  clear() { this.aimId = this.fireId = null; document.getElementById('fire').classList.remove('on'); this.G.weapons.release(); }
}
export const tap = (el, fn) => { (typeof el === 'string' ? document.getElementById(el) : el).addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(e); }); };
