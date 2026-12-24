// Planet puzzle: a deck of 81 planets, one for every mix of colour, rings, size and fill.
// Any three cards are a set when each property is all alike or all different.
import { menuOpen } from './menu.js';

const ROWS = 3, COLS = 4; // on upright screens the page lays this out turned a quarter
const POINTS = 10;
const COLORS = [['orange', '#ff8a2b'], ['blue', '#4f8dff'], ['mint', '#a4f5c4']];
const FILLS = ['solid', 'striped', 'hollow'];
const SIZES = ['small', 'medium', 'large'];
const PROPERTIES = ['Colours', 'Rings', 'Sizes', 'Fills'];

// ---------- Rules ----------

// A card is a number from 0 to 80; its four base-3 digits are its properties.
const traits = id => [id % 3, Math.floor(id / 3) % 3, Math.floor(id / 9) % 3, Math.floor(id / 27)];
const cardOf = t => t[0] + 3 * t[1] + 9 * t[2] + 27 * t[3];
const THIRD = Array.from({ length: 81 * 81 }, (_, i) => { // the one card that completes a pair
  const p = traits(Math.floor(i / 81)), q = traits(i % 81);
  return cardOf(p.map((v, k) => (6 - v - q[k]) % 3));
});
const third = (a, b) => THIRD[a * 81 + b];

const shuffle = list => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};

function setsIn(cards) {
  const has = new Set(cards), found = [];
  for (const a of cards) for (const b of cards) if (a < b) {
    const c = third(a, b);
    if (c > b && has.has(c)) found.push([a, b, c]);
  }
  return found;
}

// Split all cards into sets, or null when that is impossible (or takes too long to find out).
// Always continues with the card that has the fewest sets left, which finds dead ends early.
function splitUp(cards, budget = { n: 600 }) {
  if (!cards.length) return [];
  if (budget.n-- < 0) return null;
  const has = new Set(cards);
  let fewest = null;
  for (const a of cards) {
    const pairs = [];
    for (const b of cards) if (b !== a) { const c = third(a, b); if (c > b && has.has(c)) pairs.push([a, b, c]); }
    if (!pairs.length) return null;
    if (!fewest || pairs.length < fewest.length) fewest = pairs;
    if (fewest.length === 1) break;
  }
  for (const set of fewest) {
    const others = splitUp(cards.filter(c => !set.includes(c)), budget);
    if (others) return [set, ...others];
  }
  return null;
}

// The next position after a deal: { board, deck, swapped }, or null when no set is left anywhere.
// New cards always leave a set on the table. Near the end some sets would leave cards that can
// never all be cleared, so the dealer looks for new cards that avoid such dead ends.
const PLAN = 39;
function deal(board, deck) {
  const kept = board.filter(c => c !== null), all = [...kept, ...deck];
  if (!setsIn(all).length) return null;
  const planning = all.length <= PLAN && splitUp(all) !== null, known = new Map();
  const deadEnd = set => {
    const key = set.join();
    if (!known.has(key)) known.set(key, splitUp(all.filter(c => !set.includes(c))) === null);
    return known.get(key);
  };
  const wanted = 1 + Math.floor(Math.random() * 3);
  let best = null, least = Infinity;
  for (let i = 0; i < (deck.length ? 200 : 1) && least > 0; i++) {
    const pool = shuffle([...deck]), next = board.map(c => c ?? pool.pop() ?? null);
    const sets = setsIn(next.filter(c => c !== null));
    if (!sets.length) continue;
    const bad = planning ? sets.filter(deadEnd).length : 0;
    const cost = (bad === sets.length ? 100 : 0) + bad * 10 + (i < 40 ? Math.max(0, wanted - sets.length) : 0);
    if (cost < least) { best = { board: next, deck: pool, swapped: false }; least = cost; }
  }
  if (best) return best;
  if (!deck.length) return null;
  for (;;) { // no new card makes a set with these: deal a fresh table
    const pool = shuffle([...all]), next = board.map(() => pool.pop() ?? null);
    if (setsIn(next.filter(c => c !== null)).length) return { board: next, deck: pool, swapped: true };
  }
}

// ---------- Drawing ----------

const RADII = [14.5, 21, 28.5];
function planet(id) {
  const [color, rings, size, fill] = traits(id), ink = COLORS[color][1], R = RADII[size], hole = 'var(--card-color)';
  const line = [2.4, 3.2, 4][size]; // thinner lines on smaller planets
  const ring = ([a, b], sweep) => `<path d="M${50 - a * R} 50a${a * R} ${b * R} 0 0 ${sweep} ${2 * a * R} 0" transform="rotate(-20 50 50)"/>`;
  const sizes = [[], [[1.65, .4]], [[1.38, .24], [1.62, .56]]][rings];
  const half = sweep => `<g fill="none" stroke="${hole}" stroke-width="${line * 2}">${sweep ? '' : sizes.map(s => ring(s, sweep)).join('')}</g>
    <g fill="none" stroke="${ink}" stroke-width="${line}">${sizes.map(s => ring(s, sweep)).join('')}</g>`;
  const outline = `<circle cx="50" cy="50" r="${R - line / 2}" fill="none" stroke="${ink}" stroke-width="${line}"/>`;
  const bands = [-.62, -.2, .22, .64].map(y => { // each band is cut to the round shape
    const h = .1 * R, at = y * R, edge = Math.abs(at) + h, w = Math.sqrt(R * R - edge * edge);
    return `<rect x="${50 - w}" y="${50 + at - h}" width="${2 * w}" height="${2 * h}"/>`;
  }).join('');
  const body = [
    `<circle cx="50" cy="50" r="${R}" fill="${ink}"/><circle cx="50" cy="50" r="${R}" fill="url(#shine)"/>`,
    `<circle cx="50" cy="50" r="${R}" fill="${hole}"/><g fill="${ink}">${bands}</g>${outline}`,
    `<circle cx="50" cy="50" r="${R}" fill="${hole}"/>${outline}`,
  ][fill];
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${half(1)}${body}${half(0)}</svg>`;
}
const count = (n, word) => `${n || 'no'} ${word}${n === 1 ? '' : 's'}`;
const describe = id => { const t = traits(id); return `${SIZES[t[2]]} ${FILLS[t[3]]} ${COLORS[t[0]][0]} planet, ${count(t[1], 'ring')}`; };

const sky = document.getElementById('sky');
function drawSky() {
  const ratio = Math.min(devicePixelRatio || 1, 2), c = sky.getContext('2d');
  sky.width = innerWidth * ratio; sky.height = innerHeight * ratio;
  c.scale(ratio, ratio);
  c.fillStyle = '#fff1dc';
  for (let i = 0; i < innerWidth * innerHeight / 5000; i++) {
    c.globalAlpha = .2 + Math.random() * .6;
    c.beginPath();
    c.arc(Math.random() * innerWidth, Math.random() * innerHeight, .5 + Math.random(), 0, 7);
    c.fill();
  }
}
addEventListener('resize', drawSky);
drawSky();

// ---------- Game ----------

const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const buttons = new Map(); // card number -> its button
let board = [], deck = [], chosen = [], points = 0, elapsed = 0, playing = false, busy = false;

const clock = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const wait = ms => new Promise(done => setTimeout(done, calm ? 0 : ms));
const say = text => { $('say').textContent = text; };

function showNumbers() {
  $('points').textContent = points;
  $('left').textContent = deck.length + board.filter(c => c !== null).length;
  $('time').textContent = clock(elapsed);
}

// Bring the page in line with the board: cards slide to new places, new ones pop in
function show() {
  const before = new Map([...buttons].map(([id, b]) => [id, b.getBoundingClientRect()]));
  for (const [id, b] of buttons) if (!board.includes(id)) { b.remove(); buttons.delete(id); }
  let late = 0;
  board.forEach((id, p) => {
    if (id === null) return;
    let b = buttons.get(id);
    const fresh = !b;
    if (fresh) {
      b = document.createElement('button');
      b.type = 'button';
      b.className = 'card';
      b.innerHTML = planet(id);
      b.setAttribute('aria-label', describe(id));
      b.addEventListener('click', () => choose(id));
      buttons.set(id, b);
    }
    b.setAttribute('aria-pressed', false);
    b.style.setProperty('--r', Math.floor(p / COLS));
    b.style.setProperty('--c', p % COLS);
    if ($('board').children[late] !== b) $('board').insertBefore(b, $('board').children[late] || null);
    late++;
    if (calm) return;
    if (fresh) b.animate([{ transform: 'scale(0) rotate(-20deg)' }, { transform: 'none' }],
      { duration: 320, delay: before.size ? 0 : p * 35, fill: 'backwards', easing: 'cubic-bezier(.2,1.4,.5,1)' });
    else {
      const from = before.get(id), to = b.getBoundingClientRect();
      if (Math.abs(from.x - to.x) + Math.abs(from.y - to.y) > 4) b.animate(
        [{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` }, { transform: 'none' }], { duration: 500, easing: 'ease-in-out' });
    }
  });
  showNumbers();
}

function why(ids) { // what is wrong with this choice
  const bad = PROPERTIES.filter((_, i) => new Set(ids.map(id => traits(id)[i])).size === 2);
  if (!bad.length) return '';
  const names = bad.map((name, i) => i ? name.toLowerCase() : name);
  return `Not a set. ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]} must be all the same or all different.`;
}

async function choose(id) {
  if (!playing || busy) return;
  const on = !chosen.includes(id);
  chosen = on ? [...chosen, id] : chosen.filter(c => c !== id);
  buttons.get(id).setAttribute('aria-pressed', on);
  if (chosen.length < 3) return;

  busy = true;
  const picked = chosen, wrong = why(picked);
  chosen = [];
  if (wrong) {
    say(wrong);
    if (!calm) for (const c of picked) buttons.get(c).animate(
      [0, -7, 7, -5, 5, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 350 });
    await wait(350);
    for (const c of picked) buttons.get(c)?.setAttribute('aria-pressed', false);
    busy = false;
    return;
  }

  points += POINTS;
  say(`Set! ${POINTS} points.`);
  if (!calm) for (const c of picked) buttons.get(c).animate(
    [{ transform: 'scale(1.04)' }, { transform: 'scale(1.18)', offset: .35 }, { transform: 'scale(0) rotate(50deg)' }], { duration: 380, fill: 'forwards', easing: 'ease-in' });
  await wait(360);
  board = board.map(c => picked.includes(c) ? null : c);
  const next = deal(board, deck);
  if (next) {
    ({ board, deck } = next);
    if (next.swapped) say('No set was left on the table, so all planets were dealt again.');
  }
  show();
  busy = false;
  if (!next) finish();
}

const box = $('box');
box.addEventListener('cancel', e => e.preventDefault());

function finish() {
  playing = false;
  const left = deck.length + board.filter(c => c !== null).length;
  let best = null;
  try { best = JSON.parse(localStorage.getItem('puzzle-best-any')); } catch {}
  const better = !best || left < best.left || (left === best.left && elapsed < best.time);
  if (better) try { localStorage.setItem('puzzle-best-any', JSON.stringify({ left, time: elapsed })); } catch {}
  const result = (n, ms) => `${n ? `${n} cards left` : 'all cards cleared'} in ${clock(ms)}`;
  box.innerHTML = `
    <h1>${left ? 'No sets left' : 'You cleared the galaxy'}</h1>
    <p>${points} points, ${result(left, elapsed)}.</p>
    <p>${better ? 'That is your best game yet.' : `Your best: ${result(best.left, best.time)}.`}</p>
    <button type="button">Play again</button>`;
  box.querySelector('button').addEventListener('click', start);
  box.show();
}

function start() {
  if (box.open) box.close();
  board = Array(ROWS * COLS).fill(null);
  deck = shuffle([...Array(81).keys()]);
  chosen = []; points = 0; elapsed = 0; busy = false; playing = true;
  for (const b of buttons.values()) b.remove();
  buttons.clear();
  ({ board, deck } = deal(board, deck));
  say('Pick any three planets.');
  show();
}

function welcome() {
  const sample = [[0, 1, 0, 0], [1, 1, 1, 1], [2, 1, 2, 2]].map(cardOf);
  box.innerHTML = `
    <h1>Planet puzzle</h1>
    <p>Find sets of three planets. They can be anywhere on the table.</p>
    <p>Look at colour, rings, size and fill. For each one, the three planets must be all the same or all different.</p>
    <div class="sample">${sample.map(planet).join('')}</div>
    <p>A set: same number of rings, and different colours, sizes and fills.</p>
    <p>Clear the 81 cards as fast as you can. The game ends when no sets are left.</p>
    <button type="button">Start</button>`;
  box.querySelector('button').addEventListener('click', start);
  box.show();
}

let last = performance.now();
setInterval(() => {
  const now = performance.now();
  if (playing && !menuOpen() && !document.hidden) elapsed += Math.min(now - last, 1000);
  last = now;
  $('time').textContent = clock(elapsed);
}, 200);

welcome();

export { deal, setsIn, splitUp, traits }; // handy for testing
export const state = () => ({ board, deck, points, elapsed, playing, busy });
