// An endless run through space over solid blocks. Touch the side of a block and you stick to
// it: that side becomes the floor and the world turns 90 degrees.
//
// The course is a grid of square cells (x, y) seen end on; a block fills one cell from z0 to z1.
// "o" is which way is up: 0 to 3 quarter turns.

import { menuOpen } from './menu.js';
import { firebaseConfig } from './firebase-config.js';

const CELL = 2.2;           // width and height of a block
const HALF = .36;           // half the size of the runner, for collisions
const GRAVITY = 28;
const JUMP = 13.5;          // a held jump goes 3.2 high, one and a half blocks
const SHORT = 4.4;          // letting go early cuts the climb to this speed
const TAP = .06;            // even the quickest tap climbs this long
const GAP = .86;            // gaps are measured against this many seconds of running
const SLIDE = 9;            // sideways speed
const VIEW = 150;           // how far ahead blocks are visible
const SECTOR = 700;         // distance between colour changes

// Block, block edge, sky low, sky high, planet
const PALETTES = [
  [[36, 86, 199], [255, 241, 220], [30, 48, 120], [7, 11, 32], [255, 145, 66]],
  [[10, 122, 112], [190, 255, 226], [10, 78, 92], [3, 17, 30], [250, 214, 120]],
  [[176, 38, 92], [255, 208, 196], [104, 22, 74], [22, 6, 30], [110, 196, 255]],
  [[104, 72, 204], [214, 226, 255], [58, 40, 128], [14, 8, 38], [126, 226, 190]],
].map(p => p.map(c => c.map(v => v / 255)));
const GRIP = [.2, .22, .36], DECK = [.16, .85, .78], DECK_DARK = [.08, .6, .58], WHEEL = [1, .95, .86], WHEEL_DARK = [.82, .74, .62];
const INK = [.09, .1, .27], WHITE = [1, 1, 1], PINK = [.98, .45, .5];

const AXES = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const rightOf = o => AXES[o], upOf = o => AXES[(o + 1) % 4];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
// The same seed always gives the same course, so everyone in a race runs through the same blocks
const seeded = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
let random = Math.random;
const rand = (lo, hi) => lo + random() * (hi - lo);
const pick = list => list[Math.floor(random() * list.length)];
// Keeps getting faster: about 1.7x after a minute, 3x after two, over 5x after three
const speedAt = z => Math.min(70, 13 + Math.max(0, z) * .009);

const canvas = document.getElementById('game');
const scoreEl = document.getElementById('score');
const messageEl = document.getElementById('message');
const coarse = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Alien colours, one for each place in a race; alone you are always the first
export const COLORS = ['#ff8a26', '#86d94a', '#ff7ab8', '#57c8ff', '#ffd43b', '#b995ff', '#f3efe6', '#f4533f'];
const SKINS = COLORS.map(hex => {
  const lit = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  return { lit, shade: [lit[0] * .86, lit[1] * .7, lit[2] * .62] };
});

// The leaderboard plugs in here. busy: it is asking for a name, so a stray tap must not restart
export const solo = { busy: false, started: null, finished: null };
// A race plugs in here: others to draw, and what to do each frame and at the end of a run.
// views is for two players on one screen: [{ state, color, score }], left half first.
export const race = { on: false, color: 0, others: [], frame: null, finished: null, views: null, start: null };

let g; // everything that belongs to one run
let best = 0;
try { best = Number(localStorage.getItem('runner-best')) || 0; } catch {}

// ---------- Course ----------

const meets = (a, b, pad = 0) => a.x === b.x && a.y === b.y && a.z0 < b.z1 + pad && a.z1 > b.z0 - pad;
const block = (x, y, z0, z1, main) => ({ x, y, z0, z1, main, flash: 0 });

// One step of the route: blocks to add, and the air that has to stay clear to make it.
function plan(kind) {
  const { x, y, o, z1: end } = g.node, r = rightOf(o), u = upOf(o);
  const v = speedAt(end), hard = clamp(end / 2500, 0, 1);
  const at = (a, b) => [x + r[0] * a + u[0] * b, y + r[1] * a + u[1] * b]; // a to the right, b up
  const len = v * rand(lerp(1, .7, hard), lerp(1.4, 1, hard));
  const s = pick([-1, 1]), blocks = [], air = [];
  const clear = (a, b, z0, z1) => { const [cx, cy] = at(a, b); air.push({ x: cx, y: cy, z0, z1 }); };
  let node;

  if (kind === 'wall') { // a block standing beside the path: steer or jump against it
    const far = g.route.length > 3 && random() < .25 + hard * .4 ? 2 : 1;
    const z0 = Math.max(g.node.z0 + v * .15, end - v * .85), z1 = end + len;
    for (const b of [1, 2]) blocks.push(block(...at(s * far, b), z0, z1, true));
    for (const b of [1, 2]) for (const a of [0, s * (far - 1), s * (far - 2)]) clear(a, b, z0 - v * .2, z1);
    const [cx, cy] = at(s * far, 1);
    node = { x: cx, y: cy, o: (o + s + 4) % 4, z0, z1, kind, side: s, far };
  } else if (kind === 'flip') { // a block overhead: jump up against it and go on upside down
    const z0 = Math.max(g.node.z0 + v * .35, end - v * .7), z1 = end + len;
    blocks.push(block(...at(0, 2), z0, z1, true));
    clear(0, 1, z0 - v * .2, z1);
    clear(0, 0, end, z1);
    const [cx, cy] = at(0, 2);
    node = { x: cx, y: cy, o: (o + 2) % 4, z0, z1, kind };
  } else if (kind === 'side') { // the next block lies alongside
    const z0 = Math.max(g.node.z0 + v * .1, end - v * .5), z1 = end + len;
    blocks.push(block(...at(s, 0), z0, z1, true));
    for (const b of [1, 2]) { clear(0, b, z0, end); clear(s, b, z0 - v * .2, z1); }
    const [cx, cy] = at(s, 0);
    node = { x: cx, y: cy, o, z0, z1, kind, side: s };
  } else { // jump over a gap
    const z0 = end + v * GAP * rand(.3, lerp(.45, .66, hard)), z1 = z0 + len;
    const reach = random() < .2 + hard * .4 ? 2 : 1;
    const a = kind === 'ahead' ? 0 : pick([-reach, 0, reach]);
    blocks.push(block(...at(a, 0), z0, z1, true));
    for (let i = Math.min(a, 0); i <= Math.max(a, 0); i++)
      for (const b of [1, 2]) clear(i, b, end - v * .2, z0 + v * .3);
    for (const b of [1, 2]) clear(a, b, z0, z1);
    const [cx, cy] = at(a, 0);
    node = { x: cx, y: cy, o, z0, z1, kind: 'gap', side: a };
  }
  return { node, blocks, air };
}

// The room kept free above the current block may be used by a block to flip onto
const overhead = (c, b) => c.x === b.x && c.y === b.y && c.z0 < b.z0 && c.z1 <= g.node.z1;

function commit({ node, blocks, air }) {
  if (node.kind === 'flip') g.air = g.air.map(c => overhead(c, blocks[0]) ? { ...c, z1: blocks[0].z0 } : c);
  g.air.push(...air);
  g.blocks = g.blocks.filter(q => q.main || !(air.some(c => meets(q, c, 1)) || blocks.some(b => meets(q, b, 1))));
  g.blocks.push(...blocks);
  g.node = node;
  g.route.push(node);
}

// There is always a route that can be made; other blocks are scenery, detours and lucky saves.
function extend() {
  random = g.random;
  while (g.node.z1 < g.z + VIEW + 60) {
    const n = g.route.length;
    let next = null;
    for (let i = 0; i < 14 && !next; i++) {
      const roll = random();
      const kind = n === 1 ? 'ahead' : n === 2 ? 'wall' : n > 4 && roll < .13 ? 'flip' : roll < .43 ? 'wall' : roll < .58 ? 'side' : 'gap';
      const p = plan(kind);
      const ok = !p.blocks.some(b => g.air.some(c => meets(b, c) && !(p.node.kind === 'flip' && overhead(c, b))) || g.blocks.some(q => q.main && meets(b, q)))
              && !p.air.some(c => g.blocks.some(q => q.main && meets(c, q)));
      if (ok) next = p;
    }
    commit(next || plan('ahead'));
    const { x, y, z0, z1 } = g.node, v = speedAt(z0);
    for (let i = 0; i < 6; i++) {
      const from = rand(z0 - v * .3, z1);
      const q = block(x + Math.round(rand(-4.4, 4.4)), y + Math.round(rand(-4.4, 4.4)), from, from + v * rand(.3, 1.3), false);
      if (!g.air.some(c => meets(q, c, 1)) && !g.blocks.some(b => meets(q, b, 1))) g.blocks.push(q);
    }
  }
  const gone = g.z - 14;
  if (g.blocks.some(q => q.z1 < gone)) g.blocks = g.blocks.filter(q => q.z1 >= gone);
  if (g.air.length > 400) g.air = g.air.filter(c => c.z1 >= gone);
}

export function reset(mode, { seed = Math.floor(Math.random() * 2 ** 32), x = 0 } = {}) {
  g = {
    random: seeded(seed),
    mode, t: 0, z: 0, x, y: CELL / 2 + HALF, o: 0, vx: 0, vy: 0, ground: true, late: 0, fallen: 0,
    buffer: 0, hold: false, climb: 0, steer: 0, turned: 0, squash: 0, stride: 0, pace: 1, blocked: false, leap: 0, pitch: 0, trick: null, special: null, untilTrick: 3, jumps: 0, keys: { '-1': false, 1: false }, both: 0, grabFor: 0, grab: 0, facing: mode === 'ready' ? 1 : 0, fly: 0, over: 0,
    blocks: [], air: [], route: [],
    theta: 0, turn: 0, camX: x, camY: CELL / 2 + HALF, lean: 0,
  };
  g.node = { x: 0, y: 0, o: 0, z0: -14, z1: 34 };
  g.route.push(g.node);
  for (const x of [-1, 0, 1]) g.blocks.push(block(x, 0, -14, x && !race.on ? 24 : 34, true));
  for (const x of [-1, 0, 1]) for (const y of [1, 2]) g.air.push({ x, y, z0: -14, z1: 34 });
  extend();
  if (race.on) return;
  messageEl.classList.toggle('on', mode === 'ready');
  if (mode === 'ready') messageEl.children[1].textContent = coarse ? 'Tap to start' : 'Press space to start';
  if (mode === 'ready') messageEl.children[2].textContent = coarse ? 'Right thumb steers, left thumb jumps' : '';
}

export const play = who => { g = who; }; // everything below acts on this runner
export const score = () => Math.floor(Math.max(0, g.z) / 2);
export const go = () => { g.mode = 'run'; };

// Look over the shoulder of someone else in the race
export function follow(other) {
  g.mode = 'watch';
  g.x = other.x; g.y = other.y; g.z = other.z;
  g.turn = other.turn;
  extend();
}

// ---------- Simulation ----------

// Blocks the runner overlaps now, with how deep it is in sideways and upwards
function touching() {
  const r = rightOf(g.o), u = upOf(g.o), found = [];
  for (const q of g.blocks) {
    if (g.z < q.z0 || g.z > q.z1) continue;
    const dx = g.x - q.x * CELL, dy = g.y - q.y * CELL, reach = CELL / 2 + HALF;
    const px = reach - Math.abs(dx), py = reach - Math.abs(dy);
    if (px < .001 || py < .001) continue;
    const side = dx * r[0] + dy * r[1], above = dx * u[0] + dy * u[1];
    found.push({ q, side, above, deepSide: reach - Math.abs(side), deepUp: reach - Math.abs(above) });
  }
  return found;
}

function shift(right, up) {
  const r = rightOf(g.o), u = upOf(g.o);
  g.x += r[0] * right + u[0] * up;
  g.y += r[1] * right + u[1] * up;
}

function land(q) {
  if (!g.ground) {
    g.squash = clamp(-g.vy / 26, .15, .5);
  }
  q.flash = g.ground ? Math.max(q.flash, .3) : 1;
  g.ground = true; g.vy = 0; g.late = 0; g.fallen = 0;
}

// The side you touched becomes the floor. s: a quarter turn left or right (-1, 1), or 2 for the
// underside of a block above, which turns the world upside down
function stick(q, s) {
  g.o = (g.o + s + 4) % 4;
  g.turn += (s === 2 && g.vx < 0 ? -2 : s) * Math.PI / 2;
  g.ground = false;
  g.vy = -8;
  land(q);
  g.vx = 0;
  g.turned = steerer || s === 2 ? 0 : g.steer; // a key still held does nothing until it is pressed again; a stick just goes on
}

function step(dt) {
  g.t += dt;
  g.pace = Math.min(1, g.pace + dt * 3.5); // back up to speed after standing still
  const v = speedAt(g.z) * g.pace;
  g.fly += (g.mode === 'over' ? 4 : g.blocked ? 0 : v) * dt;
  if (g.mode === 'over') { g.over += dt; g.z += 3 * dt; return; }
  if (g.mode === 'run' && !g.blocked) g.stride += Math.min(v, 26) * .62 * dt;
  if (g.mode !== 'run') return;
  const before = g.z;
  g.z += v * dt;
  g.buffer -= dt;
  extend();

  // Running into the front of a block: a near miss slides past, a full hit stops you there
  // until you steer or jump clear
  const stood = g.blocked;
  g.blocked = false;
  for (const c of touching()) {
    if (c.above > 0 && c.deepUp < .6 && g.vy <= 0) { shift(0, c.deepUp); land(c.q); }
    else if (c.deepSide < .55) { shift(Math.sign(c.side) * c.deepSide, 0); g.vx = 0; }
    else if (c.above > 0 && c.deepUp < .6 && !stood) shift(0, c.deepUp);
    else { g.z = Math.max(before, c.q.z0 - .001); g.pace = 0; g.blocked = true; break; }
  }

  // Sideways, always gliding
  if (steerer) g.steer = steerer.push; // also right after a restart, with the thumb still down
  if (g.turned && (Math.abs(g.steer) < .3 || g.steer * g.turned < 0)) g.turned = 0;
  let want = g.turned || g.both > .05 && !g.ground ? 0 : g.steer * SLIDE; // both keys: straight on
  g.vx = lerp(g.vx, want, 1 - Math.exp(-(steerer ? 8 : 13) * dt));
  shift(g.vx * dt, 0);
  for (const c of touching()) {
    if (c.above > 0 && c.deepUp < .15) { shift(0, c.deepUp); continue; }
    const s = -Math.sign(c.side);
    shift(-s * c.deepSide, 0);
    stick(c.q, s);
    break;
  }

  // Up and down
  if (g.ground && g.buffer > 0) {
    g.vy = JUMP; g.climb = 0; g.ground = false; g.buffer = 0; g.squash = -.35; g.fallen = 0; g.late = 1; g.jumps++;
    if (!g.trick && Math.random() < .5) startTrick(g);
  }
  if (g.ground) {
    shift(0, -.02);
    const floor = touching().filter(c => c.above > 0);
    shift(0, .02);
    if (floor.length) for (const c of floor) land(c.q);
    else if ((g.late += dt) > .09) g.ground = false; // a moment of grace past the edge
  }
  if (!g.ground) {
    g.climb += dt;
    if (!g.hold && g.climb > TAP) g.vy = Math.min(g.vy, SHORT);
    g.vy -= GRAVITY * dt;
    shift(0, g.vy * dt);
    if (g.vy < 0) g.fallen -= g.vy * dt;
    for (const c of touching()) {
      if (g.vy <= 0 && c.above > 0) { shift(0, c.deepUp); land(c.q); }
      else if (g.vy > 0 && c.above < 0) { shift(0, -c.deepUp); stick(c.q, 2); break; }
    }
  }
  g.squash *= Math.exp(-9 * dt);
  if (g.fallen > 17) finish();
}

const side = () => { const r = rightOf(g.o); return g.x * r[0] + g.y * r[1]; };

export function finish() {
  g.mode = 'over';
  if (race.on) return race.finished(score());
  const total = score(), record = total > best;
  if (record) {
    best = total;
    try { localStorage.setItem('runner-best', best); } catch {}
  }
  scoreEl.textContent = `${total} m`;
  messageEl.children[0].textContent = 'Lost in space';
  messageEl.children[2].textContent = coarse ? 'Tap to run again' : 'Press space to run again';
  messageEl.children[1].textContent = record ? `${total} m, your best run yet` : `${total} m, your best is ${best} m`;
  messageEl.classList.add('on');
  solo.finished?.(total);
}

// Kickflip: the board rolls round once. Shove-it: it spins half a turn flat. On the ground he
// adds a little hop, which is only for show.
export function startTrick(who, kind = Math.random() < .5 ? 'kickflip' : 'shove') {
  who.trick = { kind, t: 0, hop: who.ground };
}
// The big ones, on request and only in the air: a full turn, or a backflip. They can be combined
// with a kickflip or shove-it. Landing early hurries them along.
export function startSpecial(who, kind) {
  if (!who.special) who.special = { kind, t: 0 };
}
function trySpecial(kind) {
  if (g.mode === 'run' && !g.ground && g.vy > -9) startSpecial(g, kind);
}
export function doTricks(who, dt, atRandom) {
  if (who.special && (who.special.t += dt / (who.special.kind === 'back' ? .62 : .5) * (who.ground ? 2.5 : 1)) >= 1) who.special = null;
  // Reaching for the board: a flip already under way is finished first, but quicker
  const reach = who.grabFor > 0 && !who.ground;
  if (who.trick && (who.trick.t += dt / .5 * (reach ? 2.5 : 1)) >= 1) who.trick = null;
  who.grabFor = who.ground ? 0 : who.grabFor - dt;
  who.grab = lerp(who.grab, reach && !who.trick ? 1 : 0, 1 - Math.exp(-15 * dt));
  if (!atRandom) return;
  who.untilTrick -= dt;
  if (who.untilTrick > 0) return;
  who.untilTrick = 4 + Math.random() * 7;
  if (!who.trick && who.ground) startTrick(who);
}

function animate(dt) { // things that only matter for looks
  if (g.mode === 'watch') g.fallen = 0;
  for (const q of g.blocks) q.flash *= Math.exp(-3.5 * dt);
  g.theta = lerp(g.theta, g.turn, 1 - Math.exp(-8 * dt));
  const ease = 1 - Math.exp(-11 * dt);
  if (g.fallen < 6) { g.camX = lerp(g.camX, g.x, ease); g.camY = lerp(g.camY, g.y, ease); }
  g.leap = lerp(g.leap, g.ground ? 0 : 1, 1 - Math.exp(-16 * dt));
  g.pitch = lerp(g.pitch, g.ground ? 0 : clamp(g.vy * .045, -.2, .5), 1 - Math.exp(-14 * dt));
  // Left and right together in the air: grab the board, for as long as both are held
  g.both = g.keys[-1] && g.keys[1] ? g.both + dt : 0;
  if (g.both > .05 && !g.ground && g.mode === 'run') g.grabFor = Math.max(g.grabFor, .25);
  doTricks(g, dt, g.mode === 'run' && !g.blocked);
  g.facing = lerp(g.facing, g.mode === 'ready' ? 1 : 0, 1 - Math.exp(-9 * dt));
  g.lean = lerp(g.lean, clamp(g.vx * .035, -.35, .35), ease);
  stickEl.hidden = !coarse || Boolean(race.views) || !(g.mode === 'run' || g.mode === 'ready' && !race.on && !solo.busy);
  if (g.mode === 'run') (race.views?.find(v => v.state === g)?.score || scoreEl).textContent = `${score()} m`;
}

// ---------- Drawing ----------

const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
if (!gl) {
  messageEl.children[1].textContent = 'This game needs WebGL, which this browser does not offer.';
  throw new Error('WebGL2 not available');
}

// Shared by all shaders. The course bends and slowly twists further away.
const HEAD = `#version 300 es
precision highp float;
uniform vec3 uCam, uPlayer;      // uCam.z is behind the player
uniform vec2 uRight, uUp, uBend, uLens;
uniform float uTwist, uTime, uPitch, uShift;
uniform vec3 uFill, uEdge, uLow, uHigh, uPlanet;
`;
const PROJECT = `
vec4 project(vec3 w) {
  float far = max(0., w.z - uPlayer.z), a = uTwist * far;
  vec2 p = w.xy - uCam.xy;
  p = vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)) + uBend * far * far;
  float x = dot(p, uRight), y = dot(p, uUp), d = w.z - uCam.z;
  float yy = y * cos(uPitch) + d * sin(uPitch), dd = d * cos(uPitch) - y * sin(uPitch);
  return vec4(x * uLens.x, yy * uLens.y + uShift * dd, dd * 1.002 - .4, dd);
}
`;

function program(vertex, fragment) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, HEAD + PROJECT + vertex], [gl.FRAGMENT_SHADER, HEAD + fragment]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(p, i);
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

// layout: list of [buffer, [sizes of attributes], per instance?]
function vertexArray(layout) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  let index = 0;
  for (const [buffer, sizes, instanced] of layout) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = sizes.reduce((a, b) => a + b) * 4;
    let offset = 0;
    for (const size of sizes) {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride, offset);
      if (instanced) gl.vertexAttribDivisor(index, 1);
      offset += size * 4;
      index++;
    }
  }
  return vao;
}
function buffer(data) {
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  if (data) gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  return b;
}
function fill(b, data) {
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
}

const sky = program(`
layout(location=0) in vec2 aPos;
out vec2 vPos;
void main() { vPos = aPos; gl_Position = vec4(aPos, 0., 1.); }`, `
in vec2 vPos;
out vec4 color;
uniform vec4 uBall; // planet: position, size, fade
float puff(vec2 d, vec2 at, float size) { d -= at; return exp(-dot(d, d) / (size * size)); }
void main() {
  // Direction in world terms, so the whole sky turns along with you
  vec2 s = vec2(vPos.x / uLens.x, (vPos.y - uShift) / uLens.y - tan(uPitch));
  vec2 d = uRight * s.x + uUp * s.y;
  vec3 c = mix(uLow, uHigh, smoothstep(0., 1.3, length(d - uBend * 90.)));
  // A few wide, soft clouds
  c += uLow * (.55 * puff(d, vec2(-.75, .45), .55) + .45 * puff(d, vec2(.6, -.7), .6) + .35 * puff(d, vec2(.35, .95), .45));
  c += uPlanet * .07 * puff(d, vec2(-.5, -.55), .6);
  vec2 b = (d - uBall.xy) / uBall.z;
  b = mat2(.94, -.34, .34, .94) * b;
  float r = length(b), aa = fwidth(r);
  float ringR = length(vec2(b.x, b.y / .26)), ra = fwidth(ringR);
  float ring = smoothstep(1.45, 1.45 + ra, ringR) * (1. - smoothstep(2. - ra, 2., ringR))
             * (.55 + .3 * sin(ringR * 28.));
  float ball = 1. - smoothstep(1. - aa, 1., r);
  vec3 n = vec3(b, sqrt(max(0., 1. - r * r)));
  float light = clamp(dot(n, normalize(vec3(-.55, .6, .6))), 0., 1.);
  vec3 surface = uPlanet * (.92 + .06 * sin(b.y * 11. + .6 * sin(b.x * 2.)) + .04 * sin(b.y * 23.));
  vec3 planet = mix(uHigh, surface * 1.1, .12 + .88 * light);
  float front = step(b.y, 0.);
  vec3 ringColor = mix(uPlanet, vec3(1), .45);
  c = mix(c, ringColor, ring * (1. - front) * uBall.w * .8);
  c = mix(c, planet, ball * uBall.w);
  c = mix(c, ringColor, ring * front * uBall.w * .8);
  color = vec4(c + (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) - .5) / 128., 1.);
}`);

const starry = program(`
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aEnd; // along, across, size
uniform float uStreak, uFly;
out float vA;
void main() {
  float z = uCam.z + 2. + mod(aPos.z - uFly * .8, 170.);
  vec3 w = vec3(aPos.xy + uCam.xy, z);
  vec4 a = project(w), b = project(w + vec3(0, 0, uStreak));
  vec2 dir = normalize((a.xy / a.w - b.xy / b.w) * vec2(uLens.y / uLens.x, 1.) + 1e-6);
  vec4 p = mix(a, b, aEnd.x);
  float w2 = max(aEnd.z * uLens.y / p.w, .0016);
  p.xy += vec2(-dir.y * uLens.x / uLens.y, dir.x) * aEnd.y * w2 * p.w;
  vA = clamp((170. - (z - uCam.z)) / 60., 0., 1.) * .85;
  gl_Position = p;
}`, `
in float vA;
out vec4 color;
void main() { color = vec4(uEdge, 1.) * vA; }`);

const boxes = program(`
layout(location=0) in vec3 aPos;   // unit box, z from 0 to 1
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 iBox;   // x, y, z0, z1
layout(location=3) in float iFlash;
out vec3 vWorld, vNormal;
out vec4 vFace;                    // place on the face, size of the face
out float vFlash;
void main() {
  // Distant blocks unfold as they come into view
  float grow = smoothstep(0., 1., clamp((uPlayer.z + ${VIEW}. - iBox.z) / 45., 0., 1.));
  float size = ${CELL} * .97 * grow, len = iBox.w - iBox.z;
  vec3 w = vec3(iBox.xy * ${CELL} + aPos.xy * size, max(iBox.z + aPos.z * len, min(uCam.z - 2., iBox.w)));
  vWorld = w; vNormal = aNormal; vFlash = iFlash;
  vec2 across = (aPos.xy + .5) * size;
  float along = w.z - iBox.z;
  vFace = abs(aNormal.z) > .5 ? vec4(across, size, size)
        : vec4(abs(aNormal.x) > .5 ? across.y : across.x, along, size, len);
  gl_Position = project(w);
}`, `
in vec3 vWorld, vNormal;
in vec4 vFace;
in float vFlash;
out vec4 color;
uniform float uFade; // 0: draw the solid parts, 1: draw the see-through parts
void main() {
  // Whatever is right in front of the camera melts away, so it never hides the runner
  vec2 rel = vWorld.xy - uCam.xy;
  float near = vWorld.z - uCam.z;
  float solid = max(smoothstep(3., 5.5, near), smoothstep(-1.9, -2.3, dot(rel, uUp)));
  if (uFade < .5 ? solid < .995 : solid >= .995 || solid < .01 || dot(vNormal, uCam - vWorld) < 0.) discard;
  vec2 e = min(vFace.xy, vFace.zw - vFace.xy), aa = fwidth(vFace.xy) + 1e-4;
  vec2 l = smoothstep(vec2(.055) - aa, vec2(.055) + aa, e);
  vec2 inner = smoothstep(vec2(.3) - aa, vec2(.3) + aa, e);
  float line = 1. - l.x * l.y;
  float up = dot(vNormal.xy, uUp);
  float light = abs(vNormal.z) > .5 ? .5 : .62 + .38 * up;
  vec3 c = uFill * light * mix(.72, 1.05, inner.x * inner.y);
  c = mix(c, uEdge, vFlash * .45 * inner.x * inner.y);
  c = mix(c, uEdge * mix(.7, 1., light), line);
  // The runner drops a shadow on what is below
  vec3 to = uPlayer - vWorld;
  float below = dot(to.xy, uUp), flat_ = length(vec2(dot(to.xy, uRight), to.z));
  c *= 1. - .6 * step(.7, up) * step(0., below) * smoothstep(.34, .2, flat_ / (1. + below * .12)) / (1. + below * .25);
  float fog = smoothstep(25., ${VIEW}., vWorld.z - uPlayer.z);
  color = vec4(mix(c, uLow, fog * .92), 1.) * (uFade < .5 ? 1. : solid);
}`);

// One part of the figure: a rounded, tapered stick between two points, in two flat tones
const stick3d = program(`
layout(location=0) in vec3 aPos;
uniform vec3 uFrom, uTo;
uniform vec2 uThick;
uniform vec3 uFlatAxis; // squashed along this direction...
uniform float uFlat;     // ...to this part of its thickness
uniform float uFat;      // extra all round, for the outline
out vec3 vN;
void main() {
  vec3 y = uTo - uFrom;
  y = dot(y, y) < 1e-8 ? vec3(uUp, 0.) : normalize(y);
  vec3 x = normalize(cross(y, abs(y.z) > .9 ? vec3(uRight, 0.) : vec3(0., 0., 1.))), z = cross(x, y);
  vec3 n = x * aPos.x + y * aPos.y + z * aPos.z;
  vec3 across = uFlatAxis * dot(n, uFlatAxis);
  vN = (n - across) * uFlat + across;
  vec3 out_ = (n - across * (1. - uFlat)) * (aPos.y > 0. ? uThick.y : uThick.x) + normalize(vN) * uFat;
  gl_Position = project((aPos.y > 0. ? uTo : uFrom) + out_);
}`, `
in vec3 vN;
uniform vec3 uLit, uShade;
uniform float uSee;
out vec4 color;
void main() {
  float light = dot(normalize(vN), normalize(vec3(uUp * .8 - uRight * .55, -.35)));
  float aa = fwidth(light);
  color = vec4(mix(uShade, uLit, smoothstep(-aa, aa, light - .02)), 1.) * uSee;
}`);

// Box: four long sides cut into slices so they can bend, plus the near end
const boxMesh = [], SLICES = 14;
for (const [nx, ny] of AXES) for (let i = 0; i < SLICES; i++) {
  const p = (s, z) => [nx * .5 - ny * s, ny * .5 + nx * s, z, nx, ny, 0];
  const a = i / SLICES, b = (i + 1) / SLICES;
  boxMesh.push(...p(-.5, a), ...p(.5, a), ...p(.5, b), ...p(-.5, a), ...p(.5, b), ...p(-.5, b));
}
for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) boxMesh.push(x - .5, y - .5, 0, 0, 0, -1);

const ballMesh = [];
for (let i = 0; i < 18; i++) for (let j = 0; j < 28; j++) {
  const p = (a, b) => {
    const v = a / 18 * Math.PI, h = b / 28 * Math.PI * 2;
    return [Math.sin(v) * Math.cos(h), Math.cos(v), Math.sin(v) * Math.sin(h)];
  };
  ballMesh.push(...p(i, j), ...p(i + 1, j), ...p(i + 1, j + 1), ...p(i, j), ...p(i + 1, j + 1), ...p(i, j + 1));
}
const starMesh = [];
for (let i = 0; i < 420; i++) {
  const a = rand(0, Math.PI * 2), r = rand(14, 95), z = rand(0, 170), s = rand(.015, .05);
  for (const [e, w] of [[0, -1], [0, 1], [1, 1], [0, -1], [1, 1], [1, -1]])
    starMesh.push(Math.cos(a) * r, Math.sin(a) * r, z, e, w, s);
}

const skyVao = vertexArray([[buffer([-1, -1, 3, -1, -1, 3]), [2]]]);
const starVao = vertexArray([[buffer(starMesh), [3, 3]]]);
const boxData = buffer();
const boxVao = vertexArray([[buffer(boxMesh), [3, 3]], [boxData, [4, 1], true]]);
const ballVao = vertexArray([[buffer(ballMesh), [3]]]);

let lens, back, high, pitch, offset, sharpest = 3;
export function resize() {
  const ratio = Math.min(devicePixelRatio || 1, sharpest), H = innerHeight;
  const W = innerWidth / (race.views?.length || 1); // of one player's view
  canvas.width = Math.round(innerWidth * ratio);
  canvas.height = Math.round(H * ratio);
  gl.viewport(0, 0, canvas.width, canvas.height);
  const tall = H > W;
  const focal = tall ? Math.min(W * 1.15, H * .8) : H * .95;
  lens = [focal * 2 / W, focal * 2 / H];
  back = tall ? 7.5 : 6.5;
  high = tall ? 3.6 : 3.1;
  pitch = .16;
  offset = tall ? -.08 : -.02;
}

function use({ p, u }, frame) {
  gl.useProgram(p);
  for (const name in frame) if (u[name]) {
    const v = frame[name];
    if (typeof v === 'number') gl.uniform1f(u[name], v);
    else gl[`uniform${v.length}fv`](u[name], v);
  }
}

function draw() {
  const right = [Math.cos(g.theta), Math.sin(g.theta)], up = [-right[1], right[0]];
  const k = calm ? 0 : clamp(g.z / 150, 0, 1); // starts straight, then the course begins to wind
  const p = Math.max(0, g.z) / SECTOR, n = Math.floor(p), t = clamp((p - n - .9) * 10, 0, 1), along = p - n;
  const from = PALETTES[n % PALETTES.length], to = PALETTES[(n + 1) % PALETTES.length];
  const [uFill, uEdge, uLow, uHigh, uPlanet] = from.map((c, i) => c.map((v, j) => lerp(v, to[i][j], t)));
  const frame = {
    uCam: [g.camX + up[0] * high, g.camY + up[1] * high, g.z - back], uPlayer: [g.x, g.y, g.z],
    uRight: right, uUp: up, uLens: lens, uPitch: pitch, uShift: offset, uTime: g.t,
    uBend: [k * Math.sin(g.z / 190) * .0022, k * Math.sin(g.z / 260 + 1) * .0016], uTwist: k * Math.sin(g.z / 330) * .004,
    uFill, uEdge, uLow, uHigh, uPlanet,
    uBall: [n % 2 ? -.42 : .42, lerp(.5, .42, along), lerp(.11, .2, along), Math.min(1, .25 + along * 12, (1 - along) * 12)],
    uStreak: calm ? .1 : speedAt(g.mode === 'over' ? 0 : g.z) * .1, uFly: g.fly,
  };

  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  use(sky, frame);
  gl.bindVertexArray(skyVao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  use(starry, frame);
  gl.bindVertexArray(starVao);
  gl.drawArrays(gl.TRIANGLES, 0, starMesh.length / 6);

  gl.disable(gl.BLEND);
  gl.enable(gl.DEPTH_TEST);
  const seen = g.blocks.filter(q => q.z0 < g.z + VIEW && q.z1 > g.z - back);
  fill(boxData, seen.flatMap(q => [q.x, q.y, q.z0, q.z1, q.flash]));
  use(boxes, { ...frame, uFade: 0 });
  gl.bindVertexArray(boxVao);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, boxMesh.length / 6, seen.length);

  if (g.mode === 'run' || g.mode === 'ready') drawFigure(frame, g, SKINS[race.views?.find(v => v.state === g).color ?? race.color]);
  const others = race.views ? race.views.filter(v => v.state !== g && /run|ready/.test(v.state.mode)).map(v => Object.assign(v.state, { color: v.color })) : race.others;
  for (const o of others) if (o.z > g.z - back + 1.5 && o.z < g.z + VIEW) drawFigure(frame, o, SKINS[o.color], true);

  // Blocks close to the camera, see-through, over everything else
  gl.enable(gl.BLEND);
  gl.depthMask(false);
  use(boxes, { ...frame, uFade: 1 });
  gl.bindVertexArray(boxVao);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, boxMesh.length / 6, seen.length);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
}

// The runner: a chubby alien standing sideways on a skateboard.
// Drawn twice: first slightly fatter and inside out in dark ink, which leaves an outline.
function drawFigure(frame, who, { lit: skin, shade: skinDark }, ghost = false) {
  const right = [Math.cos(who.theta), Math.sin(who.theta)], up = [-right[1], right[0]];
  const SIZE = .9;
  const still = (who.blocked || who.mode === 'ready' ? 1 : 0) * (1 - who.leap);
  const grab = who.grab * (1 - still);
  const { kind, t = 0, hop } = who.trick || {};
  const spin = t * t * (3 - 2 * t) * Math.PI, float = who.trick ? Math.sin(t * Math.PI) : 0;
  const flip = kind === 'kickflip' ? spin * 2 : 0, shove = kind === 'shove' ? spin : 0;
  const lift = (hop ? float * .34 : 0) + (who.special?.kind === 'back' && who.ground ? Math.sin(who.special.t * Math.PI) * .35 : 0);

  // All in units of the figure: a to the right, b above the ground, c forward
  const big = who.special, turn = big ? big.t * big.t * (3 - 2 * big.t) * Math.PI * 2 : 0;
  const round = (big?.kind === 'spin' ? turn : 0) + grab * 1.75, // he swings side-on for a grab
        back_ = big?.kind === 'back' ? turn : 0, MIDDLE = .6;
  const whirl = (a, b, c) => { // the whole figure at once
    const b1 = b * Math.cos(back_) + c * Math.sin(back_), c1 = c * Math.cos(back_) - b * Math.sin(back_);
    return [a * Math.cos(round) + c1 * Math.sin(round), b1, c1 * Math.cos(round) - a * Math.sin(round)];
  };
  const put = (a, b, c) => {
    if (big || grab) { [a, b, c] = whirl(a, b - MIDDLE, c); b += MIDDLE; }
    a = (a + b * who.lean) * SIZE; b = b * SIZE - HALF; c *= SIZE;
    return [who.x + right[0] * a + up[0] * b, who.y + right[1] * a + up[1] * b, who.z + c];
  };
  const parts = [];
  const part = (from, to, thickFrom, thickTo, lit = skin, shade = lit === skin ? skinDark : lit, axis = null) =>
    parts.push({ uFrom: from, uTo: to, uThick: [thickFrom * SIZE, thickTo * SIZE], uLit: lit, uShade: shade,
                 uFlatAxis: axis || [0, 0, 0], uFlat: axis ? .16 : 1 });

  // The board. l: towards the nose, u: up, w: across
  const way = who.facing * 1.38, deck = .105 + lift;
  const turned = (l, u, w, yaw = way + shove) => {
    const roll = flip + grab * .55, u1 = u * Math.cos(roll) - w * Math.sin(roll), w1 = u * Math.sin(roll) + w * Math.cos(roll);
    const l2 = l * Math.cos(who.pitch) - u1 * Math.sin(who.pitch), u2 = l * Math.sin(who.pitch) + u1 * Math.cos(who.pitch);
    return [w1 * Math.cos(yaw) + l2 * Math.sin(yaw), u2, l2 * Math.cos(yaw) - w1 * Math.sin(yaw)];
  };
  const board = (l, u, w) => { const [a, b, c] = turned(l, u, w); return put(a, deck + b, c); };
  const [na, nb, nc] = whirl(...turned(0, 1, 0)), normal = [right[0] * na + up[0] * nb, right[1] * na + up[1] * nb, nc];
  for (const [u, lit, shade] of [[-.012, DECK, DECK_DARK], [.014, GRIP, GRIP]]) {
    part(board(-.19, u, 0), board(.19, u, 0), .125, .125, lit, shade, normal);
    for (const e of [-1, 1]) part(board(e * .19, u, 0), board(e * .3, u + .055, 0), .12, .1, lit, shade, normal);
  }
  for (const l of [-.17, .17]) for (const w of [-.085, .085]) part(board(l, -.06, w - .012), board(l, -.06, w + .012), .042, .042, WHEEL, WHEEL_DARK);

  // The rider, facing sideways, with his head turned to where he is going
  const body = lerp(1.1, 2.95, who.facing), head_ = who.facing * 2.95 + grab * .75;
  const at = (x, y, z, yaw = body) => put(x * Math.cos(yaw) + z * Math.sin(yaw), y, z * Math.cos(yaw) - x * Math.sin(yaw));
  const sole = deck + .095 + float * .13, crouch = clamp(who.squash, -.1, .5) * .12 + (1 - still) * .025 + grab * .08;
  const hips = sole + .21 - crouch + (still ? 0 : Math.sin(who.stride * .5) * .006), chest = hips + .2 - crouch * .4 - grab * .03;
  const tilt = lerp(.05, 0, still) + grab * .09;
  part(at(0, hips + .055, 0), at(0, chest, tilt), .19, .145);
  for (const s of [-1, 1]) {
    const l = -s * .18, y = sole + l * Math.sin(who.pitch) * .8; // feet follow the board's slope
    const foot = w => put(w * Math.cos(way) + l * Math.sin(way), y, l * Math.cos(way) - w * Math.sin(way));
    const hip = at(s * .11, hips, 0), ankle = foot(0), out = at(s * .15, 0, .06 + crouch), mid = at(s * .15, 0, 0);
    const knee = hip.map((v, i) => (v + ankle[i]) / 2 + out[i] - mid[i]);
    part(hip, knee, .08, .074);
    part(knee, ankle, .074, .062);
    part(ankle, foot(.085), .062, .07);
    // Arms out for balance, higher in the air
    const wave = s < 0 ? who.facing : 0, w = Math.sin(who.t * 7) * .05; // says hello on the start screen
    const high = who.leap * .1 + float * .07 + (still ? 0 : Math.sin(who.stride * .5 + s) * .015), down = still * (1 - wave);
    const sh = chest - .01, sx = s * .155;
    const elbow = [sx + s * lerp(.095, .05, down), sh - lerp(.045, .09, down) + high * .5, tilt + .02];
    const hand = [elbow[0] + s * lerp(lerp(.085, .01, down), .06 + w, wave), elbow[1] + lerp(lerp(.01, -.09, down) + high, .11, wave), elbow[2] + .03];
    let bend = at(...elbow), palm = at(...hand);
    if (s > 0 && grab > .01) { // the back hand reaches down for the edge of the board
      const edge = board(-.03, .02, .15), out = at(.2, sh - .16, tilt + .2);
      palm = palm.map((v, i) => lerp(v, edge[i], grab));
      bend = bend.map((v, i) => lerp(v, out[i], grab));
    } else if (grab > .01) { // and the other one flies up
      const high_ = at(sx - .15, sh + .06, tilt), top = at(sx - .26, sh + .24, tilt);
      bend = bend.map((v, i) => lerp(v, high_[i], grab));
      palm = palm.map((v, i) => lerp(v, top[i], grab));
    }
    part(at(sx, sh, tilt), bend, .056, .052);
    part(bend, palm, .052, .068);
  }

  const hy = chest + .3 + (still ? Math.sin(who.t * 2.5) * .008 : 0), hz = .03 + grab * .05;
  const head = (x, y, z) => at(x, hy + y, hz + z, head_);
  part(head(0, -.03, 0), head(0, .03, 0), .245, .275);
  const sway = still ? Math.sin(who.t * 2.5) * .01 : Math.sin(who.stride) * .012 - who.pitch * .05;
  for (const s of [-1, 1]) {
    const tip = head(s * .2, .44 + sway, -.03 - Math.abs(sway));
    part(head(s * .11, .25, 0), tip, .026, .022);
    part(tip, tip, .058, .058);
  }
  const outlined = parts.length;
  for (const s of [-1, 1]) {
    part(head(s * .085, -.045, .205), head(s * .135, .055, .175), .062, .078, INK);
    part(head(s * .15, .085, .245), head(s * .15, .085, .245), .018, .018, WHITE);
  }
  part(head(-.035, -.128, .228), head(.035, -.128, .228), .03, .03, INK);
  part(head(-.012, -.137, .245), head(.012, -.137, .245), .02, .02, PINK);

  gl.bindVertexArray(ballVao);
  gl.enable(gl.CULL_FACE);
  const paint = () => {
    gl.cullFace(gl.FRONT);
    parts.slice(0, outlined).forEach(p => {
      use(stick3d, { ...frame, ...p, uFat: .017, uLit: INK, uShade: INK, uSee: ghost ? .6 : 1 });
      gl.drawArrays(gl.TRIANGLES, 0, ballMesh.length / 3);
    });
    gl.cullFace(gl.BACK);
    for (const p of parts) {
      use(stick3d, { ...frame, ...p, uFat: 0, uSee: ghost ? .6 : 1 });
      gl.drawArrays(gl.TRIANGLES, 0, ballMesh.length / 3);
    }
  };
  if (ghost) { // others are see-through: find their nearest surface first, then tint just that
    gl.colorMask(false, false, false, false);
    paint();
    gl.colorMask(true, true, true, true);
    gl.enable(gl.BLEND);
    gl.depthFunc(gl.LEQUAL);
    paint();
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
  } else paint();
  gl.disable(gl.CULL_FACE);
}

// ---------- Input ----------

function press(turn = true) { // jump, or start
  if (race.on && g.mode !== 'run' || solo.busy) return;
  if (g.mode === 'run') {
    if (turn) trySpecial('spin'); // jump again in the air: a 360
    g.buffer = .13;
    g.hold = true;
  }
  else if (g.mode === 'ready' || g.over > .5) {
    const { facing } = g; // he turns round as he sets off
    reset('run');
    g.facing = facing;
    solo.started?.();
  }
}
function release() { g.hold = false; }

const SIDES = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
const JUMPS = ['Space', 'ArrowUp', 'KeyW', 'Enter'];
// With two players the left one has WASD and the right one the arrow keys; the rest starts a race
function takeTurn(code) {
  if (!race.views) return true;
  const n = code.startsWith('Arrow') ? 1 : /^Key[WASD]$/.test(code) ? 0 : -1;
  if (n >= 0) play(race.views[n].state);
  return n >= 0;
}
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || menuOpen() || e.target.closest?.('#menu, .panel')) return;
  const s = SIDES[e.code], down = e.code === 'ArrowDown' || e.code === 'KeyS';
  if (!s && !down && !JUMPS.includes(e.code)) return;
  e.preventDefault();
  if (e.repeat) return;
  if (!takeTurn(e.code)) return race.start();
  if (down) return trySpecial('back');
  if (s) { g.keys[s] = true; g.steer = s; g.turned = 0; } else press();
});
addEventListener('keyup', e => {
  if (!takeTurn(e.code)) return;
  const s = SIDES[e.code];
  if (s) g.keys[s] = false;
  if (s && s === g.steer) g.steer = g.keys[-s] ? -s : 0; // the other one may still be held
  if (JUMPS.includes(e.code)) release();
});
addEventListener('blur', () => { for (const who of race.views?.map(v => v.state) || [g]) { who.steer = 0; who.hold = false; who.keys = { '-1': false, 1: false }; } });

// Touch: the right half of the screen steers, the left half jumps, each with its own finger.
// Right: a joystick; the further it is pushed, the faster he slides. Left: touch to jump, hold to
// go further. In the air a tap is a 360, a swipe down a backflip and a swipe up a board grab.
const REACH = 48; // how far the knob moves, in pixels
const CALM = .85; // full push, as a part of the speed that the arrow keys give
const stickEl = document.getElementById('stick'), knob = stickEl.firstElementChild;
function moveStick(x) {
  let dx = x - steerer.x;
  if (Math.abs(dx) > REACH) { steerer.x = x - Math.sign(dx) * REACH; dx = Math.sign(dx) * REACH; } // trails along, so turning back is instant
  knob.style.transform = `translateX(${dx}px)`; // only sideways counts, so only sideways shows
  const push = dx / REACH;
  // Gentle near the middle, for small corrections
  steerer.push = Math.abs(push) < .1 ? 0 : Math.sign(push) * Math.abs(push) ** 1.5 * CALM;
  g.steer = steerer.push;
}
function takeStick(e) {
  const rest = stickEl.getBoundingClientRect();
  const x = rest.x + rest.width / 2, y = rest.y + rest.height / 2;
  const on = Math.hypot(e.clientX - x, e.clientY - y) < rest.width * .7;
  steerer = on ? { id: e.pointerId, x, y } : { id: e.pointerId, x: e.clientX, y: e.clientY }; // beside it: it comes to the thumb
  stickEl.style.transform = on ? '' : `translate(${e.clientX - x}px, ${e.clientY - y}px)`;
  stickEl.classList.add('held');
  moveStick(e.clientX);
}
function dropStick() {
  steerer = null;
  g.steer = 0;
  stickEl.style.transform = knob.style.transform = '';
  stickEl.classList.remove('held');
}
let steerer = null, jumper = null;
canvas.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); // no zoom or magnifier
for (const type of ['contextmenu', 'selectstart']) // some phones start these on a long press anyway
  addEventListener(type, e => { if (!e.target.closest?.('input')) e.preventDefault(); });
canvas.addEventListener('pointerdown', e => {
  if (race.views) return race.start();
  const running = g.mode === 'run';
  if (!running) press();
  if (e.clientX >= innerWidth / 2 && !steerer) takeStick(e); // a second finger there jumps
  else if (running) {
    jumper = { id: e.pointerId, y: e.clientY, at: e.timeStamp, jumps: g.jumps, air: !g.ground, swiped: false };
    press(false);
  }
});
addEventListener('pointermove', e => {
  if (e.pointerId === steerer?.id) return moveStick(e.clientX);
  if (g.mode !== 'run') return;
  if (e.pointerId === jumper?.id && !jumper.swiped && Math.abs(e.clientY - jumper.y) > 40) {
    jumper.swiped = true;
    if (e.clientY > jumper.y) trySpecial('back');
    else if (!g.ground) g.grabFor = .5;
  }
});
const letGo = tapped => e => {
  if (e.pointerId === steerer?.id) dropStick();
  else if (e.pointerId === jumper?.id) {
    // A quick tap that began in the air and did not become the next jump
    if (tapped && jumper.air && !jumper.swiped && jumper.jumps === g.jumps && e.timeStamp - jumper.at < 300) trySpecial('spin');
    jumper = null;
    release();
  }
};
addEventListener('pointerup', letGo(true));
addEventListener('pointercancel', letGo(false));
for (const type of ['touchend', 'touchcancel']) addEventListener(type, e => { // nothing left on the screen: forget all fingers
  if (e.touches.length) return;
  if (steerer) dropStick();
  if (jumper) { jumper = null; release(); }
});

// ---------- Loop ----------

addEventListener('resize', resize);
resize();
reset('ready');

function drawViews() {
  const wide = canvas.width / race.views.length;
  race.views.forEach((v, i) => {
    play(v.state);
    gl.viewport(Math.round(i * wide), 0, Math.round(wide), canvas.height);
    draw();
  });
}

let last = performance.now(), slow = 0;
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, .05);
  // Use the screen's full sharpness, unless the device cannot keep up
  slow = clamp(slow + (now - last > 24 && now - last < 200 ? 1 : -.5), 0, 60);
  if (slow === 60 && Math.min(sharpest, devicePixelRatio || 1) > 1) { sharpest = Math.max(1, Math.min(sharpest, devicePixelRatio || 1) - .5); slow = 0; resize(); }
  last = now;
  if (menuOpen() && (!race.on || race.views)) return requestAnimationFrame(frame); // paused
  const move = () => { for (let left = dt; left > 1e-6; left -= 1 / 120) step(Math.min(left, 1 / 120)); };
  if (race.views) {
    for (const v of race.views) { play(v.state); move(); }
    race.frame(dt);
    for (const v of race.views) { play(v.state); animate(dt); }
    drawViews();
  } else {
    move();
    race.frame?.(dt);
    animate(dt);
    draw();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

export { step, animate, draw, drawViews, press, release, side, speedAt }; // handy for testing
export const state = () => g;

const visit = () => {
  if (/^#race/.test(location.hash)) import('./race.js');
  else if (location.hash === '#duo' && !coarse) import('./duo.js');
  else if (firebaseConfig && !race.on) import('./board.js').then(board => { if (location.hash === '#top') board.open(); });
};
addEventListener('hashchange', visit);
visit();
