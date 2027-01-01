'use strict';

function required(value, field) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(field + ' must be a nonempty string');
  }
  return value;
}

function list(values, field, transform) {
  if (!Array.isArray(values)) throw new TypeError(field + ' must be an array');
  return Array.from(values, value => transform(required(value, field)));
}

function prepare(events, clean, { agent, choice, reason, parents = [], alternatives = [], evidence = [], confidence }, id, timestamp) {
  const links = list(parents, 'parents', id => {
    if (!events.has(id)) throw new RangeError('Unknown parent decision');
    return id;
  });
  if (new Set(links).size !== links.length) throw new RangeError('Duplicate parent');
  if (confidence !== undefined &&
      (!Number.isFinite(confidence) || confidence < 0 || confidence > 1)) {
    throw new RangeError('confidence must be between 0 and 1');
  }
  return {
    id, timestamp,
    agent: clean(required(agent, 'agent')),
    choice: clean(required(choice, 'choice')),
    reason: clean(required(reason, 'reason')),
    parents: links,
    alternatives: list(alternatives, 'alternatives', clean),
    evidence: list(evidence, 'evidence', clean),
    ...(confidence === undefined ? {} : { confidence })
  };
}

module.exports = { required, list, prepare };
