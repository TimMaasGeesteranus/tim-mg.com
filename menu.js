// The game menu in the top left corner, shared by every page.
import { firebaseConfig } from './firebase-config.js';

const GAMES = [
  { name: 'Play alone', note: 'How far can you get?', page: './' },
  firebaseConfig
    ? { name: 'Race friends', note: 'Same course, same time', page: './#race' }
    : { name: 'Race friends', note: 'Coming soon' },
  ...(firebaseConfig ? [{ name: 'Leaderboard', note: 'The all-time top ten', page: './#top' }] : []),
];

document.head.appendChild(document.createElement('style')).textContent = `
  #menu { position: fixed; z-index: 10; left: max(.75rem, env(safe-area-inset-left));
          top: max(.75rem, env(safe-area-inset-top)); font-size: 1rem; }
  #menu button { display: grid; place-items: center; width: 2.9rem; height: 2.9rem; padding: 0; cursor: pointer;
                 color: #fff1dc; background: #101b48; border: 2px solid #fff1dc; border-radius: .8rem; }
  #menu ul { list-style: none; margin: .5rem 0 0; padding: .4rem; width: max-content; max-width: calc(100vw - 1.5rem);
             box-sizing: border-box; background: #101b48; border: 2px solid #fff1dc; border-radius: .9rem; }
  #menu a { display: block; padding: .7rem .9rem; border-radius: .6rem; color: #fff1dc; text-decoration: none; font-weight: 700; }
  #menu small { display: block; margin-top: .15rem; font-size: .9rem; font-weight: 400; }
  #menu a[href]:hover { background: #2456c7; }
  #menu a[aria-disabled] { color: #a9b4e0; }
  #menu a[aria-current] { background: #ff9142; color: #0b1533; }
  #menu :focus-visible { outline: 3px solid #ff9142; outline-offset: 2px; }
  #menu a[aria-current]:focus-visible { outline-color: #fff1dc; }`;

const here = /puzzle(\.html)?$/.test(location.pathname) ? -1 : location.hash.startsWith('#race') ? 1 : 0;
const nav = document.createElement('nav');
nav.id = 'menu';
nav.innerHTML = `
  <button type="button" aria-label="Games" aria-expanded="false" aria-controls="games">
    <svg width="22" height="22" viewBox="0 0 22 22" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M3 5h16M3 11h16M3 17h16"/></svg>
  </button>
  <ul id="games" hidden>${GAMES.map((game, i) =>
    `<li><a${game.page ? ` href="${game.page}"` : ' aria-disabled="true"'}${i === here ? ' aria-current' : ''}>${game.name}<small>${game.note}</small></a></li>`).join('')}</ul>`;
document.body.prepend(nav);

const button = nav.querySelector('button'), list = nav.querySelector('ul');
export const menuOpen = () => !list.hidden; // games pause while this is true
function toggle(open) {
  list.hidden = !open;
  button.setAttribute('aria-expanded', open);
}
button.addEventListener('click', () => {
  toggle(list.hidden);
  if (list.hidden) button.blur(); // so the space bar goes back to the game
});
list.addEventListener('click', e => {
  const link = e.target.closest('a');
  if (!link?.href) return;
  const to = link.getAttribute('href'), inRace = location.hash.startsWith('#race');
  if (link.hasAttribute('aria-current') && to !== './#top') e.preventDefault();
  else if (inRace || to === './' && location.hash) { // leaving a race, or starting over: load afresh
    e.preventDefault();
    history.replaceState(null, '', to === './' ? location.pathname : to);
    location.reload();
    return;
  } else if (to === location.hash.replace('#', './#')) dispatchEvent(new Event('hashchange')); // open it again
  if (to !== './#top') for (const a of list.querySelectorAll('a')) a.toggleAttribute('aria-current', a === link);
  toggle(false);
  link.blur();
});
addEventListener('pointerdown', e => {
  if (menuOpen() && !nav.contains(e.target)) { e.stopPropagation(); toggle(false); button.blur(); }
}, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && menuOpen()) { toggle(false); button.focus(); } });
