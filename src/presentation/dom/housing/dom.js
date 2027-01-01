/** The few DOM helpers the housing screens share: text nodes only. */
export const el = (tag, className = null, text = null) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null) node.textContent = text;
  return node;
};

/** @param {string} label @param {() => unknown} onClick @param {{ primary?: boolean, enabled?: boolean }} [look] */
export const actionButton = (label, onClick, { primary = false, enabled = true } = {}) => {
  const node = el('button', `modal-btn ${primary ? 'modal-btn-primary' : 'secondary'} housing-action`, label);
  node.type = 'button';
  node.disabled = !enabled;
  node.addEventListener('click', onClick);
  return node;
};

/** Names on the left, figures on the right. @param {ReadonlyArray<[string, string]>} facts */
export const factList = (facts) => {
  const list = el('dl', 'home-facts');
  for (const [name, figure] of facts) {
    const line = el('div', 'home-facts__line');
    line.append(el('dt', null, name), el('dd', null, figure));
    list.append(line);
  }
  return list;
};
