// The game menu in the top left corner, shared by every page.
const GAMES = [
  { name: 'Space runner', note: 'Run, jump and stick to walls', page: './' },
  { name: 'Planet puzzle', note: 'Find sets of three planets', page: './puzzle.html' },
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
  #menu a:hover { background: #2456c7; }
  #menu a[aria-current] { background: #ff9142; color: #0b1533; }
  #menu :focus-visible { outline: 3px solid #ff9142; outline-offset: 2px; }
  #menu a[aria-current]:focus-visible { outline-color: #fff1dc; }`;

const here = /puzzle(\.html)?$/.test(location.pathname) ? 1 : 0;
const nav = document.createElement('nav');
nav.id = 'menu';
nav.innerHTML = `
  <button type="button" aria-label="Games" aria-expanded="false" aria-controls="games">
    <svg width="22" height="22" viewBox="0 0 22 22" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M3 5h16M3 11h16M3 17h16"/></svg>
  </button>
  <ul id="games" hidden>${GAMES.map((game, i) =>
    `<li><a href="${game.page}"${i === here ? ' aria-current="page"' : ''}>${game.name}<small>${game.note}</small></a></li>`).join('')}</ul>`;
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
nav.querySelector('[aria-current]').addEventListener('click', e => { e.preventDefault(); toggle(false); e.currentTarget.blur(); });
addEventListener('pointerdown', e => {
  if (menuOpen() && !nav.contains(e.target)) { e.stopPropagation(); toggle(false); button.blur(); }
}, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && menuOpen()) { toggle(false); button.focus(); } });
