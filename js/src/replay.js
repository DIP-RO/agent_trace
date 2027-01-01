'use strict';

const { isDeepStrictEqual } = require('node:util');
const { required, list } = require('./model/decision');

function applyPatch(event, patch, clean) {
  if (patch === undefined) return event;
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new TypeError('Expected a decision patch');
  }
  const updated = { ...event };
  for (const [field, value] of Object.entries(patch)) {
    switch (field) {
      case 'choice':
      case 'reason':
        updated[field] = clean(required(value, field));
        break;
      case 'alternatives':
      case 'evidence':
        updated[field] = list(value, field, clean);
        break;
      case 'confidence':
        if (!Number.isFinite(value) || value < 0 || value > 1) {
          throw new RangeError('confidence must be between 0 and 1');
        }
        updated.confidence = value;
        break;
      default:
        throw new TypeError('Unsupported replay field: ' + field);
    }
  }
  return updated;
}

// Work on a detached snapshot. A merge can depend on unchanged parents
// outside the selected branch; keep those available to each handler.
function replayContext({ mode = 'dry-run', effects = {} } = {}) {
  if (!['dry-run', 'recorded', 'live'].includes(mode)) {
    throw new TypeError("replay mode must be 'dry-run', 'recorded' or 'live'");
  }
  if (!effects || typeof effects !== 'object' || Array.isArray(effects)) {
    throw new TypeError('replay effects must be an object');
  }
  return {
    mode,
    sideEffect(name, action) {
      required(name, 'effect name');
      if (mode === 'dry-run') {
        throw new Error(`Replay blocked side effect: ${name}; use recorded or live mode`);
      }
      if (mode === 'recorded') {
        if (!Object.hasOwn(effects, name)) throw new RangeError(`Missing recorded effect: ${name}`);
        return structuredClone(effects[name]);
      }
      if (typeof action !== 'function') throw new TypeError(`Live effect ${name} requires a function`);
      return action();
    }
  };
}

async function replay(snapshot, start, handler, clean, options = {}) {
  if (typeof handler !== 'function') throw new TypeError('Expected a replay handler');
  const { to, mode = 'dry-run', effects = {} } = options;
  const context = replayContext({ mode, effects });
  const byId = new Map(snapshot.decisions.map(event => [event.id, event]));
  if (!byId.has(start)) throw new RangeError('Unknown start decision');
  const allowed = new Set();
  if (to !== undefined) {
    if (!byId.has(to)) throw new RangeError('Unknown target decision');
    allowed.add(to);
    for (const id of allowed) {
      for (const parent of byId.get(id).parents) allowed.add(parent);
    }
    if (!allowed.has(start)) throw new RangeError('Target is not reachable from start');
  }
  const visited = new Set();
  const changes = [];
  for (const event of snapshot.decisions) {
    if (to !== undefined && !allowed.has(event.id)) continue;
    if (event.id !== start && !event.parents.some(id => visited.has(id))) continue;
    const parents = event.parents.map(id => byId.get(id));
    const patch = await handler(structuredClone(event), structuredClone(parents), context);
    const updated = applyPatch(event, patch, clean);
    visited.add(event.id);
    if (!isDeepStrictEqual(event, updated)) {
      changes.push({ before: event, after: structuredClone(updated) });
      byId.set(event.id, updated);
    }
  }
  snapshot.decisions = [...byId.values()];
  return { snapshot, visited: [...visited], changes };
}

module.exports = replay;
