// The leaderboard for playing alone: the hundred best runs of all time, any number per player.
import { solo, race, state, reset } from './runner.js';
import { TOP, topScores, saveScore } from './net.js';

const SHORT = 10; // shown before "More"
const message = document.getElementById('message');
const panel = document.body.appendChild(document.createElement('section'));
panel.id = 'board';
panel.className = 'panel';
panel.hidden = true;

let scores = null; // best first, or null while unknown
let name = '', mine = {}; // mine: place -> when, for the runs saved from this browser
try { name = localStorage.getItem('race-name') || ''; mine = JSON.parse(localStorage.getItem('board-mine')) || {}; } catch {}
const fetchScores = async () => { try { scores = await topScores(); } catch (err) { console.warn(err.message); } };

const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};
const button = (text, onclick, quiet) => el('button', { type: 'button', textContent: text, onclick, className: quiet ? 'quiet' : '' });
function show(...children) {
  panel.hidden = !children.length;
  panel.replaceChildren(...children);
  panel.scrollTop = 0;
}
const hide = () => { solo.busy = false; show(); };
function again() {
  hide();
  reset('run');
  solo.started();
}

// The top ten with a button for the rest; a run further down is shown below the ten
function list(latest) {
  const box = el('div');
  const row = (s, i) => el('li', { value: i + 1, className: s.id === latest || mine[s.id] === s.at ? 'you' : '' },
    el('span', { textContent: s.name }), el('b', { textContent: `${s.d} m` }));
  const fill = all => {
    if (!scores.length) return box.replaceChildren(el('p', { textContent: 'Nobody is on it yet. Be the first!' }));
    const rows = scores.slice(0, all ? TOP : SHORT).map(row), at = scores.findIndex(s => s.id === latest);
    if (!all && at >= SHORT) rows.push(el('li', { className: 'gap', textContent: '…' }), row(scores[at], at));
    box.replaceChildren(el('ol', {}, ...rows),
      ...(scores.length > SHORT ? [button(all ? 'Less' : 'More', () => { fill(!all); panel.scrollTop = 0; }, true)] : []));
  };
  fill(false);
  return box;
}

function askName(d, place) {
  const input = el('input', { value: name, maxLength: 12, autocomplete: 'nickname', enterKeyHint: 'done' });
  input.addEventListener('focus', () => { solo.busy = true; });
  input.addEventListener('blur', () => { if (!save.disabled) solo.busy = false; });
  const trouble = el('p', { hidden: true, role: 'alert' });
  const save = button('Put it on the leaderboard', async () => {
    const chosen = input.value.trim();
    if (!chosen) return input.focus();
    save.disabled = solo.busy = true;
    save.textContent = 'Saving…';
    try {
      const id = await saveScore(chosen, d);
      name = chosen;
      await fetchScores();
      if (id) mine[id] = scores.find(s => s.id === id)?.at;
      try { localStorage.setItem('race-name', name); localStorage.setItem('board-mine', JSON.stringify(mine)); } catch {}
      if (id) show(el('h2', { textContent: `Number ${scores.findIndex(s => s.id === id) + 1} of all time` }), list(id), button('Run again', again));
      else tooLow();
      solo.busy = false;
    } catch (err) {
      console.error(err);
      save.disabled = solo.busy = false;
      save.textContent = 'Try again';
      trouble.hidden = false;
      trouble.textContent = 'Your run could not be saved. Check your internet and try again.';
    }
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') save.click(); });
  show(el('h2', { textContent: place === 1 ? 'A new all-time record!' : `Number ${place} of all time` }),
    el('p', { textContent: message.children[1].textContent }), // the distance and your best
    el('label', {}, 'Your name', input), trouble, save, button('Run again', again, true));
}

function tooLow() {
  show(el('h2', { textContent: `Not in the top ${TOP}` }),
    el('p', { textContent: `${message.children[1].textContent}. You need more than ${scores.at(-1).d} m, so this run is not saved.` }),
    list(), button('Run again', again));
}

solo.started = () => { hide(); fetchScores(); };
solo.finished = d => {
  if (!scores || d < 1) return;
  message.classList.remove('on');
  // For a moment, so that a last jump does not start the next run
  solo.busy = true;
  setTimeout(() => { if (document.activeElement?.tagName !== 'INPUT') solo.busy = false; }, 1000);
  const place = scores.filter(s => s.d >= d).length + 1;
  place <= TOP ? askName(d, place) : tooLow();
};

// From the menu
export async function open() {
  if (race.on) return;
  if (state().mode !== 'ready') reset('ready');
  solo.busy = true;
  message.classList.remove('on');
  const close = button('Play', () => { history.replaceState(null, '', location.pathname); again(); });
  const title = el('h2', { textContent: 'All-time leaderboard' });
  show(title, el('p', { textContent: 'Loading…' }));
  await fetchScores();
  if (solo.busy) show(title, scores ? list() : el('p', { textContent: 'The leaderboard cannot be reached right now.' }), close);
}

fetchScores();
