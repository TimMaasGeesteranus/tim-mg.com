// The all-time leaderboard for playing alone.
import { solo, race, state, reset } from './runner.js';
import { TOP, topScores, saveScore } from './net.js';

const message = document.getElementById('message');
const panel = document.body.appendChild(document.createElement('section'));
panel.id = 'board';
panel.className = 'panel';
panel.hidden = true;

let scores = null; // the top ten, or null while unknown
let mine = '', name = '';
try { mine = localStorage.getItem('board-id') || ''; name = localStorage.getItem('race-name') || ''; } catch {}
const fetchScores = async () => { try { scores = await topScores(); } catch (err) { console.warn(err.message); } };

const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};
const button = (text, onclick, quiet) => el('button', { type: 'button', textContent: text, onclick, className: quiet ? 'quiet' : '' });
function show(low, ...children) {
  panel.classList.toggle('low', low);
  panel.hidden = !children.length;
  panel.replaceChildren(...children);
}
const hide = () => { solo.busy = false; show(false); };
const list = () => scores.length
  ? el('ol', {}, ...scores.map((s, i) => el('li', { value: i + 1, className: s.id === mine ? 'you' : '' },
      el('span', { textContent: s.name }), el('b', { textContent: `${s.d} m` }))))
  : el('p', { textContent: 'Nobody is on it yet. Be the first!' });

function again() {
  hide();
  reset('run');
  solo.started();
}

function askName(d, place) {
  solo.busy = true;
  message.classList.remove('on');
  const input = el('input', { value: name, maxLength: 12, autocomplete: 'nickname', enterKeyHint: 'done' });
  const trouble = el('p', { hidden: true, role: 'alert' });
  const save = button('Put me on the leaderboard', async () => {
    const chosen = input.value.trim();
    if (!chosen) return input.focus();
    save.disabled = true;
    save.textContent = 'Saving…';
    try {
      mine = await saveScore(chosen, d);
      name = chosen;
      try { localStorage.setItem('board-id', mine); localStorage.setItem('race-name', name); } catch {}
      scores = [...scores.filter(s => s.id !== mine), { id: mine, name, d }].sort((a, b) => b.d - a.d).slice(0, TOP);
      await fetchScores();
      show(false, el('h2', { textContent: 'All-time top ten' }), list(), button('Run again', again));
    } catch (err) {
      console.error(err);
      save.disabled = false;
      save.textContent = 'Try again';
      trouble.hidden = false;
      trouble.textContent = 'Your score could not be saved. Check your internet and try again.';
    }
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') save.click(); });
  show(false, el('h2', { textContent: place === 1 ? 'A new all-time record!' : `Number ${place} of all time!` }),
    el('p', { textContent: `You made it ${d} m through space.` }), el('label', {}, 'Your name', input), trouble, save, button('Skip', again, true));
}

solo.started = () => { hide(); fetchScores(); };
solo.finished = d => {
  if (!scores) return;
  const own = scores.find(s => s.id === mine), others = scores.filter(s => s !== own);
  const place = others.filter(s => s.d >= d).length + 1;
  if (d > 0 && place <= TOP && !(own && own.d >= d)) askName(d, place);
  else show(true, el('h2', { textContent: 'All-time top ten' }), list());
};

// From the menu
export async function open() {
  if (race.on) return;
  if (state().mode !== 'ready') reset('ready');
  solo.busy = true;
  message.classList.remove('on');
  const close = button('Play', () => { history.replaceState(null, '', location.pathname); again(); });
  const title = el('h2', { textContent: 'All-time top ten' });
  show(false, title, el('p', { textContent: 'Loading…' }));
  await fetchScores();
  if (solo.busy) show(false, title, scores ? list() : el('p', { textContent: 'The leaderboard cannot be reached right now.' }), close);
}

fetchScores();
