// Racing friends: a room behind a link, a shared countdown, and the others as see-through aliens.
import { el, button, goHome, colorPicker } from './ui.js';
import { firebaseConfig } from './firebase-config.js';
import { join, PLACES } from './net.js';
import { race, COLORS, COLOR_NAMES, reset, go, finish, follow, score, speedAt, state, startTrick, startSpecial, doTricks } from './runner.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0, O, 1 or I
const COUNTDOWN = 5000, SEND_EVERY = .1, SILENT = 8, IDLE = 10;

document.head.appendChild(document.createElement('style')).textContent = `
  #standings { position: fixed; right: max(.75rem, env(safe-area-inset-right)); top: max(4.5rem, env(safe-area-inset-top)); margin: 0; padding: 0;
               width: 9.5rem; list-style: none; font-size: .95rem; line-height: 1.6; pointer-events: none; text-shadow: 0 0 4px #070b20, 0 0 8px #070b20; }
  #standings .out { opacity: .6; }
  #standings span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`;

const panel = document.body.appendChild(document.createElement('section'));
panel.id = 'race';
panel.className = 'panel';
const standings = document.body.appendChild(document.createElement('ol'));
standings.id = 'standings';
const message = document.getElementById('message'), scoreEl = document.getElementById('score');
const say = (title, line = '') => {
  message.classList.toggle('on', Boolean(title || line));
  if (title || line) [title, line, ''].forEach((text, i) => { message.children[i].textContent = text; });
};

let code = /^#race=([A-HJ-NP-Z2-9]{5})$/.exec(location.hash.toUpperCase().replace('#RACE', '#race'))?.[1];
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), n => LETTERS[n % 32]).join('');
let name = '';
try { name = localStorage.getItem('race-name') || ''; } catch {}

let room = null, place = null, players = {}, current = null; // current: { n, seed, at } of the latest race
let phase = 'lobby'; // lobby, countdown, run, watch, results
const others = new Map(); // place -> the alien drawn for that player
let sinceSent = 0, idle = 0, listed = '';

// ---------- Panel ----------

const dot = k => { const i = el('i'); i.style.background = COLORS[k]; return i; };
const show = (...children) => { panel.hidden = !children.length; panel.replaceChildren(...children); };

// Make a new game, or join someone else's
function choose() {
  show(el('h2', { textContent: 'Multiplayer' }),
    el('p', { textContent: 'Everyone runs the same course at the same time. Whoever gets furthest wins.' }),
    button('Create a game', () => form('Create a game', 'Create', () => newCode())),
    button('Join a game', () => join_(true)), button('Back', goHome, true));
}
function join_(typed) { // with a link the code is known already
  if (!typed) return form('Join the game', 'Join', () => code);
  const input = el('input', { maxLength: 200, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'ABCDE' });
  form('Join a game', 'Join', () => /([A-HJ-NP-Z2-9]{5})$/.exec(input.value.trim().toUpperCase())?.[1], el('label', {}, 'Game code or link', input));
}
function form(title, action, getCode, extra) {
  const input = el('input', { value: name, maxLength: 12, autocomplete: 'nickname', enterKeyHint: 'go' });
  const trouble = el('p', { hidden: true, role: 'alert', textContent: 'That is not a game code. It has five letters or numbers.' });
  const enter = button(action, () => {
    const found = getCode();
    trouble.hidden = Boolean(found);
    if (!found) return;
    code = found;
    sit(input.value.trim() || 'Alien');
  });
  show(el('h2', { textContent: title }), ...(extra ? [extra] : []), el('label', {}, 'Your name', input), trouble, enter,
    button('Back', code ? goHome : choose, true));
  for (const field of panel.querySelectorAll('input')) field.addEventListener('keydown', e => { if (e.key === 'Enter') enter.click(); });
  if (!coarse()) panel.querySelector('input').focus();
}
const coarse = () => matchMedia('(pointer: coarse)').matches;

async function sit(chosen) {
  name = chosen;
  try { localStorage.setItem('race-name', name); } catch {}
  history.replaceState(null, '', `#race=${code}`);
  show(el('h2', { textContent: 'Connecting…' }));
  try {
    room = await join(code, name, {
      place: k => { place = k; race.color = Number(k ?? 0); },
      players: all => { players = Object.fromEntries(Object.entries(all).filter(([k, p]) => p && !Object.entries(all).some(([k2, q]) => q?.uid === p.uid && (k2 === place ? k !== place : k !== place && k2 > k)))); refresh(); },
      race: r => { current = r; if (room) begin(); },
      pos: heard,
    });
    if (place === null) throw new Error('full');
    if (current) begin();
    refresh();
  } catch (err) {
    console.error(err);
    show(el('h2', { textContent: err.message === 'full' ? 'This race is full' : 'No connection' }),
      el('p', { textContent: err.message === 'full' ? `There is room for ${PLACES} players.` : 'The race could not be reached. Check your internet and try again.' }),
      button('Try again', () => location.reload()), button('Start screen', goHome, true));
  }
}

async function share(e) {
  const url = location.href, b = e.currentTarget;
  if (navigator.share && coarse()) return navigator.share({ title: 'Space Runner: race me!', url }).catch(() => {});
  try { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; } catch { prompt('Copy this link', url); }
  setTimeout(() => { b.textContent = 'Share the link'; }, 2000);
}

// Players in the current race, best first. d: distance, out: no longer running
function field() {
  if (!current) return [];
  return Object.entries(players).filter(([, p]) => p.in === current.n).map(([k, p]) => {
    const o = others.get(k), mine = k === place;
    const silent = !mine && p.out === undefined && o && o.quiet > SILENT;
    return { k, name: p.name, mine, out: p.out !== undefined || silent,
             d: p.out ?? (mine ? score() : o ? Math.floor(Math.max(0, o.z) / 2) : 0) };
  }).sort((a, b) => b.d - a.d);
}
const racing = () => current && room.now() < current.at + 4000 || field().some(p => !p.out);

async function start() {
  try { await room.start((current?.n || 0) + 1, crypto.getRandomValues(new Uint32Array(1))[0], COUNTDOWN); } catch {} // someone else was first
}

// Picking a colour shows at once; the last one tapped wins if you change your mind quickly
let wish = null, moving = false, note = '';
const colors = colorPicker(COLORS, COLOR_NAMES, async k => {
  wish = k;
  note = '';
  refresh();
  if (moving) return;
  moving = true;
  while (wish !== null && String(wish) !== place) {
    const target = wish;
    await room.move(String(target)).catch(err => console.warn(err.message));
    if (wish !== target) continue;
    if (String(target) !== place) note = `${COLOR_NAMES[target]} is not available, pick another colour`;
    break;
  }
  wish = null;
  moving = false;
  refresh();
});
// Do not redraw the panel under a finger, that would swallow the tap
let pressed = false, waitingToDraw = false;
panel.addEventListener('pointerdown', () => { pressed = true; });
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => setTimeout(() => {
  pressed = false;
  if (waitingToDraw) refresh();
}, 80));

function refresh() {
  if (!room || place === null || (phase !== 'lobby' && phase !== 'results')) return;
  waitingToDraw = pressed;
  if (pressed) return;
  const list = Object.entries(players);
  const ranking = phase === 'results' ? field() : [];
  const waiting = list.length < 2;
  const row = (k, text, value) => el('li', {}, dot(k), el('span', { textContent: text }), ...(value === undefined ? [] : [el('b', { textContent: value })]));
  const top = ranking[0], tie = ranking.length > 1 && ranking[1].d === top.d;
  const begin = button(waiting ? 'Waiting for a friend…' : phase === 'results' ? 'Race again' : 'Start the race', start);
  begin.disabled = waiting;
  colors.update({ mine: wish ?? Number(place), taken: Object.keys(players).filter(k => k !== place).map(Number) });
  const link = button('Share the link', share, !waiting);
  show(
    el('h2', { textContent: phase === 'lobby' || !top ? 'Multiplayer' : tie ? 'A tie!' : top.mine ? 'You win!' : `${top.name} wins!` }),
    ...(ranking.length ? [el('ul', {}, ...ranking.map(p => row(p.k, p.mine ? `${p.name} (you)` : p.name, `${p.d} m`)))]
      : [el('p', { textContent: waiting ? 'Send the link to a friend, or tell them the game code. You can start when they are here.' : 'Everyone here? Then start.' }),
         el('p', { className: 'code' }, 'Game code ', el('b', { textContent: code })),
         el('ul', { className: 'names' }, ...list.map(([k, p]) => row(k, k === place ? `${p.name} (you)` : p.name)))]),
    el('p', { className: 'pick', textContent: note || 'Your colour' }), colors,
    ...(waiting ? [link, begin] : [begin, link]), button('Leave', goHome, true));
}

// ---------- The race ----------

const startAt = k => (Number(k) - (PLACES - 1) / 2) * .66; // side by side on the start blocks

function begin() {
  if (!current) return;
  const wait = current.at - now();
  others.clear();
  if (wait < 300 - COUNTDOWN && !(phase === 'countdown' || phase === 'run')) { // already going: watch
    if (phase === 'lobby') { reset('ready', { seed: current.seed }); phase = 'watch'; show(); say('', 'This race has started. You can join the next one.'); }
    return;
  }
  phase = 'countdown';
  sinceSent = idle = 0;
  reset('ready', { seed: current.seed, x: startAt(place) });
  scoreEl.textContent = '';
  show();
  room.update({ in: current.n, out: null });
}
const now = () => room.now();

function heard(all) { // where the others say they are
  for (const k in all) {
    if (k === place) continue;
    const [n, z, x, y, o, flags, at] = all[k].split(',').map(Number);
    if (!current || n !== current.n) continue;
    let a = others.get(k);
    if (!a) others.set(k, a = alien(k));
    if (at <= a.at) continue;
    const s = ((o - a.o + 5) % 4) - 1; // quarter turns since last time: -1, 0, 1 or 2
    a.turn += s * Math.PI / 2;
    Object.assign(a, { o, at, quiet: 0, toX: x, toY: y, heardZ: z, blocked: Boolean(flags & 1), ground: !(flags & 2) });
    if (flags & 12 && !a.trick && !a.tricked) startTrick(a, flags & 4 ? 'kickflip' : 'shove');
    if (flags & 48 && !a.special && !a.whirled) startSpecial(a, flags & 16 ? 'spin' : 'back');
    a.whirled = Boolean(flags & 48);
    if (flags & 64) a.grabFor = .25;
    a.tricked = Boolean(flags & 12); // one trick is reported several times
  }
}

const alien = k => ({
  color: Number(k), mode: 'run', t: Number(k) * 1.7, x: startAt(k), y: 1.46, z: 0, toX: startAt(k), toY: 1.46, heardZ: 0, at: 0, quiet: 0,
  o: 0, turn: 0, theta: 0, stride: 0, leap: 0, lean: 0, squash: 0, pitch: 0, trick: null, tricked: false, special: null, whirled: false, grab: 0, grabFor: 0, facing: 0, ground: true, blocked: false,
});

function moveOthers(dt) {
  for (const p of field()) if (!p.mine && !others.has(p.k)) others.set(p.k, alien(p.k));
  for (const [k, a] of others) {
    a.t += dt;
    a.quiet += dt;
    a.mode = phase === 'countdown' ? 'ready' : 'run';
    a.facing += ((a.mode === 'ready' ? 1 : 0) - a.facing) * (1 - Math.exp(-9 * dt));
    if (a.mode === 'ready') continue;
    // Their news is a moment old, so work out where they are by now
    const late = a.at ? Math.min(.6, Math.max(0, (now() - a.at) / 1000)) : Math.max(0, (now() - current.at) / 1000);
    const v = a.blocked || late >= .6 && a.at ? 0 : speedAt(a.heardZ), ease = 1 - Math.exp(-14 * dt);
    a.z += v * dt;
    a.z += (a.heardZ + v * late - a.z) * (1 - Math.exp(-6 * dt));
    a.lean += (Math.max(-.35, Math.min(.35, (a.toX - a.x) * Math.cos(a.theta) + (a.toY - a.y) * Math.sin(a.theta))) - a.lean) * ease;
    a.x += (a.toX - a.x) * ease;
    a.y += (a.toY - a.y) * ease;
    a.theta += (a.turn - a.theta) * (1 - Math.exp(-8 * dt));
    a.leap += ((a.ground ? 0 : 1) - a.leap) * (1 - Math.exp(-16 * dt));
    a.pitch += ((a.ground ? 0 : .15) - a.pitch) * (1 - Math.exp(-14 * dt));
    doTricks(a, dt, false);
    if (!a.blocked) a.stride += Math.min(speedAt(a.z), 26) * .62 * dt;
    if (!players[k] || players[k].in !== current.n) others.delete(k);
  }
  const out = new Set(field().filter(p => p.out).map(p => p.k));
  race.others = [...others].filter(([k]) => !out.has(k)).map(([, a]) => a);
}

function listRunners() {
  const rows = phase === 'countdown' || phase === 'run' || phase === 'watch' ? field() : [];
  const key = rows.map(p => p.k + p.d + p.out).join();
  if (key === listed) return;
  listed = key;
  standings.replaceChildren(...rows.map(p => el('li', { className: p.out ? 'out' : '' }, dot(p.k),
    el('span', { textContent: p.mine ? 'You' : p.name }), el('b', { textContent: `${p.d} m` }))));
}

race.finished = d => { // you fell, stood still too long, left the page, or won
  phase = 'watch';
  scoreEl.textContent = `${d} m`;
  players[place] = { ...players[place], in: current.n, out: d };
  room.update({ out: d });
  say('');
};

race.frame = dt => {
  if (!room || !current) return;
  const g = state();
  moveOthers(dt);
  if (phase === 'countdown') {
    const left = (current.at - now()) / 1000;
    if (left > 0) say(left > 3.2 ? 'Get ready' : String(Math.ceil(left)));
    else { phase = 'run'; go(); say('Go!'); setTimeout(() => phase === 'run' && say(''), 700); }
  } else if (phase === 'run') {
    const all = field();
    const warned = idle > IDLE / 2;
    idle = g.blocked ? idle + dt : 0;
    if (idle > IDLE / 2) say('', `Keep moving! You are out in ${Math.ceil(IDLE - idle)}`);
    else if (warned) say('');
    sinceSent += dt;
    if (sinceSent >= SEND_EVERY) {
      sinceSent = 0;
      room.send([current.n, g.z.toFixed(1), g.x.toFixed(2), g.y.toFixed(2), g.o, (g.blocked ? 1 : 0) + (g.ground ? 0 : 2) + (g.trick ? g.trick.kind === 'kickflip' ? 4 : 8 : 0) + (g.special ? g.special.kind === 'spin' ? 16 : 32 : 0) + (g.grabFor > 0 ? 64 : 0), Math.round(now())].join());
    }
    // Alone and ahead of everyone who is out: that settles it
    const rest = all.filter(p => !p.mine);
    if (idle > IDLE || rest.length && now() > current.at + 3000 && rest.every(p => p.out && p.d < score())) finish();
  }
  if (phase === 'watch') {
    const running = field().filter(p => !p.out && !p.mine);
    const lead = running.map(p => others.get(p.k)).find(Boolean);
    if (lead) { follow(lead); say('', field().some(p => p.mine) ? 'You are out. Watching the others.' : 'This race has started. You can join the next one.'); }
    else if (!racing()) {
      phase = field().length ? 'results' : 'lobby';
      say('');
      listRunners();
      refresh();
      race.others = [];
    }
  }
  listRunners();
};

// A phone that is put away stops the game, so do not keep the others waiting
document.addEventListener('visibilitychange', () => { if (document.hidden && phase === 'run') finish(); });
addEventListener('pagehide', () => room?.leave());

// ---------- Start ----------

race.on = true;
reset('ready');
say('');
scoreEl.textContent = '';
if (firebaseConfig) code ? join_() : choose();
else show(el('h2', { textContent: 'Multiplayer' }), el('p', { textContent: 'Racing is not switched on yet. It will be here soon.' }),
  button('Start screen', goHome));

export const peek = () => ({ phase, place, players, current, field: field(), others, code }); // handy for testing
