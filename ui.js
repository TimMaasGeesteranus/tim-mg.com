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

// A row of colours to pick from. update({ mine, taken }) marks yours and those of others.
export function colorPicker(colors, names, pick) {
  const buttons = colors.map((color, k) => {
    const b = el('button', { type: 'button', title: names[k], onclick: () => { b.blur(); pick(k); } });
    b.style.background = color;
    return b;
  });
  const box = el('div', { className: 'colors', role: 'group', ariaLabel: 'Colour' }, ...buttons);
  box.update = ({ mine, taken }) => buttons.forEach((b, k) => {
    b.disabled = taken.includes(k);
    b.setAttribute('aria-pressed', k === mine);
    b.setAttribute('aria-label', names[k] + (b.disabled ? ', taken' : ''));
  });
  return box;
}
