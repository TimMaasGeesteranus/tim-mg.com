// Racing friends: a room behind a link, a shared countdown, and the others as see-through aliens.
import { firebaseConfig } from './firebase-config.js';
import { join, PLACES } from './net.js';
import { race, COLORS, reset, go, finish, follow, score, speedAt, state, startTrick, doTricks } from './runner.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0, O, 1 or I
const COUNTDOWN = 5000, SEND_EVERY = .1, SILENT = 8, IDLE = 10;

document.head.appendChild(document.createElement('style')).textContent = `
  #race { position: fixed; z-index: 5; left: 0; right: 0; top: max(4.5rem, 12vh); margin: auto; width: min(24rem, calc(100vw - 2rem));
          max-height: calc(100dvh - 6rem); overflow: auto; box-sizing: border-box; padding: 1.25rem; line-height: 1.4;
          background: #101b48; border: 2px solid #fff1dc; border-radius: 1.4rem; }
  #race[hidden] { display: none; }
  #race h2 { margin: 0 0 .6rem; font-size: 1.6rem; line-height: 1.15; }
  #race p { margin: 0 0 .8rem; }
  #race label { display: block; margin-bottom: .9rem; }
  #race input { display: block; box-sizing: border-box; width: 100%; margin-top: .3rem; padding: .65rem .8rem; font: inherit; font-size: 1.1rem;
                color: #fff1dc; background: #070b20; border: 2px solid #4a5da8; border-radius: .7rem; }
  #race ul { list-style: none; margin: 0 0 1rem; padding: 0; }
  #race li, #standings li { display: flex; align-items: center; gap: .5rem; }
  #race li { padding: .3rem 0; font-size: 1.1rem; }
  #race li b, #standings b { margin-left: auto; font-variant-numeric: tabular-nums; }
  #race i, #standings i { flex: none; width: .85em; height: .85em; border-radius: 50%; border: 2px solid #171a45; box-shadow: 0 0 0 1px #fff1dc; }
  #race button { display: block; width: 100%; margin-top: .6rem; padding: .8rem; font: inherit; font-size: 1.1rem; font-weight: 700; cursor: pointer;
                 color: #0b1533; background: #ff9142; border: 2px solid #ff9142; border-radius: .9rem; }
  #race button.quiet { color: #fff1dc; background: none; border-color: #fff1dc; }
  #race button:disabled { color: #a9b4e0; background: none; border-color: #4a5da8; cursor: default; }
  #race :focus-visible { outline: 3px solid #fff1dc; outline-offset: 2px; }
  #standings { position: fixed; right: max(.75rem, env(safe-area-inset-right)); top: max(4.5rem, env(safe-area-inset-top)); margin: 0; padding: 0;
               width: 9.5rem; list-style: none; font-size: .95rem; line-height: 1.6; pointer-events: none; text-shadow: 0 0 4px #070b20, 0 0 8px #070b20; }
  #standings .out { opacity: .6; }
  #standings span, #race li span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`;

const panel = document.body.appendChild(document.createElement('section'));
panel.id = 'race';
const standings = document.body.appendChild(document.createElement('ol'));
standings.id = 'standings';
const message = document.getElementById('message'), scoreEl = document.getElementById('score');
const say = (title, line = '') => {
  message.classList.toggle('on', Boolean(title || line));
  if (title || line) [title, line, ''].forEach((text, i) => { message.children[i].textContent = text; });
};

let code = /^#race=([A-HJ-NP-Z2-9]{5})$/.exec(location.hash.toUpperCase().replace('#RACE', '#race'))?.[1];
const invited = Boolean(code);
code ||= Array.from(crypto.getRandomValues(new Uint8Array(5)), n => LETTERS[n % 32]).join('');
let name = '';
try { name = localStorage.getItem('race-name') || ''; } catch {}

let room = null, place = null, players = {}, current = null; // current: { n, seed, at } of the latest race
let phase = 'lobby'; // lobby, countdown, run, watch, results
const others = new Map(); // place -> the alien drawn for that player
let sinceSent = 0, idle = 0, listed = '';

// ---------- Panel ----------

const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};
const dot = k => { const i = el('i'); i.style.background = COLORS[k]; return i; };
const button = (text, onclick, quiet) => el('button', { type: 'button', textContent: text, onclick, className: quiet ? 'quiet' : '' });
const show = (...children) => { panel.hidden = !children.length; panel.replaceChildren(...children); };

function welcome() {
  const input = el('input', { value: name, maxLength: 12, autocomplete: 'nickname', enterKeyHint: 'go' });
  const enter = button(invited ? 'Join the race' : 'Make a race', () => sit(input.value.trim() || 'Alien'));
  input.addEventListener('keydown', e => { if (e.key === 'Enter') enter.click(); });
  show(el('h2', { textContent: 'Race friends' }),
    el('p', { textContent: 'Everyone runs the same course at the same time. Whoever gets furthest wins.' }),
    el('label', {}, 'Your name', input), enter);
  if (!coarse()) input.focus();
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
      players: all => { players = Object.fromEntries(Object.entries(all).filter(([, p]) => p)); refresh(); },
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
      button('Try again', () => location.reload()));
  }
}

async function share(e) {
  const url = location.href, b = e.currentTarget;
  if (navigator.share && coarse()) return navigator.share({ title: 'Race me through space', url }).catch(() => {});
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

function refresh() {
  if (!room || place === null || (phase !== 'lobby' && phase !== 'results')) return;
  const list = Object.entries(players);
  const ranking = phase === 'results' ? field() : [];
  const waiting = list.length < 2;
  const row = (k, text, value) => el('li', {}, dot(k), el('span', { textContent: text }), ...(value === undefined ? [] : [el('b', { textContent: value })]));
  const top = ranking[0], tie = ranking.length > 1 && ranking[1].d === top.d;
  const begin = button(waiting ? 'Waiting for a friend…' : phase === 'results' ? 'Race again' : 'Start the race', start);
  begin.disabled = waiting;
  const link = button('Share the link', share, true);
  show(
    el('h2', { textContent: phase === 'lobby' || !top ? 'Race friends' : tie ? 'A tie!' : top.mine ? 'You win!' : `${top.name} wins!` }),
    ...(ranking.length ? [el('ul', {}, ...ranking.map(p => row(p.k, p.mine ? `${p.name} (you)` : p.name, `${p.d} m`)))]
      : [el('p', { textContent: waiting ? 'Send the link to a friend. The race can start when they are here.' : 'Everyone here? Then start.' }),
         el('ul', {}, ...list.map(([k, p]) => row(k, k === place ? `${p.name} (you)` : p.name)))]),
    ...(waiting ? [link, begin] : [begin, link]));
}

// ---------- The race ----------

const startAt = k => (Number(k) - (PLACES - 1) / 2) * .72; // side by side on the start blocks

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
    a.tricked = Boolean(flags & 12); // one trick is reported several times
  }
}

const alien = k => ({
  color: Number(k), mode: 'run', t: Number(k) * 1.7, x: startAt(k), y: 1.46, z: 0, toX: startAt(k), toY: 1.46, heardZ: 0, at: 0, quiet: 0,
  o: 0, turn: 0, theta: 0, stride: 0, leap: 0, lean: 0, squash: 0, pitch: 0, trick: null, tricked: false, facing: 0, ground: true, blocked: false,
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
      room.send([current.n, g.z.toFixed(1), g.x.toFixed(2), g.y.toFixed(2), g.o, (g.blocked ? 1 : 0) + (g.ground ? 0 : 2) + (g.trick ? g.trick.kind === 'kickflip' ? 4 : 8 : 0), Math.round(now())].join());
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
if (firebaseConfig) welcome();
else show(el('h2', { textContent: 'Race friends' }), el('p', { textContent: 'Racing is not switched on yet. It will be here soon.' }),
  button('Play alone', () => { location.href = location.pathname; }));

export const peek = () => ({ phase, place, players, current, field: field(), others, code }); // handy for testing
