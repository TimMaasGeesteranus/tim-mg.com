// Two players on one keyboard: a split screen over the same course. Left is WASD, right the arrows.
import { el, button, goHome } from './ui.js';
import { race, COLORS, reset, resize, state } from './runner.js';

const COUNTDOWN = 3;
document.head.appendChild(document.createElement('style')).textContent = `
  #duo { position: fixed; inset: 0; display: grid; grid-template-columns: 1fr 1fr; text-align: center; pointer-events: none;
         text-shadow: 0 0 4px #070b20, 0 0 10px #070b20, 0 0 20px #070b20; }
  #duo section { padding-top: max(1rem, env(safe-area-inset-top)); }
  #duo section + section { border-left: 4px solid #fff1dc; }
  #duo b { display: block; min-height: 1.2em; font-size: clamp(1.75rem, 7vmin, 3rem); line-height: 1.2; font-variant-numeric: tabular-nums; }
  #duo span { display: block; font-size: 1.1rem; font-weight: 700; }`;

const message = document.getElementById('message');
const say = (...lines) => {
  message.classList.toggle('on', lines.length > 0);
  if (lines.length) for (let i = 0; i < 3; i++) message.children[i].textContent = lines[i] || '';
};

// Before and after a race
const choices = message.appendChild(el('div', { className: 'choices' }, button('Start', () => race.start()), button('Back', goHome, true)));

const screen = document.body.insertBefore(document.createElement('div'), message);
screen.id = 'duo';
const views = [['Green', 1, 'W A S D'], ['Orange', 0, 'Arrow keys']].map(([name, color, keys]) => {
  const half = screen.appendChild(document.createElement('section'));
  const score = half.appendChild(document.createElement('b')), label = half.appendChild(document.createElement('span'));
  label.style.color = COLORS[color];
  return { name, color, keys, score, label, wins: 0, out: null, state: null };
});

let phase = 'ready', left = 0; // ready, countdown, run, done

function line() { // both on the start blocks of the same new course
  const seed = Math.floor(Math.random() * 2 ** 32);
  views.forEach((v, i) => {
    reset('ready', { seed, x: i ? .7 : -.7 });
    v.state = state();
    v.out = null;
    v.score.textContent = '';
    v.label.textContent = v.keys;
  });
}

race.on = true;
race.start = () => {
  if (phase !== 'ready' && phase !== 'done') return;
  if (phase === 'done') {
    if (left > 0) return; // a jump pressed just too late is not a restart
    line();
  }
  phase = 'countdown';
  choices.hidden = true;
  document.activeElement?.blur();
  left = COUNTDOWN;
};
race.finished = d => { views.find(v => v.state === state()).out = d; };

race.frame = dt => {
  left -= dt;
  if (phase === 'countdown') {
    if (left > 0) return say(String(Math.ceil(left)));
    phase = 'run';
    left = .7;
    say('Go!');
    for (const v of views) v.state.mode = 'run';
  } else if (phase === 'run') {
    if (left < 0 && left > -1) say();
    const [a, b] = views, alive = views.filter(v => v.out === null);
    const far = v => v.out ?? Math.floor(v.state.z / 2);
    if (alive.length === 2 || alive.length === 1 && far(alive[0]) <= Math.max(a.out ?? 0, b.out ?? 0)) return;
    const winner = far(a) === far(b) ? null : far(a) > far(b) ? a : b;
    if (winner) winner.wins++;
    for (const v of views) v.label.textContent = `${v.wins} ${v.wins === 1 ? 'win' : 'wins'}`;
    say(winner ? `${winner.name} wins!` : 'A tie!', 'Press space to race again');
    phase = 'done';
    choices.children[0].textContent = 'Race again';
    choices.hidden = false;
    left = .8;
  } else if (phase === 'done') { // the winner rolls to a stop and waves
    for (const v of views) if (v.state.mode === 'run' && v.state.ground) v.state.mode = 'ready';
  }
};

line();
race.views = views;
resize();
document.getElementById('score').textContent = '';
say('Two players', 'Same course, same time. Whoever gets furthest wins.',
  'Press space to start');

export const peek = () => ({ phase, views }); // handy for testing
