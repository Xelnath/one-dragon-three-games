/* One Dragon, Three Games: three playable toy games plus the boss-camera demo.
   freedom:  side view. Dive to gain speed, climb to spend it, ride thermals, skim peaks, burst clouds. Anti-mechanic: stamina that forces landings.
   power:    top down. Armies march in; breathe fire to burn whole formations. Anti-mechanic: 10x soldier health.
   treasure: top down. Eight kinds of treasure in five places; carry them home (they slow you) to fill the collection around the lair, chase off thieves. Anti-mechanic: every treasure sells for gold.
   boss:     side view. The orc's pet dragon, and what the player's camera can see when it hovers overhead vs flies in front.
   Every game runs on autopilot until it is clicked. Numbers are tuning for feel, not data. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const damp = (k, dt) => 1 - Math.exp(-k * dt);
  const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

  /* ---------- sprites (Kytara, 16x24 pixel art) ---------- */
  // content boxes, so a sprite is drawn centred on what is actually painted
  const BOX = { dragon: [0, 4, 16, 22], hero: [1, 2, 15, 21], corpse_hero: [0, 11, 16, 23], chest: [1, 9, 15, 21], fire: [1, 1, 15, 22], taiga: [0, 1, 16, 21], tree: [1, 1, 14, 22], den: [0, 9, 16, 21], wall: [0, 4, 16, 24] };
  const IMG = {};
  for (const n of Object.keys(BOX)) { const i = new Image(); i.src = `img/${n}.png`; IMG[n] = i; }
  const tints = {};
  function tinted(n, col, a = .55) {
    const key = n + col + a, im = IMG[n];
    if (tints[key]) return tints[key];
    if (!im.complete || !im.naturalWidth) return im;
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = a; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height);
    return (tints[key] = c);
  }
  function spr(g, n, x, y, s = 3, o = {}) {
    const im = o.tint ? tinted(n, o.tint, o.tintA) : IMG[n];
    if (!im || !im.width || (im instanceof Image && !im.complete)) return;
    const [x0, y0, x1, y1] = BOX[n], cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    g.save(); g.translate(x, y); if (o.rot) g.rotate(o.rot); g.scale(o.flip ? -s : s, (o.sy || 1) * s);
    g.globalAlpha = o.alpha ?? 1; g.imageSmoothingEnabled = false; g.drawImage(im, -cx, -cy); g.restore();
  }
  const shadow = (g, x, y, r, a = .25) => { g.fillStyle = `rgba(30,25,10,${a})`; g.beginPath(); g.ellipse(x, y, r, r * .38, 0, 0, Math.PI * 2); g.fill(); };
  const label = (g, s, x, y, col = '#fff', al = 'left', font = '700 13px Montserrat, sans-serif') => { g.font = font; g.textAlign = al; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = 'rgba(15,20,45,.7)'; g.strokeText(s, x, y); g.fillStyle = col; g.fillText(s, x, y); };

  /* ---------- input: one active game takes the keyboard; the rest fly themselves ---------- */
  const games = []; let active = null; const keys = {};
  const KEYMAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'act' };
  addEventListener('keydown', e => { const k = KEYMAP[e.code]; if (!k || !active) return; keys[k] = true; e.preventDefault(); });
  addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) keys[k] = false; if (e.code === 'Escape') activate(null); });
  addEventListener('pointerup', () => games.forEach(gm => (gm.ptr.down = false)));
  addEventListener('pointerdown', e => { if (!e.target.closest('canvas')) activate(null); });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  function activate(gm) { active = gm; games.forEach(x => x.el.classList.toggle('active', x === gm)); }

  function setup(id, W, H, impl) {
    const el = $('#' + id), cv = $('canvas', el), dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr;
    const gm = Object.assign({ id, el, cv, g: cv.getContext('2d'), W, H, dpr, ptr: { x: W / 2, y: H / 2, in: false, down: false, at: -9 }, idle: 99, t: 0 }, impl);
    const loc = e => { const r = cv.getBoundingClientRect(); gm.ptr.x = (e.clientX - r.left) * W / r.width; gm.ptr.y = (e.clientY - r.top) * H / r.height; };
    cv.addEventListener('pointermove', e => { loc(e); gm.ptr.in = true; });
    cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') gm.ptr.in = false; });
    cv.addEventListener('pointerdown', e => { e.preventDefault(); loc(e); activate(gm); gm.ptr.in = true; gm.ptr.down = true; gm.ptr.at = gm.t; });
    const anti = $('.anti', el); if (anti) anti.onchange = () => { gm.anti = anti.checked; gm.onAnti && gm.onAnti(); };
    gm.meterBar = $('.meter .bar i', el); gm.meterOut = $('.meter output', el); gm.out = $('.out', el);
    gm.anti = !!(anti && anti.checked);
    gm.reset();
    games.push(gm);
    return gm;
  }
  // what is steering this dragon right now: mouse, keys, a short coast after input stops, or the autopilot
  function ctl(gm, dt) {
    if (active === gm) {
      const kx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), ky = (keys.d ? 1 : 0) - (keys.u ? 1 : 0);
      if (kx || ky || keys.act) { gm.idle = 0; gm.lastMode = 'keys'; return { mode: 'keys', dx: kx, dy: ky, act: !!keys.act }; }
      if (gm.ptr.in) { gm.idle = 0; gm.lastMode = 'mouse'; return { mode: 'mouse', tx: gm.ptr.x, ty: gm.ptr.y, act: gm.ptr.down, tap: gm.ptr.at }; }
      gm.idle += dt;
      if (gm.idle < 4) return { mode: 'coast', act: false };
    }
    return { mode: 'auto' };
  }
  const setMeter = (gm, v) => { gm.meterBar.style.width = clamp(v, 0, 100).toFixed(1) + '%'; gm.meterOut.textContent = Math.round(clamp(v, 0, 100)); };
  function badge(gm, c) {
    const g = gm.g, you = c.mode !== 'auto';
    const s = you ? 'YOU' : 'AUTOPILOT · click to play';
    g.font = '700 11px Montserrat, sans-serif'; const w = g.measureText(s).width + 16;
    g.fillStyle = you ? 'rgba(21,32,68,.85)' : 'rgba(21,32,68,.55)'; g.beginPath(); g.roundRect(gm.W - w - 8, 8, w, 20, 10); g.fill();
    g.fillStyle = you ? '#ffb951' : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, gm.W - w / 2 - 8, 18.5);
  }
  // a top-down flier: steer toward a point (mouse/auto) or along a direction (keys)
  function steer(d, c, auto, dt, maxSpd, W, H) {
    let vx = 0, vy = 0;
    if (c.mode === 'keys') { const l = Math.hypot(c.dx, c.dy) || 1; vx = c.dx / l * maxSpd; vy = c.dy / l * maxSpd; }
    else if (c.mode === 'coast') { vx = d.vx * .985; vy = d.vy * .985; }
    else {
      const t = c.mode === 'mouse' ? { x: c.tx, y: c.ty } : auto, dx = t.x - d.x, dy = t.y - d.y, dist = Math.hypot(dx, dy);
      const sp = maxSpd * clamp(dist / 60); if (dist > 1) { vx = dx / dist * sp; vy = dy / dist * sp; }
    }
    d.vx = lerp(d.vx, vx, damp(5, dt)); d.vy = lerp(d.vy, vy, damp(5, dt));
    d.x = clamp(d.x + d.vx * dt, 16, W - 16); d.y = clamp(d.y + d.vy * dt, 30, H - 16);
    const sp = Math.hypot(d.vx, d.vy);
    if (sp > 25) d.face = d.face + angDiff(Math.atan2(d.vy, d.vx), d.face) * damp(8, dt);
  }
  function drawDragon(g, d, t, s = 3, lift = 16) {
    shadow(g, d.x, d.y + 10, 16 * s / 3, .22);
    const flip = Math.cos(d.face) < 0, bob = Math.sin(t * 7) * 2;
    spr(g, 'dragon', d.x, d.y - lift + bob, s, { flip, sy: 1 + Math.sin(t * 14) * .05 });
  }

  /* =====================================================================
     1. FREEDOM: soar over mountains. No enemies, no score: speed, thermals, near misses and clouds.
     ===================================================================== */
  const FREE = { dx: 130, base: 170, minSpd: 95, maxSpd: 430, stamDrain: 11, stamFill: 34 };
  const ridge = (wx, a, f, o, base) => base - (a * (.55 * Math.sin(wx * f + o) + .3 * Math.sin(wx * f * 2.3 + o * 1.7) + .15 * Math.sin(wx * f * 5.1 + o * .3)));
  const peaks = (wx, f, o) => Math.pow(Math.abs(Math.sin(wx * f + o)), 3);
  const nearY = wx => ridge(wx, 70, .0085, .6, 380) - 150 * peaks(wx, .0047, .3);
  const midY = wx => ridge(wx, 60, .007, 2.1, 300) - 130 * peaks(wx, .0058, 1.4);
  const farY = wx => ridge(wx, 50, .006, 4.2, 255) - 110 * peaks(wx, .0071, 2.2);
  const freedom = setup('freedom', 400, 440, {
    reset() {
      this.s = { x: 0, y: 160, vy: 0, spd: FREE.base, wonder: 30, stam: 100, rest: false, clouds: [], therm: [], parts: [], nextC: 300, nextT: 500, msg: '', msgT: 0 };
    },
    onAnti() { const s = this.s; s.stam = 100; s.rest = false; },
    update(dt) {
      const s = this.s, c = ctl(this, dt), W = this.W, H = this.H, t = this.t, dx = FREE.dx;
      const ground = nearY(s.x + dx);
      // spawn scenery ahead
      while (s.nextC < s.x + W + 200) { s.clouds.push({ wx: s.nextC, y: rand(50, 190), r: rand(26, 44), hit: false }); s.nextC += rand(170, 330); }
      while (s.nextT < s.x + W + 200) { s.therm.push({ wx: s.nextT, w: 46 }); s.nextT += rand(520, 900); }
      s.clouds = s.clouds.filter(k => k.wx - s.x > -80); s.therm = s.therm.filter(k => k.wx - s.x > -60);
      // where the dragon wants to be
      let ty;
      if (s.rest) ty = ground;
      else if (c.mode === 'mouse') ty = c.ty;
      else if (c.mode === 'keys') ty = s.y + c.dy * 160;
      else if (c.mode === 'coast') ty = s.y + s.vy * .3;
      else { let lo = 999; for (let k = 0; k < 220; k += 20) lo = Math.min(lo, nearY(s.x + dx + k)); const th = s.therm.find(k => k.wx - s.x > dx - 20 && k.wx - s.x < dx + 160); ty = th ? 120 : lo - 34 - 40 * (.5 + .5 * Math.sin(t * .6)); }
      const want = clamp((ty - s.y) * 3.2, -230, 320);
      s.vy = lerp(s.vy, want, damp(3, dt));
      const th = s.therm.find(k => Math.abs(k.wx - s.x - dx) < k.w / 2);
      if (th && !s.rest) { s.vy -= 520 * dt; }
      // dive to gain speed, climb to spend it, drift back to cruise
      s.spd += (s.vy * 1.05 - (s.spd - FREE.base) * .3 + (th ? 40 : 0)) * dt;
      s.spd = clamp(s.spd, s.rest ? 30 : FREE.minSpd, FREE.maxSpd);
      s.y += s.vy * dt;
      let scrape = false;
      if (s.y > ground - 12) { s.y = ground - 12; s.vy = Math.min(s.vy, 0); scrape = !s.rest; }
      if (s.y < 24) { s.y = 24; s.vy = Math.max(0, s.vy); }
      if (scrape) s.spd *= 1 - 1.6 * dt;
      // stamina (the anti-mechanic)
      if (this.anti) {
        if (!s.rest) { s.stam -= FREE.stamDrain * dt; if (s.stam <= 0) { s.rest = true; s.stam = 0; s.msg = 'Out of stamina. Land and rest.'; s.msgT = 2.5; } }
        else if (s.y >= ground - 13) { s.spd = lerp(s.spd, 28, damp(3, dt)); s.stam += FREE.stamFill * dt; if (s.stam >= 100) { s.stam = 100; s.rest = false; } }
      }
      s.x += s.spd * dt;
      const landed = s.rest && s.y >= ground - 13;
      // the fun: speed, near misses with the ridge, thermals, clouds
      const clear = ground - s.y - 12, skim = !s.rest && !scrape && clear < 48 ? 1 - clear / 48 : 0;
      for (const k of s.clouds) {
        const sx = k.wx - s.x;
        if (!k.hit && Math.hypot(sx - dx, k.y - s.y) < k.r) { k.hit = true; s.wonder = Math.min(100, s.wonder + 9); for (let i = 0; i < 16; i++) { const a = rand(0, 6.28); s.parts.push({ x: dx, y: s.y, vx: Math.cos(a) * rand(40, 120) - s.spd * .3, vy: Math.sin(a) * rand(40, 120), life: .7, max: .7, col: '#ffffff' }); } }
      }
      if (skim > .2 && Math.random() < skim * .6) s.parts.push({ x: dx - 10, y: ground - 4, vx: -s.spd * .5, vy: rand(-60, -20), life: .5, max: .5, col: '#e9edf5' });
      if (th && !s.rest && Math.random() < .5) s.parts.push({ x: dx + rand(-14, 14), y: s.y + 10, vx: -s.spd * .2, vy: -80, life: .5, max: .5, col: '#ffd47a' });
      const target = landed ? 3 : s.rest ? 10 : clamp(22 + (s.spd - 140) * .24 + skim * 40 + (th ? 22 : 0) - (scrape ? 20 : 0), 0, 100);
      s.wonder = lerp(s.wonder, target, damp(s.rest ? 2 : .9, dt));
      for (const p of s.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
      s.parts = s.parts.filter(p => p.life > 0);
      s.msgT -= dt;
      this.c = c; this.skim = skim; this.th = th; this.landed = landed; this.ground = ground;
    },
    draw() {
      // pixel art: the whole scene is drawn on a 1/3-size canvas in whole pixels, then scaled up with no smoothing.
      // At this size the Kytara sprites are drawn 1:1, so trees and dragon share the background's pixel grid.
      const s = this.s, W = this.W, H = this.H, t = this.t, P = 3, w = Math.ceil(W / P), h = Math.ceil(H / P), dx = Math.round(FREE.dx / P);
      if (!this.lo) { this.lo = document.createElement('canvas'); this.lo.width = w; this.lo.height = h; }
      const g = this.lo.getContext('2d'), px = (x, y, c, ww = 1, hh = 1) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), ww, hh); };
      g.imageSmoothingEnabled = false; g.globalAlpha = 1; g.clearRect(0, 0, w, h);
      // sky in bands, with a checker dither where two bands meet
      const SKY = ['#2b3f74', '#3a4a82', '#56558a', '#7a5f8c', '#a16b85', '#c97c78', '#e7956b', '#f1b27c', '#f8cc95', '#fbd9a6'];
      const band = Math.ceil(h * .8 / SKY.length);
      for (let y = 0; y < h; y++) {
        const i = Math.min(SKY.length - 1, Math.floor(y / band)), j = Math.min(SKY.length - 1, i + 1), edge = y % band >= band - 2;
        if (!edge) px(0, y, SKY[i], w, 1); else for (let x = 0; x < w; x++) px(x, y, (x + y) % 2 ? SKY[i] : SKY[j]);
      }
      // sun
      const sunX = 100, sunY = 68, sunR = 11;
      for (let y = -sunR; y <= sunR; y++) { const hw = Math.round(Math.sqrt(sunR * sunR - y * y)); px(sunX - hw, sunY + y, '#ffecbe', hw * 2 + 1, 1); }
      // mountain layers: one column per pixel, light rim, snow on the high peaks
      const layer = (fn, par, col, rim, snowY) => {
        for (let x = 0; x < w; x++) {
          const y = Math.round(fn(s.x * par + x * P) / P);
          px(x, y, col, 1, h - y); px(x, y, rim);
          if (y * P < snowY) px(x, y, '#f4f6ff', 1, Math.max(1, Math.round((snowY - y * P) / P / 3)));
        }
      };
      // a row of tree sprites standing on a layer; mid-layer trees are tinted into the haze
      const trees = (fn, par, step, seed, minY, tint) => {
        const off = s.x * par;
        for (let wx = Math.floor(off / step) * step; wx < off + W + step; wx += step) {
          const r = Math.abs(Math.sin(wx * seed) * 43758.5) % 1; if (r < .35) continue;
          const y = fn(wx); if (y < minY) continue;
          spr(g, r > .8 ? 'tree' : 'taiga', Math.round((wx - off) / P), Math.round(y / P) - 8, 1, tint ? { tint, tintA: .55 } : {});
        }
      };
      layer(farY, .2, '#8d93c4', '#a9aed6', 200);
      layer(midY, .5, '#5a5f99', '#7479b0', 215);
      trees(midY, .5, 33, 7.17, 205, '#5a5f99');
      // thermals: a soft column of light with rising motes
      for (const k of s.therm) {
        const sx = Math.round((k.wx - s.x) / P), hw = Math.round(k.w / P / 2);
        g.globalAlpha = .18; px(sx - hw, 0, '#ffc85a', hw * 2, h); g.globalAlpha = .14; px(sx - Math.round(hw / 2), 0, '#ffe2a0', hw, h); g.globalAlpha = 1;
        for (let i = 0; i < 7; i++) px(sx - 4 + ((i * 5) % 8), h - ((t * 30 + i * 22) % h), '#ffe6a0', 1, 2);
      }
      layer(nearY, 1, '#2c3360', '#454d85', 235);
      trees(nearY, 1, 15, 12.9898, 215);
      // clouds: stacked pixel discs, a darker underside
      for (const k of s.clouds) {
        const cx = Math.round((k.wx - s.x) / P), cy = Math.round(k.y / P), r = k.r / P, a = k.hit ? .4 : 1;
        g.globalAlpha = a;
        for (const [ox, oy, rr] of [[0, 0, .6], [-.55, 2, .45], [.55, 2, .5]]) {
          const R = Math.max(2, Math.round(r * rr));
          for (let y = -R; y <= R; y++) { const hw = Math.round(Math.sqrt(R * R - y * y)); px(cx + Math.round(ox * r) - hw, cy + oy + y, y > R / 3 ? '#d9d9ea' : '#ffffff', hw * 2 + 1, 1); }
        }
        g.globalAlpha = 1;
      }
      // speed streaks: pixel dashes trailing back along the flight path
      const sp = clamp((s.spd - 150) / 260), dy = s.y / P - 5;
      if (!this.landed) {
        const fa = Math.atan2(s.vy, s.spd), bx = -Math.cos(fa), by = -Math.sin(fa), qx = -by, qy = bx;
        for (let i = 0; i < 3 + sp * 6; i++) {
          const off = ((i * 11) % 24 - 12) / P, ph = ((i * 37 + t * (220 + sp * 380)) % 60) / 60, start = (16 + ph * 50) / P, len = (10 + sp * 40) / P;
          g.globalAlpha = (.2 + sp * .6) * (1 - ph);
          for (let k = 0; k < len; k++) px(dx - 2 + bx * (start + k) + qx * off, dy + by * (start + k) + qy * off, '#ffffff');
        }
        g.globalAlpha = 1;
      }
      for (const p of s.parts) { g.globalAlpha = p.life / p.max; px(p.x / P, p.y / P, p.col); } g.globalAlpha = 1;
      // dragon, 1:1 on the pixel grid, pitched in steps with its climb or dive
      const rot = this.landed ? 0 : Math.round(clamp(Math.atan2(s.vy, s.spd) * .9, -.6, .7) / .15) * .15;
      const flap = this.landed ? 0 : Math.round(Math.sin(t * 6) * .6);
      spr(g, 'dragon', dx, Math.round(dy) + flap, 1, { rot });
      // scale it up
      const G = this.g; G.imageSmoothingEnabled = false; G.drawImage(this.lo, 0, 0, w * P, h * P); G.imageSmoothingEnabled = true;
      const g2 = G;
      // HUD (crisp, on top)
      { const g = g2;
      // HUD
      label(g, `${Math.round(s.spd)} km/h`, 12, 18, '#ffe7b0');
      label(g, `${(s.x / 1000).toFixed(1)} km flown`, 12, 36, '#ffffffcc', 'left', '600 12px Jost, sans-serif');
      if (this.anti) {
        g.fillStyle = 'rgba(15,20,45,.55)'; g.beginPath(); g.roundRect(12, 48, 120, 12, 6); g.fill();
        g.fillStyle = s.stam < 25 ? '#ff6b5e' : '#7fe0a0'; g.beginPath(); g.roundRect(14, 50, 116 * s.stam / 100, 8, 4); g.fill();
        label(g, 'STAMINA', 138, 54, '#fff', 'left', '700 10px Montserrat, sans-serif');
      }
      if (s.msgT > 0) label(g, s.msg, W / 2, 84, '#ffd2c8', 'center', '700 15px Montserrat, sans-serif');
      }
      badge(this, this.c);
    },
    text() {
      const s = this.s;
      if (this.anti) return s.rest ? '<b>Grounded.</b> Stamina is a fine mechanic in a survival game, but here it takes the sky away. A player who came to fly spends this time walking.' : 'Stamina is draining. Every flight now ends in a forced landing, and the meter drops each time you touch down.';
      if (this.th) return '<b>Thermal!</b> Free lift and a burst of speed. Nothing to fight, just air that feels good to ride.';
      if (this.skim > .4) return '<b>Skimming the ridge.</b> Near misses feel fast. The danger here is the mountain, not an enemy.';
      if (s.spd > 300) return '<b>Diving.</b> Height turns into speed. Pull up and you spend the speed to climb again.';
      return 'Flying is the whole game, so it has to feel good: momentum, lift, and things in the sky worth chasing.';
    },
  });

  /* =====================================================================
     2. POWER: destroy entire armies. Formations march in; breath fire burns them.
     ===================================================================== */
  const POW = { spd: 175, range: 125, cone: .42, dps: 3.6, hp: 1, spongeHp: 10, arrowDmg: 4, regen: 4 };
  const power = setup('power', 400, 440, {
    reset() {
      this.s = { d: { x: 120, y: 220, vx: 0, vy: 0, face: 0 }, hp: 100, sol: [], dead: [], arrows: [], fl: [], scorch: [], kills: [], total: 0, escaped: 0, armies: 0, spawnT: .5, might: 0, shake: 0 };
      this.tufts = Array.from({ length: 90 }, () => [rand(0, 400), rand(0, 440), rand(.6, 1.2)]);
    },
    onAnti() { for (const k of this.s.sol) { k.max = this.anti ? POW.spongeHp : POW.hp; k.hp = Math.min(k.hp * k.max, k.max); } },
    spawnArmy() {
      const s = this.s, rows = 3 + (s.armies % 2), cols = 4 + (s.armies % 3), y0 = rand(70, this.H - 70 - rows * 22), mx = this.anti ? POW.spongeHp : POW.hp;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) s.sol.push({ x: this.W + 20 + c * 20, y: y0 + r * 22, hp: mx, max: mx, archer: r === rows - 1 && c % 2 === 0, cool: rand(1, 3), burn: 0 });
      s.armies++;
    },
    update(dt) {
      const s = this.s, d = s.d, c = ctl(this, dt), t = this.t, W = this.W, H = this.H;
      // autopilot: get to the nearest soldier from the side it is facing, then breathe
      let near = null, nd = 1e9; for (const k of s.sol) { const q = Math.hypot(k.x - d.x, k.y - d.y); if (q < nd && k.x < W - 90) { nd = q; near = k; } }
      const auto = near ? { x: clamp(near.x - 75, 30, W - 30), y: near.y + Math.sin(t) * 20 } : { x: W * .6, y: H / 2 };
      steer(d, c, auto, dt, POW.spd, W, H);
      if (c.mode === 'auto' && near && nd < 150) d.face = d.face + angDiff(Math.atan2(near.y - d.y, near.x - d.x), d.face) * damp(6, dt);
      const act = c.mode === 'auto' ? !!near && nd < 140 : c.act;
      // breath: a cone of fire along the facing
      if (act) {
        // mouth: right edge of the sprite's head, mirrored when the sprite faces left (see drawDragon)
        const dir = Math.cos(d.face) < 0 ? -1 : 1, mx = d.x + dir * 26, my = d.y - 16 - 14 + Math.sin(this.t * 7) * 2;
        for (let i = 0; i < 5; i++) { const a = d.face + rand(-POW.cone, POW.cone) * .8, v = rand(220, 300); s.fl.push({ x: mx, y: my, vx: Math.cos(a) * v + d.vx * .5, vy: Math.sin(a) * v + d.vy * .5, life: rand(.32, .45), max: .45 }); }
        for (const k of s.sol) {
          const ex = k.x - d.x, ey = k.y - d.y, dist = Math.hypot(ex, ey);
          if (dist < POW.range && Math.abs(angDiff(Math.atan2(ey, ex), d.face)) < POW.cone) { k.hp -= POW.dps * dt; k.burn = .2; }
        }
      }
      // soldiers march, archers shoot
      for (const k of s.sol) {
        k.x -= (this.anti ? 18 : 24) * dt; k.burn -= dt;
        if (k.archer) { k.cool -= dt; const q = Math.hypot(d.x - k.x, d.y - k.y); if (k.cool <= 0 && q < 230) { k.cool = rand(2, 3); const a = Math.atan2(d.y - 16 - k.y, d.x - k.x); s.arrows.push({ x: k.x, y: k.y, vx: Math.cos(a) * 230, vy: Math.sin(a) * 230, life: 1.4 }); } }
        if (k.hp <= 0) { k.gone = true; s.dead.push({ x: k.x, y: k.y, t: 0 }); s.scorch.push({ x: k.x, y: k.y + 4, r: rand(9, 14), t: 0 }); s.kills.push(t); s.total++; s.shake = Math.min(6, s.shake + 1.5); }
        else if (k.x < -14) { k.gone = true; s.escaped++; }
      }
      s.sol = s.sol.filter(k => !k.gone);
      for (const a of s.arrows) { a.x += a.vx * dt; a.y += a.vy * dt; a.life -= dt; if (Math.hypot(a.x - d.x, a.y - (d.y - 16)) < 16) { a.life = 0; s.hp = Math.max(5, s.hp - POW.arrowDmg); } }
      s.arrows = s.arrows.filter(a => a.life > 0);
      s.hp = Math.min(100, s.hp + POW.regen * dt);
      for (const p of s.fl) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 2 * dt; p.vy *= 1 - 2 * dt; p.life -= dt; }
      s.fl = s.fl.filter(p => p.life > 0);
      for (const k of s.dead) k.t += dt; s.dead = s.dead.filter(k => k.t < 7);
      for (const k of s.scorch) k.t += dt; s.scorch = s.scorch.filter(k => k.t < 14);
      s.kills = s.kills.filter(k => t - k < 3);
      s.spawnT -= dt; if (s.spawnT <= 0 && s.sol.length < (this.anti ? 60 : 14)) { this.spawnArmy(); s.spawnT = this.anti ? 4 : 3.2; }
      s.shake = Math.max(0, s.shake - 20 * dt);
      // might: soldiers falling per second, the feeling of being unstoppable
      const target = clamp(s.kills.length / 3 * 17 + (act ? 6 : 0), 0, 100);
      s.might = lerp(s.might, target, damp(1.5, dt));
      this.c = c; this.act = act;
    },
    draw() {
      const g = this.g, s = this.s, d = s.d, W = this.W, H = this.H, t = this.t;
      g.save(); if (s.shake) g.translate(rand(-s.shake, s.shake), rand(-s.shake, s.shake));
      g.fillStyle = '#93ab62'; g.fillRect(-10, -10, W + 20, H + 20);
      g.fillStyle = '#b8a477'; g.fillRect(-10, H / 2 - 26, W + 20, 52);
      g.fillStyle = '#7f9752'; for (const [x, y, k] of this.tufts) g.fillRect(x, y, 3 * k, 2 * k);
      for (const k of s.scorch) { g.fillStyle = `rgba(40,25,15,${.45 * (1 - k.t / 14)})`; g.beginPath(); g.ellipse(k.x, k.y, k.r, k.r * .55, 0, 0, 7); g.fill(); }
      for (const k of s.dead) spr(g, 'corpse_hero', k.x, k.y, 2, { alpha: clamp(1.5 - k.t / 5), tint: '#2a1a10', tintA: .5 });
      for (const k of s.sol) {
        shadow(g, k.x, k.y + 10, 7, .25);
        spr(g, 'hero', k.x, k.y + Math.abs(Math.sin(t * 8 + k.y)) * -2, 1.6, { tint: k.burn > 0 ? '#ff7a1a' : k.archer ? '#c0392b' : null, tintA: k.burn > 0 ? .7 : .45 });
        if (k.max > 1 && k.hp < k.max) { g.fillStyle = '#3b1d14'; g.fillRect(k.x - 9, k.y - 20, 18, 3); g.fillStyle = '#ff9a3c'; g.fillRect(k.x - 9, k.y - 20, 18 * k.hp / k.max, 3); }
      }
      g.strokeStyle = '#3b2a1a'; g.lineWidth = 1.5; for (const a of s.arrows) { const l = Math.hypot(a.vx, a.vy); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(a.x - a.vx / l * 9, a.y - a.vy / l * 9); g.stroke(); }
      drawDragon(g, d, t, 3.2);
      g.globalCompositeOperation = 'lighter';
      for (const p of s.fl) { const k = p.life / p.max; g.fillStyle = `rgba(255,${Math.round(120 + 120 * k)},${Math.round(40 * k)},${.55 * k + .1})`; g.beginPath(); g.arc(p.x, p.y, 4 + (1 - k) * 9, 0, 7); g.fill(); }
      g.globalCompositeOperation = 'source-over';
      g.restore();
      label(g, `${s.total} soldiers burned`, 12, 18, '#ffe7b0');
      label(g, `${s.armies} armies · ${s.escaped} got away`, 12, 36, '#ffffffcc', 'left', '600 12px Jost, sans-serif');
      g.fillStyle = 'rgba(15,20,45,.55)'; g.beginPath(); g.roundRect(12, 46, 100, 10, 5); g.fill(); g.fillStyle = '#ff6b5e'; g.beginPath(); g.roundRect(13, 47, 98 * s.hp / 100, 8, 4); g.fill();
      badge(this, this.c);
    },
    text() {
      const s = this.s;
      if (this.anti) return s.sol.length > 30 ? '<b>The armies are piling up.</b> Each soldier now soaks up seconds of fire. You are still winning, but it no longer feels like you could destroy an army.' : 'Ten times the health means ten times the breath per soldier. Watch the might meter as formations stop melting.';
      if (s.kills.length >= 8) return '<b>A whole formation, gone in one pass.</b> This is the fantasy: enemies that exist to be overwhelmed.';
      if (this.act) return 'Fire burns everything in the cone. Soldiers die fast so your power shows up on screen.';
      return 'Combat carries this game, so enemies come in big, readable groups and fall quickly. Archers sting just enough to keep you moving.';
    },
  });

  /* =====================================================================
     3. TREASURE: collect different treasures from different places, carry them home, guard the collection.
     ===================================================================== */
  // eight kinds of treasure, each found in one place; gold is what each sells for with the anti-mechanic on
  const KINDS = {
    crown: { name: 'Crown', site: 'castle', gold: 60 }, goblet: { name: 'Goblet', site: 'castle', gold: 30 },
    ruby: { name: 'Ruby', site: 'mine', gold: 40 }, sapphire: { name: 'Sapphire', site: 'mine', gold: 40 }, emerald: { name: 'Emerald', site: 'mine', gold: 40 },
    pearl: { name: 'Pearl', site: 'lake', gold: 35 }, egg: { name: 'Golden egg', site: 'nest', gold: 50 }, sword: { name: 'Old sword', site: 'ruins', gold: 45 },
  };
  const KIND_IDS = Object.keys(KINDS);
  const TR = { lair: { x: 72, y: 330 }, castle: [262, 40, 120, 116], carryMax: 3, spd: 190, slow: .12, thiefSpd: 42, fleeSpd: 105, steal: 1.6, respawn: 4,
    sites: { castle: { x: 322, y: 100, label: 'CASTLE' }, mine: { x: 336, y: 360, label: 'MINE' }, lake: { x: 74, y: 100, label: 'LAKE' }, nest: { x: 196, y: 214, label: 'NEST' }, ruins: { x: 214, y: 400, label: 'RUINS' } } };
  // spots around the lair where each kind is displayed
  const SHELF = KIND_IDS.map((k, i) => ({ k, x: TR.lair.x - 38 + (i % 4) * 26, y: TR.lair.y + 40 + Math.floor(i / 4) * 26 }));
  function drawItem(g, k, x, y, s = 1, ghost = false) {
    g.save(); g.translate(x, y); g.scale(s, s);
    const gold = ghost ? 'rgba(60,45,20,.25)' : '#f2c230', dark = ghost ? 'rgba(60,45,20,.25)' : '#a87512';
    const gem = c => { g.fillStyle = ghost ? 'rgba(60,45,20,.25)' : c; g.beginPath(); g.moveTo(0, -6); g.lineTo(5, -1); g.lineTo(0, 6); g.lineTo(-5, -1); g.closePath(); g.fill(); if (!ghost) { g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(-2, -3, 2, 2); } };
    if (k === 'crown') { g.fillStyle = gold; g.beginPath(); g.moveTo(-7, 5); g.lineTo(-7, -3); g.lineTo(-3.5, 1); g.lineTo(0, -6); g.lineTo(3.5, 1); g.lineTo(7, -3); g.lineTo(7, 5); g.closePath(); g.fill(); if (!ghost) { g.fillStyle = '#d23a3a'; g.fillRect(-1, 1, 2, 2); } }
    else if (k === 'goblet') { g.fillStyle = gold; g.beginPath(); g.moveTo(-5, -6); g.lineTo(5, -6); g.quadraticCurveTo(5, 1, 0, 1); g.quadraticCurveTo(-5, 1, -5, -6); g.fill(); g.fillRect(-1, 1, 2, 4); g.fillStyle = dark; g.fillRect(-4, 5, 8, 2); }
    else if (k === 'ruby') gem('#e0344a');
    else if (k === 'sapphire') gem('#3a6fe0');
    else if (k === 'emerald') gem('#2fb36a');
    else if (k === 'pearl') { g.fillStyle = ghost ? 'rgba(60,45,20,.25)' : '#f4f1ea'; g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill(); if (!ghost) { g.strokeStyle = '#b9b2a2'; g.lineWidth = 1; g.stroke(); g.fillStyle = '#fff'; g.fillRect(-2, -3, 2, 2); } }
    else if (k === 'egg') { g.fillStyle = gold; g.beginPath(); g.ellipse(0, 0, 4.5, 6, 0, 0, 7); g.fill(); if (!ghost) { g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(-2, -3, 1.5, 3); } }
    else if (k === 'sword') { g.rotate(-.7); g.fillStyle = ghost ? 'rgba(60,45,20,.25)' : '#cfd6e0'; g.fillRect(-1.2, -8, 2.4, 10); g.fillStyle = dark; g.fillRect(-4, 2, 8, 2); g.fillStyle = gold; g.fillRect(-1, 4, 2, 4); }
    g.restore();
  }
  const treasure = setup('treasure', 400, 440, {
    reset() {
      const sites = {}; for (const id in TR.sites) sites[id] = { ...TR.sites[id], item: null, t: rand(0, 1.5) };
      this.s = { d: { x: 120, y: 300, vx: 0, vy: 0, face: 0 }, carry: [], hoard: { crown: 1 }, gold: 0, sites, loose: [], thieves: [], fly: [], arrows: [], roar: null, grabT: 0, thiefT: 6, archT: 1.5, stolen: 0, pride: 20, wasDown: false, msg: '', msgT: 0 };
      this.tufts = Array.from({ length: 70 }, () => [rand(0, 400), rand(0, 440)]);
    },
    onAnti() { const s = this.s; if (this.anti) { for (const k in s.hoard) s.gold += KINDS[k].gold * s.hoard[k]; s.hoard = {}; } },
    count() { return Object.values(this.s.hoard).reduce((a, b) => a + b, 0); },
    distinct() { return Object.values(this.s.hoard).filter(n => n > 0).length; },
    stash(k) {
      const s = this.s;
      if (this.anti) { s.gold += KINDS[k].gold; return; }
      const fresh = !s.hoard[k]; s.hoard[k] = (s.hoard[k] || 0) + 1;
      if (fresh) { s.msg = this.distinct() === KIND_IDS.length ? 'Collection complete!' : `New: ${KINDS[k].name}! (${this.distinct()}/${KIND_IDS.length})`; s.msgT = 2.2; }
    },
    update(dt) {
      const s = this.s, d = s.d, c = ctl(this, dt), W = this.W, H = this.H, L = TR.lair;
      for (const id in s.sites) { const st = s.sites[id]; if (!st.item) { st.t -= dt; if (st.t <= 0) { const ks = KIND_IDS.filter(k => KINDS[k].site === id); st.item = ks[Math.floor(Math.random() * ks.length)]; } } }
      // autopilot: guard the lair first, else go for the treasure the collection lacks most
      const robber = s.thieves.find(k => k.state !== 'flee' && Math.hypot(k.x - L.x, k.y - L.y) < 150);
      let auto = L, autoAct = false, autoSite = null;
      if (robber) { auto = robber; autoAct = Math.hypot(robber.x - d.x, robber.y - d.y) < 110; }
      else if (s.carry.length < TR.carryMax) {
        let best = 1e9;
        for (const id in s.sites) { const st = s.sites[id]; if (!st.item) continue; const score = Math.hypot(st.x - d.x, st.y - d.y) + (this.anti ? 0 : (s.hoard[st.item] || 0) * 160 + s.carry.filter(k => k === st.item).length * 300); if (score < best) { best = score; autoSite = st; } }
        if (autoSite && (s.carry.length === 0 || best < 380)) { auto = autoSite; autoAct = Math.hypot(autoSite.x - d.x, autoSite.y - d.y) < 26; }
      }
      steer(d, c, auto, dt, TR.spd * (1 - TR.slow * s.carry.length), W, H);
      const act = c.mode === 'auto' ? autoAct : c.act;
      let nearSite = null; for (const id in s.sites) { const st = s.sites[id]; if (Math.hypot(st.x - d.x, st.y - d.y) < 36) nearSite = st; }
      // grab the treasure at a site
      s.grabT -= dt;
      if (act && nearSite && nearSite.item && s.carry.length < TR.carryMax && s.grabT <= 0) { s.carry.push(nearSite.item); nearSite.item = null; nearSite.t = TR.respawn; s.grabT = .3; }
      if (act && !s.wasDown && !nearSite) s.roar = { x: d.x, y: d.y - 14, r: 10 };
      s.wasDown = act;
      if (s.roar) { s.roar.r += 300 * dt; for (const k of s.thieves) if (Math.hypot(k.x - s.roar.x, k.y - s.roar.y) < s.roar.r) this.scare(k); if (s.roar.r > 150) s.roar = null; }
      // bring it home
      if (s.carry.length && Math.hypot(L.x - d.x, L.y - d.y) < 55) {
        s.carry.forEach((k, i) => { const spot = SHELF.find(p => p.k === k); s.fly.push({ k, x: d.x, y: d.y - 4, tx: this.anti ? L.x + rand(-16, 16) : spot.x, ty: this.anti ? L.y + 20 : spot.y, t: -i * .12 }); this.stash(k); });
        s.carry = [];
      }
      for (const f of s.fly) f.t += dt * 2.2; s.fly = s.fly.filter(f => f.t < 1);
      for (const k of s.loose) if (Math.hypot(k.x - d.x, k.y - d.y) < 26 && s.carry.length < TR.carryMax) { k.gone = true; s.carry.push(k.k); }
      s.loose = s.loose.filter(k => !k.gone);
      // castle archers: a hit knocks the last treasure loose
      const C = TR.castle; s.archT -= dt;
      if (s.archT <= 0 && Math.hypot(d.x - TR.sites.castle.x, d.y - TR.sites.castle.y) < 160) { s.archT = 1.6; for (const [ax, ay] of [[C[0], C[1]], [C[0], C[1] + C[3]]]) { const a = Math.atan2(d.y - 14 - ay, d.x - ax); s.arrows.push({ x: ax, y: ay, vx: Math.cos(a) * 210, vy: Math.sin(a) * 210, life: 1.2 }); } }
      for (const a of s.arrows) { a.x += a.vx * dt; a.y += a.vy * dt; a.life -= dt; if (Math.hypot(a.x - d.x, a.y - (d.y - 14)) < 15) { a.life = 0; if (s.carry.length) s.loose.push({ k: s.carry.pop(), x: d.x + rand(-14, 14), y: d.y + rand(8, 16) }); } }
      s.arrows = s.arrows.filter(a => a.life > 0);
      // thieves sneak in and take one piece of the collection
      s.thiefT -= dt;
      if (s.thiefT <= 0 && s.thieves.length < 2) { s.thiefT = rand(7, 10); const side = Math.random() < .5; s.thieves.push({ x: side ? rand(10, 160) : -12, y: side ? H + 12 : rand(220, 420), state: 'sneak', loot: null, stealT: TR.steal, ex: side ? 'down' : 'left' }); }
      for (const k of s.thieves) {
        const toL = Math.hypot(L.x - k.x, L.y - k.y);
        if (k.state !== 'flee' && Math.hypot(d.x - k.x, d.y - k.y) < 55) this.scare(k);
        if (k.state === 'sneak') { if (toL > 26) { k.x += (L.x - k.x) / toL * TR.thiefSpd * dt; k.y += (L.y - k.y) / toL * TR.thiefSpd * dt; } else k.state = 'steal'; }
        else if (k.state === 'steal') {
          k.stealT -= dt;
          if (k.stealT <= 0) {
            if (this.anti) { const take = Math.min(s.gold, 60); s.gold -= take; k.loot = take ? { gold: take } : null; }
            else { const have = KIND_IDS.filter(q => s.hoard[q]); if (have.length) { const q = have[Math.floor(Math.random() * have.length)]; s.hoard[q]--; if (!s.hoard[q]) delete s.hoard[q]; k.loot = { k: q }; } }
            k.state = 'run';
          }
        }
        else { const sp = k.state === 'flee' ? TR.fleeSpd : TR.thiefSpd * 1.3; if (k.ex === 'down') k.y += sp * dt; else k.x -= sp * dt; if (k.y > H + 20 || k.x < -20) { k.gone = true; if (k.loot) s.stolen++; } }
      }
      s.thieves = s.thieves.filter(k => !k.gone);
      // pride: how many different treasures you own and can see, minus thieves in the lair
      const inLair = s.thieves.filter(k => k.state === 'steal').length, n = this.distinct();
      const target = this.anti ? clamp(10 + Math.min(s.gold, 600) / 40 + s.carry.length * 2 - inLair * 6, 0, 100)
        : clamp(8 + n * 9 + Math.min(this.count(), 24) * .9 + s.carry.length * 3 - inLair * 16, 0, 100);
      s.pride = lerp(s.pride, target, damp(1.2, dt));
      s.msgT -= dt;
      this.c = c; this.inLair = inLair; this.nearSite = nearSite;
    },
    scare(k) {
      if (k.state === 'flee') return; const s = this.s;
      if (k.loot) { if (k.loot.gold) s.gold += k.loot.gold; else s.loose.push({ k: k.loot.k, x: k.x, y: k.y }); }
      k.loot = null; k.state = 'flee';
    },
    draw() {
      const g = this.g, s = this.s, d = s.d, W = this.W, H = this.H, t = this.t, L = TR.lair, [cx, cy, cw, ch] = TR.castle, S = s.sites;
      g.fillStyle = '#a3b46b'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#8fa159'; for (const [x, y] of this.tufts) g.fillRect(x, y, 3, 2);
      for (const [x, y] of [[170, 40], [30, 190], [380, 230], [140, 300], [380, 420], [26, 430]]) spr(g, 'tree', x, y, 2);
      // lake
      g.fillStyle = '#5b9fd0'; g.beginPath(); g.ellipse(S.lake.x, S.lake.y + 4, 56, 34, -.2, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1.5; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(S.lake.x - 20 + i * 18, S.lake.y + 18 - i * 9 + Math.sin(t * 2 + i) * 2, 6, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
      // castle
      g.fillStyle = '#c9c2b0'; g.fillRect(cx, cy, cw, ch);
      g.fillStyle = '#b4ab96'; g.fillRect(cx + 12, cy + 12, cw - 24, ch - 24);
      for (let x = cx; x <= cx + cw - 8; x += 15) { spr(g, 'wall', x + 8, cy + 2, .9); spr(g, 'wall', x + 8, cy + ch - 4, .9); }
      for (let y = cy + 15; y <= cy + ch - 15; y += 15) { spr(g, 'wall', cx + 4, y, .9); spr(g, 'wall', cx + cw - 4, y, .9); }
      g.fillStyle = '#8b5a2b'; g.fillRect(cx - 4, cy + ch - 42, 10, 26);
      // mine: a rock mound with a dark mouth
      g.fillStyle = '#8a7f72'; g.beginPath(); g.ellipse(S.mine.x + 8, S.mine.y + 6, 56, 40, 0, Math.PI, 0); g.fill(); g.fillRect(S.mine.x - 48, S.mine.y + 6, 112, 14);
      g.fillStyle = '#2b2520'; g.beginPath(); g.ellipse(S.mine.x, S.mine.y + 12, 18, 16, 0, Math.PI, 0); g.fill();
      // nest in a big tree
      spr(g, 'tree', S.nest.x, S.nest.y - 18, 3.6);
      g.fillStyle = '#7a5a2e'; g.beginPath(); g.ellipse(S.nest.x, S.nest.y + 4, 15, 7, 0, 0, 7); g.fill();
      // ruins: broken pillars
      g.fillStyle = '#d8d2c2'; for (const [x, h] of [[-26, 22], [-8, 12], [14, 26], [30, 9]]) { g.fillRect(S.ruins.x + x - 4, S.ruins.y + 8 - h, 8, h); }
      g.fillStyle = '#bdb6a5'; g.fillRect(S.ruins.x - 34, S.ruins.y + 8, 72, 5);
      // treasure waiting at each site
      for (const id in S) {
        const st = S[id];
        label(g, st.label, st.x, id === 'castle' ? TR.castle[1] + TR.castle[3] + 10 : st.y - (id === 'nest' ? 62 : 38), '#fff', 'center', '700 10px Montserrat, sans-serif');
        if (!st.item) continue;
        const glow = .4 + .3 * Math.sin(t * 4 + st.x);
        g.fillStyle = `rgba(255,236,150,${glow})`; g.beginPath(); g.arc(st.x, st.y, 13, 0, 7); g.fill();
        drawItem(g, st.item, st.x, st.y + Math.sin(t * 3 + st.y) * 1.5, 1.4);
        if (this.nearSite === st) { g.strokeStyle = 'rgba(255,215,90,.9)'; g.lineWidth = 2; g.setLineDash([4, 4]); g.beginPath(); g.arc(st.x, st.y, 24, 0, 7); g.stroke(); g.setLineDash([]); }
      }
      // lair and the collection around it
      g.fillStyle = 'rgba(40,30,20,.35)'; g.beginPath(); g.ellipse(L.x + 10, L.y + 22, 74, 38, 0, 0, 7); g.fill();
      spr(g, 'den', L.x, L.y - 4, 5.2);
      label(g, 'YOUR LAIR', L.x, L.y - 48, '#fff', 'center', '700 11px Montserrat, sans-serif');
      if (!this.anti) {
        for (const p of SHELF) {
          const n = s.hoard[p.k] || 0;
          g.fillStyle = n ? 'rgba(255,240,190,.55)' : 'rgba(60,45,20,.18)'; g.beginPath(); g.arc(p.x, p.y, 10, 0, 7); g.fill();
          drawItem(g, p.k, p.x, p.y, 1.4, !n);
          if (n > 1) label(g, '×' + n, p.x + 9, p.y + 8, '#fff', 'left', '700 9px Montserrat, sans-serif');
        }
      } else {
        this.coinPile(g, L.x, L.y + 24, Math.min(70, Math.floor(s.gold / 15)), 1.1);
        g.fillStyle = 'rgba(21,32,68,.88)'; g.beginPath(); g.roundRect(L.x - 44, L.y + 34, 88, 22, 6); g.fill(); label(g, `${s.gold} GOLD`, L.x, L.y + 45, '#ffd25a', 'center', '700 12px Montserrat, sans-serif');
      }
      for (const f of s.fly) { const k = clamp(f.t); if (f.t < 0) continue; const x = lerp(f.x, f.tx, k), y = lerp(f.y, f.ty, k) - Math.sin(k * Math.PI) * 30; if (this.anti && k > .5) this.coin(g, x, y); else drawItem(g, f.k, x, y, 1.3); }
      for (const k of s.loose) drawItem(g, k.k, k.x, k.y, 1.2);
      for (const k of s.thieves) {
        shadow(g, k.x, k.y + 9, 6);
        spr(g, 'hero', k.x, k.y + (k.state === 'steal' ? 0 : Math.abs(Math.sin(t * 10 + k.x)) * -2), 1.5, { tint: '#2a2440', tintA: .7, flip: k.state === 'sneak' ? L.x > k.x : k.ex === 'left' });
        if (k.loot) { if (k.loot.k) drawItem(g, k.loot.k, k.x, k.y - 18, 1.1); else this.coin(g, k.x, k.y - 16); }
        if (k.state === 'flee') label(g, '!', k.x, k.y - 22, '#ffd25a', 'center', '800 14px Montserrat, sans-serif');
      }
      g.strokeStyle = '#3b2a1a'; g.lineWidth = 1.5; for (const a of s.arrows) { const l = Math.hypot(a.vx, a.vy); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(a.x - a.vx / l * 9, a.y - a.vy / l * 9); g.stroke(); }
      if (s.roar) { g.strokeStyle = `rgba(255,240,200,${1 - s.roar.r / 150})`; g.lineWidth = 4; g.beginPath(); g.arc(s.roar.x, s.roar.y, s.roar.r, 0, 7); g.stroke(); }
      drawDragon(g, d, t, 3);
      s.carry.forEach((k, i) => drawItem(g, k, d.x - 9 + i * 9, d.y + 2, 1.1));
      label(g, this.anti ? `${s.gold} gold` : `Collection: ${this.distinct()}/${KIND_IDS.length} kinds`, 12, 18, '#ffe7b0');
      label(g, this.anti ? 'every treasure sells for gold' : `${this.count()} pieces · carrying ${s.carry.length}/${TR.carryMax} · ${s.stolen} stolen`, 12, 36, '#ffffffcc', 'left', '600 12px Jost, sans-serif');
      if (s.msgT > 0 && !this.anti) label(g, s.msg, W / 2, 62, '#ffe39a', 'center', '800 15px Montserrat, sans-serif');
      badge(this, this.c);
    },
    coin(g, x, y) { g.fillStyle = '#b8860b'; g.beginPath(); g.ellipse(x, y + 1, 4, 3, 0, 0, 7); g.fill(); g.fillStyle = '#ffd25a'; g.beginPath(); g.ellipse(x, y, 4, 3, 0, 0, 7); g.fill(); },
    coinPile(g, x, y, n, sc) {
      let i = 0;
      for (let row = 0; i < n && row < 14; row++) {
        const w = Math.min(14, 3 + Math.floor(Math.sqrt(n) * 1.3)) - Math.floor(row * .9);
        if (w <= 0) break;
        for (let c = 0; c < w && i < n; c++, i++) this.coin(g, x + (c - (w - 1) / 2) * 6 * sc + (row % 2) * 2, y - row * 3.4 * sc);
      }
    },
    text() {
      const s = this.s, n = this.distinct();
      if (this.anti) return '<b>Every treasure sells for gold.</b> The crown, the egg and the sword all become the same coins. The pile grows, but there is nothing left to collect, compare or show off.';
      if (this.inLair) return '<b>A thief is in your lair!</b> They will grab one piece of your collection. Swoop over them or roar, then pick up what they drop.';
      if (n === KIND_IDS.length) return '<b>The full set.</b> Every kind of treasure, on display in your lair. Now the collector hunts doubles and guards what they have.';
      if (s.msgT > 0) return `<b>${s.msg}</b> Each new kind fills an empty spot around the lair. The empty outlines show what is still out there.`;
      if (s.carry.length >= TR.carryMax) return '<b>Claws full.</b> Treasure is heavy, so the flight home is slower. That makes the haul feel like something.';
      return 'Different treasures live in different places: crowns in the castle, gems in the mine, a pearl in the lake. Variety turns a pile into a collection.';
    },
  });

  /* =====================================================================
     4. BOSS: the orc's pet dragon and the player's camera.
     ===================================================================== */
  const BO = { W: 980, H: 360, ground: 300, cam: { x: 140, y: 268 }, pitch: 14 * Math.PI / 180, vfov: 62 * Math.PI / 180, loop: 30, pre: 8, land: [21, 25.5],
    inset: { x: 640, y: 26, w: 320, h: 230 } };
  const bossEl = $('#boss'), bcv = $('canvas', bossEl), bg = bcv.getContext('2d'), bdpr = Math.min(2, devicePixelRatio || 1);
  bcv.width = BO.W * bdpr; bcv.height = BO.H * bdpr;
  const boss = { mode: 'hover', t: 0, vis: 0, fight: 0, pos: { x: 500, y: 120 }, cone: true, fire: [] };
  bossEl.querySelectorAll('.seg .btn').forEach(b => b.onclick = () => { boss.mode = b.dataset.m; bossEl.querySelectorAll('.seg .btn').forEach(x => x.classList.toggle('on', x === b)); boss.t = 0; boss.vis = 0; boss.fight = 0; });
  $('.restart', bossEl).onclick = () => { boss.t = 0; boss.vis = 0; boss.fight = 0; };
  $('.cone', bossEl).onchange = e => (boss.cone = e.target.checked);
  const bossMeterBar = $('.meter .bar i', bossEl), bossMeterOut = $('.meter output', bossEl), bossOut = $('.out', bossEl);
  function bossTarget(t) {
    if (t < BO.pre) { const w = t * .7; return { x: 470 + 190 * Math.cos(w), y: 120 + 45 * Math.sin(w * 2), phase: 'pre' }; }
    const f = t - BO.pre;
    if (t > BO.land[0] && t < BO.land[1]) return { x: boss.mode === 'hover' ? 260 : 430, y: BO.ground - 36, phase: 'land' };
    if (boss.mode === 'hover') return { x: 200 + 26 * Math.sin(f * .9), y: 78 + 10 * Math.sin(f * 1.7), phase: 'fight' };
    const k = f * .55; return { x: 420 + 170 * Math.sin(k), y: 130 + 55 * Math.sin(k * 2) + (Math.sin(k) > .8 ? 40 : 0), phase: 'fight' };
  }
  const camAngle = (x, y) => Math.atan2(BO.cam.y - y, x - BO.cam.x);
  const onScreen = (x, y) => Math.abs(camAngle(x, y) - BO.pitch) < BO.vfov / 2 && x > BO.cam.x + 10;
  function bossUpdate(dt) {
    boss.t += dt; if (boss.t > BO.loop) { boss.t = 0; boss.vis = 0; boss.fight = 0; }
    const tg = bossTarget(boss.t), p = boss.pos;
    p.x = lerp(p.x, tg.x, damp(tg.phase === 'land' ? 2.2 : 1.6, dt)); p.y = lerp(p.y, tg.y, damp(tg.phase === 'land' ? 2.2 : 1.6, dt));
    boss.phase = tg.phase; boss.face = Math.sign(tg.x - p.x) || boss.face || -1;
    const seen = onScreen(p.x, p.y);
    if (tg.phase !== 'pre') { boss.fight += dt; if (seen) boss.vis += dt; }
    boss.seen = seen;
    if (tg.phase === 'fight' && Math.random() < dt * 1.4) for (let i = 0; i < 14; i++) boss.fire.push({ x: p.x + boss.face * 40, y: p.y - 22, vx: rand(-40, 40) + (190 - p.x) * .35, vy: rand(140, 220), life: rand(.6, 1), max: 1 });
    for (const f of boss.fire) { f.x += f.vx * dt; f.y += f.vy * dt; f.life -= dt; if (f.y > BO.ground) f.life = 0; }
    boss.fire = boss.fire.filter(f => f.life > 0);
  }
  function bossDraw() {
    const g = bg, W = BO.W, H = BO.H, p = boss.pos, t = boss.t, I = BO.inset, cam = BO.cam;
    g.setTransform(bdpr, 0, 0, bdpr, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#273764'); sky.addColorStop(1, '#6d6a8f'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = '#3e3a52'; g.beginPath(); g.moveTo(0, BO.ground); for (let x = 0; x <= 620; x += 20) g.lineTo(x, BO.ground - 40 - 30 * Math.abs(Math.sin(x * .013))); g.lineTo(620, BO.ground); g.fill();
    g.fillStyle = '#4b4334'; g.fillRect(0, BO.ground, 620, H - BO.ground);
    // camera view wedge
    if (boss.cone) {
      g.fillStyle = 'rgba(255,214,120,.14)'; g.strokeStyle = 'rgba(255,214,120,.55)'; g.lineWidth = 1.5;
      const a0 = BO.pitch - BO.vfov / 2, a1 = BO.pitch + BO.vfov / 2, R = 900;
      g.beginPath(); g.moveTo(cam.x, cam.y); g.lineTo(cam.x + Math.cos(a0) * R, cam.y - Math.sin(a0) * R); g.lineTo(cam.x + Math.cos(a1) * R, cam.y - Math.sin(a1) * R); g.closePath(); g.save(); g.beginPath(); g.rect(0, 0, 620, H); g.clip(); g.beginPath(); g.moveTo(cam.x, cam.y); g.lineTo(cam.x + Math.cos(a0) * R, cam.y - Math.sin(a0) * R); g.lineTo(cam.x + Math.cos(a1) * R, cam.y - Math.sin(a1) * R); g.closePath(); g.fill(); g.stroke(); g.restore();
      label(g, 'what the camera sees', 330, 232, 'rgba(255,224,150,.9)', 'left', '600 12px Jost, sans-serif');
    }
    // party and orc
    for (const [i, x] of [100, 140, 175, 210].entries()) { shadow(g, x, BO.ground + 2, 9); spr(g, 'hero', x, BO.ground - 16 + Math.sin(t * 5 + i) * 1, 2.2, { flip: true }); }
    spr(g, 'hero', 520, BO.ground - 34, 4.2, { tint: '#3f7a2a', tintA: .62 });
    label(g, 'ORC', 520, BO.ground + 22, '#c7f0a8', 'center', '700 11px Montserrat, sans-serif');
    label(g, 'PLAYERS', 155, BO.ground + 22, '#fff', 'center', '700 11px Montserrat, sans-serif');
    // breath
    g.globalCompositeOperation = 'lighter';
    for (const f of boss.fire) { const k = f.life / f.max; g.fillStyle = `rgba(255,${Math.round(110 + 120 * k)},40,${.5 * k})`; g.beginPath(); g.arc(f.x, f.y, 4 + (1 - k) * 8, 0, 7); g.fill(); }
    g.globalCompositeOperation = 'source-over';
    // dragon in the world
    if (boss.phase === 'land') shadow(g, p.x, BO.ground + 2, 40, .35);
    spr(g, 'dragon', p.x, p.y + (boss.phase === 'land' ? 0 : Math.sin(t * 5) * 3), 5.2, { flip: boss.face < 0 });
    if (!boss.seen && boss.phase !== 'pre') label(g, 'off camera', p.x, p.y + 66, '#ff9a8a', 'center', '700 12px Montserrat, sans-serif');
    // phase banner
    const ph = boss.phase === 'pre' ? 'BEFORE THE FIGHT: the dragon circles the arena' : boss.phase === 'land' ? 'FIGHT: the dragon lands' : boss.mode === 'hover' ? 'FIGHT: the dragon hovers right above the party' : 'FIGHT: strafing runs in front of the party';
    label(g, ph, 16, 22, '#ffe7b0', 'left', '700 14px Montserrat, sans-serif');
    // player's screen
    g.fillStyle = '#0f1530'; g.beginPath(); g.roundRect(I.x - 6, I.y - 6, I.w + 12, I.h + 40, 12); g.fill();
    g.save(); g.beginPath(); g.rect(I.x, I.y, I.w, I.h); g.clip();
    const proj = a => I.y + I.h / 2 - (a - BO.pitch) / (BO.vfov / 2) * I.h / 2;
    const hz = proj(0);
    const s2 = g.createLinearGradient(0, I.y, 0, hz); s2.addColorStop(0, '#273764'); s2.addColorStop(1, '#6d6a8f'); g.fillStyle = s2; g.fillRect(I.x, I.y, I.w, hz - I.y);
    g.fillStyle = '#3e3a52'; g.beginPath(); g.moveTo(I.x, hz); for (let x = 0; x <= I.w; x += 16) g.lineTo(I.x + x, hz - 10 - 8 * Math.abs(Math.sin(x * .05))); g.lineTo(I.x + I.w, hz); g.fill();
    g.fillStyle = '#4b4334'; g.fillRect(I.x, hz, I.w, I.y + I.h - hz);
    // orc on screen
    const od = 520 - cam.x, oa = camAngle(520, BO.ground - 34);
    spr(g, 'hero', I.x + I.w * .62, proj(oa), 4.2 * 260 / od, { tint: '#3f7a2a', tintA: .62 });
    // allies' backs in the foreground
    spr(g, 'hero', I.x + 52, I.y + I.h - 22, 5, { flip: true, alpha: .9 }); spr(g, 'hero', I.x + I.w - 40, I.y + I.h - 16, 5.5, { alpha: .9 });
    if (boss.seen) {
      const dd = Math.hypot(p.x - cam.x, p.y - cam.y), sx = I.x + I.w * clamp(.25 + (p.x - 300) / 500, .12, .88);
      spr(g, 'dragon', sx, proj(camAngle(p.x, p.y)), clamp(5.2 * 230 / dd, 2, 9), { flip: boss.face < 0 });
    }
    g.restore();
    if (!boss.seen) {
      const up = camAngle(p.x, p.y) > BO.pitch || p.x <= cam.x;
      g.fillStyle = 'rgba(255,120,100,.95)'; const ax = I.x + I.w / 2, ay = up ? I.y + 14 : I.y + I.h - 14;
      g.beginPath(); if (up) { g.moveTo(ax, ay - 8); g.lineTo(ax - 9, ay + 6); g.lineTo(ax + 9, ay + 6); } else { g.moveTo(ax, ay + 8); g.lineTo(ax - 9, ay - 6); g.lineTo(ax + 9, ay - 6); } g.fill();
      label(g, up ? 'the dragon is up there somewhere' : 'dragon below view', ax, ay + (up ? 20 : -20), '#ffd2c8', 'center', '600 12px Jost, sans-serif');
    }
    label(g, "PLAYER'S SCREEN", I.x + I.w / 2, I.y + I.h + 18, '#ffe7b0', 'center', '700 12px Montserrat, sans-serif');
    // camera icon
    g.fillStyle = '#ffd47a'; g.beginPath(); g.arc(cam.x, cam.y, 4, 0, 7); g.fill();
    const pct = boss.fight > .5 ? boss.vis / boss.fight * 100 : 0;
    bossMeterBar.style.width = pct.toFixed(1) + '%'; bossMeterOut.textContent = boss.fight > .5 ? Math.round(pct) + '%' : '·';
    bossOut.innerHTML = boss.phase === 'pre' ? 'Before the fight the dragon is a spectacle: it fills the screen as it circles.'
      : boss.mode === 'hover' ? 'Right above the party is the safest place for the AI and the worst place for the camera. Players fight a huge dragon they cannot see until it lands.'
      : 'Same dragon, same threat, but its attacks come from in front of the camera, so the fight shows it off instead of hiding it.';
  }

  /* ---------- loop ---------- */
  const outCache = new Map();
  function tick(dt) {
    for (const gm of games) {
      gm.t += dt; gm.update(dt);
      gm.g.setTransform(gm.dpr, 0, 0, gm.dpr, 0, 0); gm.draw();
      setMeter(gm, gm.id === 'freedom' ? gm.s.wonder : gm.id === 'power' ? gm.s.might : gm.s.pride);
      const txt = gm.text(); if (outCache.get(gm) !== txt) { outCache.set(gm, txt); gm.out.innerHTML = txt; }
    }
    bossUpdate(dt); bossDraw();
  }
  let last = performance.now();
  function frame(now) { tick(Math.min(.05, (now - last) / 1000)); last = now; requestAnimationFrame(frame); }
  // test hook: step the clock by hand (used to record GIFs and to check the page headless)
  window.DRAGONS = { games, boss, tick, step(sec, fps = 30) { for (let i = 0; i < sec * fps; i++) tick(1 / fps); } };
  requestAnimationFrame(frame);
})();
