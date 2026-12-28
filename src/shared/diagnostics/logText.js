/** How many entries of an object, or items of a list, are written. */
const ENTRIES = 20;

/** An error in full: its name and message, where it was thrown, and what caused it (`inner` is Dexie's word for it). */
function errorText(error, depth) {
  const said = `${error.name}: ${error.message}`;
  const stack = typeof error.stack === 'string' ? error.stack : '';
  const text = stack.includes(error.message) ? stack : [said, stack].filter(Boolean).join('\n');
  const cause = error.cause ?? error.inner;
  return cause && depth > 0 ? `${text}\ncaused by ${logText(cause, depth - 1)}` : text;
}

/**
 * What a log keeps of any value given to the console: an error with its stack (JSON would give "{}", the console of a window "[object Object]"), an object down to
 * its second level only (a mesh or a city would be megabytes).
 * @param {unknown} value
 * @param {number} [depth]
 * @returns {string}
 */
export function logText(value, depth = 2) {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return errorText(value, depth);
  if (typeof value === 'function') return `function ${value.name}`;
  if (typeof value !== 'object' || value === null) return String(value);
  if (Array.isArray(value)) {
    if (depth === 0) return `[${value.length} items]`;
    const more = value.length > ENTRIES ? `, … ${value.length} in all` : '';
    return `[${value.slice(0, ENTRIES).map((item) => logText(item, depth - 1)).join(', ')}${more}]`;
  }
  if (depth === 0) return '{…}';
  const entries = Object.entries(value);
  const more = entries.length > ENTRIES ? `, … ${entries.length} in all` : '';
  return `{${entries.slice(0, ENTRIES).map(([key, held]) => `${key}: ${logText(held, depth - 1)}`).join(', ')}${more}}`;
}
