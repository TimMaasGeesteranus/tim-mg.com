// The start screen: any key or tap plays alone, two buttons lead elsewhere.
import { solo, race, state } from './runner.js';
import { firebaseConfig } from './firebase-config.js';
import { el, button, goHome } from './ui.js';

const coarse = matchMedia('(pointer: coarse)').matches;
const message = document.getElementById('message');
const board = firebaseConfig && !/^#(race|duo)/.test(location.hash) ? import('./board.js') : null;

const buttons = message.appendChild(el('div', { className: 'choices', hidden: true },
  button('Leaderboard', async () => (await board)?.open()),
  button('Multiplayer', () => { if (coarse) location.hash = 'race'; else sameOrApart(); })));

// Shown with the title, before a run and after one
(function look() {
  const { mode } = state();
  buttons.hidden = race.on || solo.busy || !message.classList.contains('on') || mode === 'run';
  requestAnimationFrame(look);
})();

const panel = document.body.appendChild(el('section', { className: 'panel', hidden: true }));
function sameOrApart() { // on a computer: one keyboard for two, or a device each
  solo.busy = true;
  message.classList.remove('on');
  const go = to => () => { panel.hidden = true; solo.busy = false; location.hash = to; };
  panel.replaceChildren(
    el('h2', { textContent: 'Multiplayer' }),
    el('p', { textContent: 'How do you want to play?' }),
    button('Together on this screen', go('duo')),
    button('Each on your own device', go('race')),
    button('Back', () => { panel.hidden = true; solo.busy = false; message.classList.add('on'); }, true));
  panel.hidden = false;
}

function visit() {
  if (/^#race/.test(location.hash)) import('./race.js');
  else if (location.hash === '#duo' && !coarse) import('./duo.js');
}
// Once racing, going back or following another link starts afresh
addEventListener('hashchange', () => race.on ? location.reload() : visit());
addEventListener('keydown', e => { if (e.key === 'Escape' && (race.on || state().mode !== 'ready' || solo.busy)) goHome(); });
visit();
