// The hidden game: an endless run through space, opened by typing "tim" on the home page.
// index.html removes its own view first, then calls start().

const LANE = 2.2;           // width of one lane
const EDGE = 2;             // lanes run from -EDGE to EDGE
const GRAVITY = 28;
const JUMP = 10.5;          // a jump stays in the air for .75 s
const BOUNCE = 16.8;        // a bounce pad throws you for 1.2 s
const AIR = 2 * JUMP / GRAVITY;
const HOP = .13;            // seconds to change one lane
const VIEW = 125;           // how far ahead panels are visible
const SECTOR = 700;         // distance between colour changes

// Panel fill, panel edge, sky low, sky high, planet
const PALETTES = [
  [[36, 86, 199], [255, 241, 220], [30, 48, 120], [7, 11, 32], [255, 145, 66]],
  [[10, 122, 112], [190, 255, 226], [10, 78, 92], [3, 17, 30], [250, 214, 120]],
  [[176, 38, 92], [255, 208, 196], [104, 22, 74], [22, 6, 30], [110, 196, 255]],
  [[104, 72, 204], [214, 226, 255], [58, 40, 128], [14, 8, 38], [126, 226, 190]],
];

const STYLE = `
  html, body { background: #070b20; color: #fff1dc; }
  #space { position: fixed; inset: 0; width: 100%; height: 100%; touch-action: none; }
  .hud { position: fixed; left: 0; right: 0; margin: 0; text-align: center; pointer-events: none;
         user-select: none; -webkit-user-select: none; }
  #score { top: max(1rem, env(safe-area-inset-top)); font-size: clamp(2rem, 8vmin, 3.5rem);
           font-weight: 700; font-variant-numeric: tabular-nums; }
  #tip { bottom: max(1.5rem, env(safe-area-inset-bottom)); padding: 0 1rem; font-size: 1.05rem;
         text-shadow: 0 0 4px #070b20, 0 0 8px #070b20, 0 0 16px #070b20, 0 0 16px #070b20;
         transition: opacity .6s; }
  #end { text-shadow: 0 0 6px #070b20, 0 0 24px #070b20;
         top: 24%; padding: 0 1rem; opacity: 0; transition: opacity .3s; }
  #end.on { opacity: 1; }
  #end strong { display: block; font-size: clamp(2.25rem, 10vmin, 5rem); line-height: 1.1; }
  #end span { display: block; margin-top: .6rem; font-size: 1.15rem; }
`;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const pick = list => list[Math.floor(Math.random() * list.length)];
const speedAt = z => 14 + 15 * (1 - Math.exp(-Math.max(0, z) / 1800));

export function start() {
  document.title = 'Tim in space';
  document.head.appendChild(document.createElement('style')).textContent = STYLE;
  document.body.innerHTML = `
    <canvas id="space" aria-label="Space running game"></canvas>
    <p class="hud" id="score">0</p>
    <div class="hud" id="end" role="status"></div>
    <p class="hud" id="tip"></p>`;
  const canvas = document.getElementById('space');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('score');
  const endEl = document.getElementById('end');
  const tipEl = document.getElementById('tip');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let W, H, focal, back, horizon;
  let g; // everything that belongs to one run
  let best = 0;
  try { best = Number(localStorage.getItem('space-best')) || 0; } catch {}

  // ---------- Course ----------

  const overlaps = (lane, z0, z1) => q => q.lane === lane && q.z0 < z1 + 1 && q.z1 > z0 - 1;

  function addPanel(lane, z0, len, opts = {}) {
    const panel = { lane, x: lane * LANE, z0, z1: z0 + len, flash: 0, bounce: false, main: true, ...opts };
    if (panel.main) g.panels = g.panels.filter(q => q.main || !overlaps(lane, z0, panel.z1)(q));
    else if (g.panels.some(overlaps(lane, z0, panel.z1))) return null;
    g.panels.push(panel);
    return panel;
  }

  // Sparks follow the arc of the jump, so they show the way.
  function addSparks(from, to, z0, z1, lift) {
    for (const t of [.25, .5, .75])
      g.sparks.push({ x: lerp(from, to, t) * LANE, y: .8 + lift * 4 * t * (1 - t), z: lerp(z0, z1, t) });
  }

  // There is always one route that can be made; extra panels are only decoration and detours.
  function extend() {
    while (g.end < g.z + VIEW + 40) {
      const v = speedAt(g.end), hard = clamp(g.end / 2500, 0, 1);
      const reach = Math.random() < .25 + hard * .4 ? 2 : 1;
      const options = [];
      for (let l = -EDGE; l <= EDGE; l++) if (l !== g.lane && Math.abs(l - g.lane) <= reach) options.push(l);
      const from = g.lane, z = g.end;
      const len = v * rand(lerp(.95, .6, hard), lerp(1.4, .9, hard));
      const roll = Math.random();

      if (roll < .3) { // side step, no gap
        const near = options.filter(l => Math.abs(l - from) === 1);
        g.lane = pick(near);
        const z0 = z - v * .4;
        addPanel(g.lane, z0, len + v * .4);
        g.end = z0 + len + v * .4;
      } else if (roll < .42 && z > 250) { // bounce pad and a long flight
        addPanel(from, z, v * .35, { bounce: true });
        g.lane = pick(options);
        const z0 = z + v * .95;
        addPanel(g.lane, z0, v * 1.05);
        addSparks(from, g.lane, z, z + v * 1.2, 5);
        g.end = z0 + v * 1.05;
      } else { // jump
        const gap = v * AIR * rand(.3, lerp(.45, .68, hard));
        if (Math.random() < .65) g.lane = pick(options);
        addPanel(g.lane, z + gap, len);
        if (Math.random() < .6) addSparks(from, g.lane, z - v * .08, z + v * AIR * .9, 1.9);
        g.end = z + gap + len;
      }
      for (let i = 0; i < 2; i++) if (Math.random() < lerp(.75, .4, hard))
        addPanel(Math.round(rand(-EDGE - .49, EDGE + .49)), z + rand(0, v), v * rand(.3, .9), { main: false });
    }
    g.panels = g.panels.filter(q => q.z1 > g.z - 14);
    g.sparks = g.sparks.filter(s => s.z > g.z - 6);
  }

  function reset() {
    g = {
      mode: 'run', t: 0, z: 0, x: 0, y: 0, vy: 0, lane: 0, want: 0, ground: true,
      air: 0, buffer: 0, held: 0, heldFor: 0, squash: 0, sparksGot: 0, over: 0,
      panels: [], sparks: [], bits: [], end: 0, camX: 0, camY: 0, roll: 0,
    };
    for (const l of [-1, 0, 1]) addPanel(l, -12, l ? 40 : 52);
    g.end = 40;
    extend();
    endEl.classList.remove('on');
    endEl.textContent = '';
    tipEl.textContent = coarse ? 'Swipe left or right to move, tap to jump'
                               : 'Left and right to move, space to jump';
    tipEl.style.opacity = 1;
  }

  const score = () => Math.floor(g.z / 2) + g.sparksGot * 10;

  // ---------- Simulation ----------

  const panelUnder = () => g.panels.find(q =>
    Math.abs(g.x - q.x) < LANE / 2 + .25 && g.z > q.z0 - .3 && g.z < q.z1 + .3);

  function burst(n, x, y, z, color, power) {
    for (let i = 0; i < n; i++) g.bits.push({
      x, y, z, color, life: 1, r: rand(.06, .17),
      vx: rand(-1, 1) * power, vy: rand(0, 1.2) * power, vz: rand(-.6, 1) * power,
    });
  }

  function jump(power) {
    g.vy = power;
    g.ground = false;
    g.buffer = 0;
    g.air = 1;
    g.squash = -.35;
  }

  function sideStep(d) {
    if (g.mode === 'run') g.want = clamp(g.want + d, -EDGE, EDGE);
  }

  function step(dt) {
    g.t += dt;
    if (g.mode === 'over') {
      g.over += dt;
      g.z += 3 * dt;
      extend();
      return;
    }
    const v = speedAt(g.z);
    g.z += v * dt;
    g.buffer -= dt;
    if (g.held && (g.heldFor += dt) > .2) { sideStep(g.held); g.heldFor = .06; }

    const target = g.want * LANE, move = LANE / HOP * dt;
    g.x = Math.abs(target - g.x) <= move ? target : g.x + Math.sign(target - g.x) * move;

    const panel = panelUnder();
    if (g.ground) {
      if (panel) {
        g.air = 0;
        panel.flash = Math.max(panel.flash, .35);
      } else if ((g.air += dt) > .09) g.ground = false; // a moment of grace past the edge
    }
    if (g.ground && panel && panel.bounce) {
      jump(BOUNCE);
      panel.flash = 1;
      burst(14, g.x, .2, g.z, [255, 241, 220], 5);
    } else if (g.ground && g.buffer > 0) jump(JUMP);

    if (!g.ground) {
      g.vy -= GRAVITY * dt;
      g.y += g.vy * dt;
      if (panel && g.vy < 0 && g.y <= 0 && g.y > -.6) {
        g.squash = clamp(-g.vy / 26, .2, .55);
        g.y = 0; g.vy = 0; g.ground = true; g.air = 0;
        panel.flash = 1;
        burst(6, g.x, .1, g.z, [255, 145, 66], 3);
      }
    }
    g.squash *= Math.exp(-9 * dt);

    g.sparks = g.sparks.filter(s => {
      if (Math.abs(s.z - g.z) > 1 || Math.abs(s.x - g.x) > 1.1 || Math.abs(s.y - g.y - .6) > 1.4) return true;
      g.sparksGot++;
      burst(8, s.x, s.y, s.z, [255, 241, 220], 4);
      return false;
    });

    extend();
    if (g.y < -15) finish();
  }

  function animate(dt) { // things that only matter for looks
    for (const q of g.panels) q.flash *= Math.exp(-3.5 * dt);
    if (g.mode === 'run' && Math.random() < dt * 28)
      g.bits.push({ x: g.x + rand(-.25, .25), y: g.y + rand(.2, .8), z: g.z - .4, r: rand(.07, .2),
                    color: [255, 145, 66], life: .8, vx: rand(-.5, .5), vy: rand(-.4, .8), vz: speedAt(g.z) * .55 });
    for (const b of g.bits) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.vy -= 5 * dt; b.life -= dt * 1.7;
    }
    g.bits = g.bits.filter(b => b.life > 0);
    const ease = 1 - Math.exp(-7 * dt);
    g.camX = lerp(g.camX, g.x * .8, ease);
    g.camY = lerp(g.camY, g.y > 0 ? g.y * .35 : Math.max(g.y, -5) * .5, ease);
    g.roll = lerp(g.roll, calm ? 0 : clamp((g.want * LANE - g.x) * -.05, -.12, .12), ease);
    if (g.mode === 'run') scoreEl.textContent = score();
    if (g.mode === 'run' && g.z > 75) tipEl.style.opacity = 0;
  }

  function finish() {
    g.mode = 'over';
    const total = score();
    scoreEl.textContent = total;
    const record = total > best;
    if (record) {
      best = total;
      try { localStorage.setItem('space-best', best); } catch {}
    }
    const title = document.createElement('strong');
    title.textContent = 'Lost in space';
    const line = document.createElement('span');
    line.textContent = record ? `${total}, your best run yet` : `${total}, your best is ${best}`;
    endEl.replaceChildren(title, line);
    endEl.classList.add('on');
    tipEl.textContent = coarse ? 'Tap to run again' : 'Space to run again, Esc to go back';
    tipEl.style.opacity = 1;
  }

  // ---------- Drawing ----------

  const stars = Array.from({ length: 260 }, () => {
    const a = rand(0, Math.PI * 2), r = rand(7, 70);
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, z: rand(0, 160), s: rand(.03, .11) };
  });

  let bend, lift, twist, sinR, cosR;
  function setView() {
    const k = calm ? 0 : clamp(g.z / 120, 0, 1); // starts straight, then the course begins to wind
    bend = k * Math.sin(g.z / 190) * .0032;
    lift = k * Math.sin(g.z / 260 + 1) * .0018;
    twist = k * Math.sin(g.z / 330) * .0085;
    sinR = Math.sin(g.roll); cosR = Math.cos(g.roll);
  }

  // World to screen. The course bends and corkscrews more the further away it is.
  function project(x, y, z) {
    const dz = z - g.z + back, far = Math.max(0, dz - back);
    const a = twist * far, sa = Math.sin(a), ca = Math.cos(a);
    const px = x * ca - y * sa + bend * far * far - g.camX;
    const py = x * sa + y * ca + lift * far * far - g.camY - 3.4;
    const s = focal / dz, rx = px * cosR - py * sinR, ry = px * sinR + py * cosR;
    return { x: W / 2 + rx * s, y: horizon - ry * s, s };
  }

  function colors() {
    const p = Math.max(0, g.z) / SECTOR, i = Math.floor(p), t = clamp((p - i - .9) * 10, 0, 1);
    const a = PALETTES[i % PALETTES.length], b = PALETTES[(i + 1) % PALETTES.length];
    return a.map((c, n) => mix(c, b[n], t));
  }

  function drawSky(c) {
    const [, , low, high, planet] = c;
    ctx.fillStyle = rgba(high);
    ctx.fillRect(0, 0, W, H);
    const size = Math.max(W, H), vp = project(0, 0, g.z + VIEW);
    const cloud = (x, y, r, color, a) => {
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, rgba(color, a));
      grad.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    };
    cloud(vp.x, vp.y, size * .75, low, .95);
    cloud(W * .15 + vp.x * .1, H * .15, size * .45, planet, .13);

    // Planet, drifting slowly past once per sector
    const along = (Math.max(0, g.z) / SECTOR) % 1;
    const r = Math.min(W, H) * lerp(.1, .2, along);
    const side = Math.floor(Math.max(0, g.z) / SECTOR) % 2 ? -1 : 1;
    const x = lerp(W / 2, vp.x, .5) + side * W * lerp(.22, .4, along);
    const y = H * lerp(.24, .16, along);
    const fade = Math.min(1, along * 12, (1 - along) * 12);
    const ring = (from, to) => {
      ctx.strokeStyle = rgba(mix(planet, [255, 255, 255], .45), .65 * fade);
      ctx.lineWidth = r * .13;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.75, r * .42, -.35, from, to);
      ctx.stroke();
    };
    ring(Math.PI, Math.PI * 2);
    const ball = ctx.createRadialGradient(x - r * .4, y - r * .45, r * .1, x, y, r * 1.15);
    ball.addColorStop(0, rgba(mix(planet, [255, 255, 255], .35)));
    ball.addColorStop(.45, rgba(planet));
    ball.addColorStop(1, rgba(mix(planet, high, .85)));
    ctx.globalAlpha = fade;
    ctx.fillStyle = ball;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ring(0, Math.PI);

    // Stars stretch into streaks as you speed up
    ctx.strokeStyle = '#fff1dc';
    ctx.lineCap = 'round';
    const streak = calm ? .1 : speedAt(g.z) * .11;
    for (const s of stars) {
      const z = g.z - back + 2 + (((s.z - g.z * .8) % 160) + 160) % 160;
      const a = project(s.x + g.camX, s.y, z), b = project(s.x + g.camX, s.y, z + streak);
      if (a.x < -50 || a.x > W + 50 || a.y < -50 || a.y > H + 50) continue;
      ctx.globalAlpha = clamp((160 - (z - g.z)) / 60, 0, 1) * .8;
      ctx.lineWidth = clamp(s.s * a.s, .6, 3);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Far panels float up into place
  const rise = z => { const d = clamp((z - g.z - 65) / 60, 0, 1); return calm ? 0 : -14 * d * d; };

  function slab(q, y, grow, style) {
    const x0 = q.x - LANE / 2 + .08 - grow, x1 = q.x + LANE / 2 - .08 + grow;
    const z0 = Math.max(q.z0 - grow, g.z - back + .9), z1 = q.z1 + grow;
    if (z1 <= z0 || x1 <= x0) return;
    const n = Math.max(1, Math.ceil((z1 - z0) / 4));
    ctx.beginPath();
    for (let i = 0; i <= n; i++) { const p = project(x0, y, lerp(z0, z1, i / n)); ctx.lineTo(p.x, p.y); }
    for (let i = n; i >= 0; i--) { const p = project(x1, y, lerp(z0, z1, i / n)); ctx.lineTo(p.x, p.y); }
    ctx.closePath();
    ctx.fillStyle = style;
    ctx.fill();
  }

  function drawPanel(q, c) {
    if (q.z0 > g.z + VIEW || q.z1 < g.z - back + 1) return;
    const y = rise(q.z0);
    const fog = clamp((g.z + VIEW - q.z0) / 50, 0, 1);
    const fill = q.bounce ? [255, 145, 66] : c[0], edge = c[1];
    ctx.globalAlpha = fog;
    slab(q, y, .28, rgba(fill, .22 + q.flash * .3)); // glow

    const z = Math.max(q.z0, g.z - back + .9); // front face gives the panel some body
    const x0 = q.x - LANE / 2 + .08, x1 = q.x + LANE / 2 - .08;
    const face = [[x0, y], [x1, y], [x1, y - .45], [x0, y - .45]].map(([x, h]) => project(x, h, z));
    ctx.beginPath();
    for (const p of face) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fillStyle = rgba(mix(fill, [0, 0, 0], .45));
    ctx.fill();

    slab(q, y, 0, rgba(edge));
    slab(q, y, -.08, rgba(mix(mix(fill, c[3], .3), edge, q.flash * .55)));
    slab(q, y, -.42, rgba(mix(fill, edge, q.flash * .7)));
    if (q.bounce) { // arrows
      ctx.fillStyle = '#fff1dc';
      const len = q.z1 - q.z0;
      for (const f of [.2, .55]) {
        const a = q.z0 + len * f, b = a + len * .28;
        if (a < g.z - back + 1) continue;
        ctx.beginPath();
        for (const [x, zz] of [[-.6, a], [0, b], [.6, a], [0, a + len * .1]]) {
          const p = project(q.x + x, y, zz); ctx.lineTo(p.x, p.y);
        }
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawSpark(s) {
    if (s.z > g.z + 80) return;
    const p = project(s.x, s.y + rise(s.z) + Math.sin(g.t * 4 + s.z) * .1, s.z), r = .24 * p.s;
    ctx.globalAlpha = clamp((g.z + 80 - s.z) / 20, 0, 1) * .25;
    ctx.fillStyle = '#fff1dc';
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha *= 4;
    const w = r * Math.cos(g.t * 3 + s.z);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r * 1.3); ctx.lineTo(p.x + w, p.y); ctx.lineTo(p.x, p.y + r * 1.3); ctx.lineTo(p.x - w, p.y);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawBits() {
    for (const b of g.bits) {
      if (b.z < g.z - back + 1) continue;
      const p = project(b.x, b.y, b.z);
      ctx.fillStyle = rgba(b.color, clamp(b.life, 0, 1));
      ctx.beginPath(); ctx.arc(p.x, p.y, b.r * p.s * clamp(b.life + .3, 0, 1), 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawBlob() {
    if (g.mode === 'over') return;
    if (panelUnder() && g.y >= 0) { // shadow shows where you will land
      const p = project(g.x, 0, g.z), k = 1 / (1 + g.y * .35);
      ctx.fillStyle = `rgba(4,6,20,${.55 * k})`;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, .72 * p.s * k, .24 * p.s * k, 0, 0, Math.PI * 2); ctx.fill();
    }
    const stride = g.t * speedAt(g.z) * .85;
    const bob = g.ground ? Math.abs(Math.sin(stride)) * .14 : 0;
    const p = project(g.x, g.y + .82 + bob, g.z), r = .66 * p.s;
    const stretch = g.ground ? 0 : clamp(Math.abs(g.vy) * .012, 0, .2);
    const wide = 1 + g.squash * .7 - stretch * .6, tall = 1 - g.squash * .7 + stretch;
    const lean = clamp((g.want * LANE - g.x) * .22, -.5, .5) + g.roll;

    const halo = ctx.createRadialGradient(p.x, p.y, r * .5, p.x, p.y, r * 2.6);
    halo.addColorStop(0, 'rgba(255,145,66,.4)');
    halo.addColorStop(1, 'rgba(255,145,66,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(p.x - r * 3, p.y - r * 3, r * 6, r * 6);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(lean);
    // Two drops for feet
    for (const f of [0, Math.PI]) {
      const swing = g.ground ? Math.sin(stride + f) : .4 * Math.cos(f);
      const up = g.ground ? Math.max(0, Math.cos(stride + f)) : .35;
      ctx.fillStyle = swing > 0 ? '#e2661c' : '#f57e2e';
      ctx.beginPath();
      ctx.ellipse((f ? .42 : -.42) * r, (1.12 - up * .4) * r * tall, r * .27, r * .2, swing * .5, 0, Math.PI * 2);
      ctx.fill();
    }
    // A body that never holds still
    const n = 26, pts = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      const wob = 1 + .055 * Math.sin(a * 3 + g.t * 5) + .045 * Math.sin(a * 2 - g.t * 7) + .025 * Math.sin(a * 5 + g.t * 9);
      pts.push([Math.cos(a) * r * wob * wide, Math.sin(a) * r * wob * tall]);
    }
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = pts[i % n], b = pts[(i + 1) % n], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      if (i) ctx.quadraticCurveTo(a[0], a[1], mx, my); else ctx.moveTo(mx, my);
    }
    const body = ctx.createRadialGradient(-r * .35, -r * .45, r * .05, 0, 0, r * 1.25);
    body.addColorStop(0, '#fff1dc');
    body.addColorStop(.3, '#ffb377');
    body.addColorStop(.7, '#ff9142');
    body.addColorStop(1, '#c94a12');
    ctx.fillStyle = body;
    ctx.fill();
    // Bubbles inside
    ctx.fillStyle = 'rgba(255,241,220,.4)';
    for (let i = 0; i < 3; i++) {
      const a = g.t * (1.1 + i * .4) + i * 2.1;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * .42, Math.sin(a * 1.3) * r * .4, r * (.07 + i * .03), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw() {
    setView();
    const c = colors();
    drawSky(c);
    const falling = g.y < -.3;
    const items = [...g.panels].sort((a, b) => b.z0 - a.z0);
    const passed = q => falling && q.z1 < g.z; // these hide you when you drop below them
    for (const q of items) if (!passed(q)) drawPanel(q, c);
    for (const s of g.sparks) drawSpark(s);
    drawBits();
    drawBlob();
    for (const q of items) if (passed(q)) drawPanel(q, c);
  }

  // ---------- Input ----------

  function press() { // jump, or start again
    if (g.mode === 'run') g.buffer = .13;
    else if (g.over > .4) reset();
  }

  const SIDES = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
  const JUMPS = ['Space', 'ArrowUp', 'KeyW', 'Enter'];
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') return location.reload(); // back to the home page
    const side = SIDES[e.code];
    if (!side && !JUMPS.includes(e.code)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (side) { sideStep(side); g.held = side; g.heldFor = 0; } else press();
  });
  addEventListener('keyup', e => { if (SIDES[e.code] === g.held) g.held = 0; });
  addEventListener('blur', () => { g.held = 0; });

  let touch = null;
  canvas.addEventListener('pointerdown', e => { touch = { x: e.clientX, y: e.clientY, used: false }; });
  canvas.addEventListener('pointermove', e => {
    if (!touch) return;
    const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 32) return;
    if (Math.abs(dx) > Math.abs(dy)) sideStep(Math.sign(dx));
    else if (dy < 0) press();
    touch = { x: e.clientX, y: e.clientY, used: true };
  });
  addEventListener('pointerup', () => { if (touch && !touch.used) press(); touch = null; });
  addEventListener('pointercancel', () => { touch = null; });

  // ---------- Loop ----------

  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = W * ratio; canvas.height = H * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const tall = H > W;
    back = tall ? 8 : 6.5;
    focal = tall ? Math.min(W * 1.05, H * .8) : H * .95;
    horizon = H * (tall ? .42 : .36);
  }
  addEventListener('resize', resize);
  resize();
  reset();

  let last = performance.now();
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, .05);
    last = now;
    for (let left = dt; left > 1e-6; left -= 1 / 120) step(Math.min(left, 1 / 120));
    animate(dt);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  return { step, press, sideStep, state: () => g }; // handy for testing
}
