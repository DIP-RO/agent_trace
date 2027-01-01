'use strict';

// Generate node IDs ourselves. Never interpolate raw user text as diagram syntax.
function label(value) {
  return value.replace(/[^a-zA-Z0-9 ]/gu, char => '#' + char.codePointAt(0) + ';');
}

module.exports = function mermaid(events) {
  const ids = new Map();
  const lines = ['flowchart TD'];
  for (const event of events) {
    const node = 'd' + ids.size;
    ids.set(event.id, node);
    lines.push('  ' + node + '["' + label(event.agent + ': ' + event.choice) + '"]');
    for (const parent of event.parents) lines.push('  ' + ids.get(parent) + ' --> ' + node);
  }
  return lines.join('\n');
};
