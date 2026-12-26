// Small helpers shared by the screens around the game
export const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};
export const button = (text, onclick, quiet) => el('button', { type: 'button', textContent: text, onclick, className: quiet ? 'quiet' : '' });

// Back to the start screen, from anywhere: simply load it afresh
export function goHome() {
  history.replaceState(null, '', location.pathname);
  location.reload();
}
