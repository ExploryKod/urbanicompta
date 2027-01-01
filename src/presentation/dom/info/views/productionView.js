/**
 * What a workplace makes — view layer (DOM only): the recipe on one line, a thin bar, and when it gives or what stops it. See productionFormat.js.
 */

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const decorative = (node) => {
  node.setAttribute('aria-hidden', 'true');
  return node;
};

function goodElement({ icon, text, lacking = null }) {
  const good = el('span', 'production__good');
  good.append(decorative(el('span', 'production__icon', icon)), el('strong', null, text));
  if (lacking) good.append(el('span', 'production__lacking', lacking));
  return good;
}

/** @param {import('../presenters/formats/productionFormat.js').ProductionBlock} block */
function blockElement({ inputs, outputs, steps, percent, status, tone, note }) {
  const root = el('div', `production__block production__block--${tone}`);
  const recipe = el('div', 'production__recipe');
  recipe.append(...inputs.map(goodElement));
  if (inputs.length > 0) recipe.append(decorative(el('span', 'production__arrow', '→')));
  recipe.append(...outputs.map(goodElement));
  root.append(recipe);

  // The sentence under it says the same in words.
  const bar = decorative(el('span', 'production__bar'));
  const done = el('span', 'production__bar-done');
  done.style.width = `${percent}%`;
  bar.append(done);
  root.append(bar, el('p', 'production__status', status));

  if (steps.length > 0) {
    const list = el('ol', 'production__steps');
    list.append(...steps.map((step) => {
      const item = el('li', step.done ? 'production__step production__step--done' : 'production__step');
      item.append(decorative(el('span', null, step.icon)), ` ${step.label}${step.done ? ' : terminé' : ''}`);
      return item;
    }));
    root.append(list);
  }
  if (note) root.append(el('p', 'production__note', note));
  return root;
}

/** @param {ReadonlyArray<import('../presenters/formats/productionFormat.js').ProductionBlock>} blocks */
export function productionSection(blocks) {
  const section = el('section', 'production');
  section.append(el('h3', 'building-summary__heading', 'Production'), ...blocks.map(blockElement));
  return section;
}
