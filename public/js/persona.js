// Editor persona: dipakai di layar depan dan di dalam room.
import { h } from './dom.js';
import { LOOK_PARTS, randomLook } from './shared/look.js';

export function personaEditor(root, look, onChange) {
  let current = { ...look };
  const refreshers = [];
  const set = (patch) => {
    current = { ...current, ...patch };
    refreshers.forEach((fn) => fn());
    onChange(current);
  };

  const rows = Object.entries(LOOK_PARTS).map(([key, part]) => (part.options ? stepper(key, part) : swatches(key, part)));
  root.replaceChildren(h('div.persona-editor', {}, rows, h('button.btn.btn-small', { type: 'button', onclick: () => set(randomLook()) }, 'Acak penampilan')));
  refreshers.forEach((fn) => fn());

  function stepper(key, part) {
    const value = h('output.step-value');
    refreshers.push(() => { value.textContent = part.options[current[key]]; });
    const go = (d) => () => set({ [key]: (current[key] + d + part.options.length) % part.options.length });
    return h('div.persona-row', {},
      h('span.persona-label', {}, part.label),
      h('div.stepper', {},
        h('button.arrow', { type: 'button', onclick: go(-1), ariaLabel: `${part.label} sebelumnya` }, '<'),
        value,
        h('button.arrow', { type: 'button', onclick: go(1), ariaLabel: `${part.label} berikutnya` }, '>')));
  }

  function swatches(key, part) {
    const buttons = part.colors.map((color, i) => h('button.swatch', {
      type: 'button', style: `--c:${color}`, ariaLabel: `${part.label} ${i + 1}`, onclick: () => set({ [key]: i }),
    }));
    refreshers.push(() => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === current[key]))));
    return h('div.persona-row', {}, h('span.persona-label', {}, part.label), h('div.swatches', { role: 'group', ariaLabel: part.label }, buttons));
  }

  return { set: (next) => { current = { ...next }; refreshers.forEach((fn) => fn()); }, get: () => current };
}
