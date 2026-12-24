// Planet puzzle: a deck of 81 planets, one for every mix of colour, rings, stars and fill.
// Three neighbours in a straight line are a set when each property is all alike or all different.
import { menuOpen } from './menu.js';

const ROWS = 3, COLS = 4; // on upright screens the page lays this out turned a quarter
const POINTS = 10;
const COLORS = [['orange', '#ff8a2b'], ['blue', '#4f8dff'], ['mint', '#a4f5c4']];
const FILLS = ['solid', 'striped', 'hollow'];
const PROPERTIES = ['Colours', 'Rings', 'Stars', 'Fills'];

// ---------- Rules ----------

// A card is a number from 0 to 80; its four base-3 digits are its properties.
const traits = id => [id % 3, Math.floor(id / 3) % 3, Math.floor(id / 9) % 3, Math.floor(id / 27)];
const cardOf = t => t[0] + 3 * t[1] + 9 * t[2] + 27 * t[3];
const THIRD = Array.from({ length: 81 * 81 }, (_, i) => { // the one card that completes a pair
  const p = traits(Math.floor(i / 81)), q = traits(i % 81);
  return cardOf(p.map((v, k) => (6 - v - q[k]) % 3));
});
const third = (a, b) => THIRD[a * 81 + b];
const isSet = (a, b, c) => third(a, b) === c;

const LINES = []; // every three neighbouring places in a row, column or diagonal
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const er = r + 2 * dr, ec = c + 2 * dc;
    if (er < ROWS && ec >= 0 && ec < COLS) LINES.push([0, 1, 2].map(i => (r + i * dr) * COLS + c + i * dc));
  }
const setLines = board => LINES.filter(l => l.every(p => board[p] !== null) && isSet(...l.map(p => board[p])));

const shuffle = list => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};
const pick = list => list[Math.floor(Math.random() * list.length)];

function setsIn(cards) {
  const has = new Set(cards), found = [];
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
    const c = third(cards[i], cards[j]);
    if (c > Math.max(cards[i], cards[j]) && has.has(c)) found.push([cards[i], cards[j], c]);
    else if (has.has(c) && cards.indexOf(c) > j) found.push([cards[i], cards[j], c]);
  }
  const seen = new Set();
  return found.filter(s => { const k = [...s].sort((a, b) => a - b).join(); return !seen.has(k) && seen.add(k); });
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

// Near the end some sets would leave cards that can never all be cleared. This judges a board by
// its lines: first as few such dead ends as possible, then enough sets to choose from.
const PLAN = 39;
function judge(cards) {
  const known = new Map(), planning = cards.length <= PLAN && splitUp(cards) !== null;
  const keeps = set => {
    const key = [...set].sort((a, b) => a - b).join();
    if (!known.has(key)) known.set(key, splitUp(cards.filter(c => !set.includes(c))) !== null);
    return known.get(key);
  };
  const rate = board => {
    const lines = setLines(board);
    if (!planning) return { sets: lines.length, good: lines.length, bad: 0, value: lines.length };
    const good = lines.filter(l => keeps(l.map(p => board[p]))).length;
    return { sets: lines.length, good, bad: lines.length - good, value: good ? good - 10 * (lines.length - good) : -1000 + lines.length };
  };
  rate.keeps = set => !planning || keeps(set);
  return rate;
}

// Random deals rarely hold a set in a straight line, so new cards are chosen to make some.
// Returns the filled board, or null when these places cannot be filled that way.
function refill(board, deck) {
  const empty = shuffle(board.flatMap((c, p) => c === null ? [p] : [])).slice(0, deck.length);
  const wanted = Math.random() < .6 ? 2 : 3;
  const rate = judge([...board.filter(c => c !== null), ...deck]);
  let best = null, most = -Infinity;
  for (let i = 0; i < 250 && most < wanted; i++) {
    const next = [...board], pool = new Set(deck);
    const put = (p, c) => { next[p] = c; pool.delete(c); };
    for (const line of shuffle([...LINES]).slice(0, 5)) { // plant sets where they fit
      const open = line.filter(p => next[p] === null && empty.includes(p));
      const known = line.filter(p => next[p] !== null).map(p => next[p]);
      if (!open.length || open.length + known.length < 3 || (open.length === 3 && empty.length === 3)) continue;
      while (known.length < 2) known.push(pick([...pool].filter(c => !known.includes(c))));
      const c = third(...known);
      if (!pool.has(c) || known.includes(c)) continue;
      const cards = [...known.slice(3 - open.length), c];
      open.forEach((p, k) => put(p, cards[k]));
    }
    const rest = shuffle([...pool]);
    for (const p of empty) if (next[p] === null) put(p, rest.pop());
    const { sets, value } = rate(next);
    if (sets && value > most) { best = next; most = value; }
  }
  return best;
}

// Lay the same cards out again with a set in a line. Prefers sets that let you clear everything.
function rearrange(cards, deck = []) {
  const all = setsIn(cards);
  if (!all.length) return null;
  const rate = judge([...cards, ...deck]), useful = all.filter(rate.keeps);
  const goal = useful.length ? useful : all;
  let best = null, most = -Infinity;
  for (let i = 0; i < 80 && most < Math.min(2, goal.length); i++) {
    const next = Array(ROWS * COLS).fill(null), used = new Set();
    for (const set of shuffle([...goal])) {
      const line = pick(LINES);
      if (line.some(p => next[p] !== null) || set.some(c => used.has(c))) continue;
      const order = shuffle([...set]);
      line.forEach((p, k) => { next[p] = order[k]; used.add(order[k]); });
    }
    const rest = shuffle(cards.filter(c => !used.has(c)));
    for (const p of shuffle([...next.keys()])) if (next[p] === null && rest.length) next[p] = rest.pop();
    const { sets, value } = rate(next);
    if (sets && value > most) { best = next; most = value; }
  }
  return best;
}

// The next position after a deal: { board, deck, moved } or null when no set is left anywhere.
function deal(board, deck) {
  const kept = board.filter(c => c !== null), rate = judge([...kept, ...deck]);
  const topUp = () => {
    const pool = shuffle([...deck]);
    return { next: board.map(c => c ?? pool.pop() ?? null), pool };
  };
  const filled = board.includes(null) && deck.length ? refill(board, deck) : board;
  const plain = filled && { board: filled, deck: deck.filter(c => !filled.includes(c)), moved: false };
  const state = plain ? rate(filled) : { good: 0 };
  if (state.good && !state.bad) return plain;

  // Nothing useful in a line, or a dead end on the table: move the cards about
  let second = null;
  for (let i = 0; i < 25; i++) {
    const { next, pool } = topUp(), laid = rearrange(next.filter(c => c !== null), pool);
    if (!laid) continue;
    const found = { board: laid, deck: pool, moved: true }, { good, bad } = rate(laid);
    if (good && !bad) return found;
    if (!second) second = found;
  }
  if (state.sets) return plain;
  if (second) return second;
  if (!setsIn([...kept, ...deck]).length) return null;
  for (;;) { // no set can be made with the cards on the table: swap some with the deck
    const pool = shuffle([...kept, ...deck]), laid = rearrange(pool.splice(0, ROWS * COLS), pool);
    if (laid) return { board: laid, deck: pool, moved: true };
  }
}

// ---------- Drawing ----------

const STAR = 'M0-10 2.4-2.4 10 0 2.4 2.4 0 10-2.4 2.4-10 0-2.4-2.4Z';
function planet(id) {
  const [color, rings, stars, fill] = traits(id), ink = COLORS[color][1];
  const ring = ([rx, ry], sweep) => `<path d="M${50 - rx} 50a${rx} ${ry} 0 0 ${sweep} ${2 * rx} 0" transform="rotate(-20 50 50)"/>`;
  const sizes = [[], [[40, 9]], [[34, 6], [45, 14]]][rings];
  const half = sweep => `<g fill="none" stroke="#0e1740" stroke-width="7">${sweep ? '' : sizes.map(size => ring(size, sweep)).join('')}</g>
    <g fill="none" stroke="${ink}" stroke-width="3.6">${sizes.map(size => ring(size, sweep)).join('')}</g>`;
  const body = [
    `<circle cx="50" cy="50" r="23" fill="${ink}"/><circle cx="50" cy="50" r="23" fill="url(#shine)"/>`,
    `<circle cx="50" cy="50" r="23" fill="#0e1740"/><g clip-path="url(#disc)" fill="${ink}">${
      [28, 38, 48, 58, 68].map(y => `<rect x="20" y="${y}" width="60" height="4.6"/>`).join('')}</g>
     <circle cx="50" cy="50" r="22" fill="none" stroke="${ink}" stroke-width="3"/>`,
    `<circle cx="50" cy="50" r="21.5" fill="#0e1740" stroke="${ink}" stroke-width="4"/>`,
  ][fill];
  const star = (x, y) => `<path d="${STAR}" transform="translate(${x} ${y})" fill="#fff1dc"/>`;
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${half(1)}${body}${half(0)}${
    stars > 0 ? star(16, 16) : ''}${stars > 1 ? star(84, 84) : ''}</svg>`;
}
const count = (n, word) => `${n || 'no'} ${word}${n === 1 ? '' : 's'}`;
const describe = id => { const t = traits(id); return `${FILLS[t[3]]} ${COLORS[t[0]][0]} planet, ${count(t[1], 'ring')}, ${count(t[2], 'star')}`; };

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
  const places = ids.map(id => board.indexOf(id)).sort((a, b) => a - b);
  if (!LINES.some(l => [...l].sort((a, b) => a - b).every((p, i) => p === places[i]))) return 'Those three are not next to each other in a straight line.';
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
    if (next.moved) say('The planets moved around to line up a new set.');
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
  try { best = JSON.parse(localStorage.getItem('puzzle-best')); } catch {}
  const better = !best || left < best.left || (left === best.left && elapsed < best.time);
  if (better) try { localStorage.setItem('puzzle-best', JSON.stringify({ left, time: elapsed })); } catch {}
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
  say('Pick three planets in a row.');
  show();
}

function welcome() {
  const sample = [[0, 1, 0, 0], [1, 1, 1, 1], [2, 1, 2, 2]].map(cardOf);
  box.innerHTML = `
    <h1>Planet puzzle</h1>
    <p>Find three planets next to each other in a straight line. Diagonal counts too.</p>
    <p>Look at colour, rings, stars and fill. For each one, the three planets must be all the same or all different.</p>
    <div class="sample">${sample.map(planet).join('')}</div>
    <p>A set: same number of rings, and different colours, stars and fills.</p>
    <p>Clear all 81 cards as fast as you can. There is always a set to find.</p>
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

export { deal, setLines, setsIn, splitUp, traits, isSet, LINES }; // handy for testing
export const state = () => ({ board, deck, points, elapsed, playing, busy });
